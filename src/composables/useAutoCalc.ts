import { computed, onScopeDispose, shallowRef, watch } from 'vue'
import type { ShallowRef } from 'vue'
import type { ValidationIssue } from '@/engine/shared/validation'
import type { ParseResult } from '@/utils/parse'

/** Jeda sejak masukan terakhir sebelum hasil diperbarui (PRD bagian 10). */
export const AUTO_CALC_DELAY_MS = 300

/**
 * Keadaan area hasil. Empat keadaan: tiga dari PRD (kosong, belum lengkap, lengkap)
 * ditambah "invalid" untuk galat logika, karena hasil parsial tidak pernah ditampilkan.
 */
export type Evaluation<R> =
  | { status: 'empty' }
  | { status: 'incomplete'; missing: string[] }
  | { status: 'invalid'; issues: ValidationIssue[] }
  | { status: 'complete'; result: R; warnings: ValidationIssue[] }

export interface RequiredField {
  label: string
  parsed: ParseResult
}

/**
 * Menentukan keadaan awal dari kolom wajib. Mengembalikan "empty" bila semua kolom
 * kosong, "incomplete" bila ada kolom yang kosong atau tidak valid, dan null bila
 * semua kolom wajib sudah terisi valid sehingga perhitungan dapat dilanjutkan.
 */
export function checkRequiredFields(
  fields: readonly RequiredField[],
): Extract<Evaluation<never>, { status: 'empty' | 'incomplete' }> | null {
  if (fields.every((field) => field.parsed.status === 'empty')) return { status: 'empty' }
  const missing = fields.filter((field) => field.parsed.status !== 'ok').map((field) => field.label)
  return missing.length > 0 ? { status: 'incomplete', missing } : null
}

/**
 * Menjalankan fungsi evaluasi secara reaktif dan menerbitkan hasilnya setelah jeda
 * sejak perubahan terakhir. Nilai awal diterbitkan langsung agar draf yang dipulihkan
 * tampil tanpa menunggu. Selama jeda, `pending` bernilai true dan hasil lama masih tampil.
 */
export function useAutoCalc<R>(evaluate: () => Evaluation<R>, delayMs = AUTO_CALC_DELAY_MS) {
  const latest = computed(evaluate)
  const settled = shallowRef<Evaluation<R>>(latest.value)
  const pending = computed(() => latest.value !== settled.value)

  let timer: ReturnType<typeof setTimeout> | undefined
  watch(latest, (next) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      settled.value = next
    }, delayMs)
  })
  onScopeDispose(() => clearTimeout(timer))

  return { evaluation: settled as Readonly<ShallowRef<Evaluation<R>>>, pending }
}