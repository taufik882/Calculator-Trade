import { computed, reactive, ref, watch } from 'vue'
import type { StorageLike } from '@/types/storage'
import { useNow } from './useNow'

export type { StorageLike } from '@/types/storage'

/** Draf dianggap lama bila usianya melebihi batas ini (harga dapat sudah berubah). */
export const DRAFT_STALE_AFTER_MS = 60 * 60 * 1000

const KEY_PREFIX = 'kalkulator:draft:'
const MAX_ARRAY_LENGTH = 50

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Menggabungkan data tersimpan ke dalam bentuk bawaan. Hanya kunci yang ada pada
 * bawaan dan bertipe sama yang diterima, sehingga draf rusak atau berbeda versi
 * tidak merusak form. Array menerima panjang bebas (maksimum 50) dengan elemen
 * mengikuti elemen pertama bawaan, atau bertipe primitif bila bawaan kosong.
 */
export function mergeDraft(defaults: unknown, stored: unknown): unknown {
  if (Array.isArray(defaults)) {
    if (!Array.isArray(stored)) return defaults
    const template: unknown = defaults[0]
    const items = stored.slice(0, MAX_ARRAY_LENGTH)
    if (template === undefined) {
      return items.filter((item) => ['string', 'number', 'boolean'].includes(typeof item))
    }
    return items.map((item) => mergeDraft(template, item))
  }
  if (isPlainObject(defaults)) {
    if (!isPlainObject(stored)) return defaults
    return Object.fromEntries(
      Object.entries(defaults).map(([key, value]) => [key, mergeDraft(value, stored[key])]),
    )
  }
  return typeof stored === typeof defaults ? stored : defaults
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    // Akses penyimpanan dapat ditolak (mode privat atau kebijakan peramban).
    return null
  }
}

/** Format jam lokal "HH:MM". */
export function formatClock(timestamp: number): string {
  const date = new Date(timestamp)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

interface DraftOptions {
  /** Bawaan sessionStorage. Isi null untuk menonaktifkan penyimpanan. */
  storage?: StorageLike | null
  staleAfterMs?: number
}

/**
 * Draf masukan form yang bertahan saat muat ulang halaman (sessionStorage), tetapi
 * hilang saat sesi baru agar harga lama tidak terbawa. Hanya data masukan mentah
 * yang disimpan. `state` adalah objek reaktif yang diikat ke form.
 */
export function useDraft<T extends object>(
  key: string,
  createDefaults: () => T,
  options: DraftOptions = {},
) {
  const storage = options.storage === undefined ? defaultStorage() : options.storage
  const staleAfterMs = options.staleAfterMs ?? DRAFT_STALE_AFTER_MS
  const storageKey = `${KEY_PREFIX}${key}`

  const savedAt = ref<number | null>(null)
  let initial = createDefaults()

  if (storage) {
    try {
      const parsed: unknown = JSON.parse(storage.getItem(storageKey) ?? 'null')
      if (isPlainObject(parsed) && typeof parsed.savedAt === 'number' && isPlainObject(parsed.data)) {
        initial = mergeDraft(initial, parsed.data) as T
        savedAt.value = parsed.savedAt
      }
    } catch {
      // Draf rusak diabaikan, form dimulai dari nilai bawaan.
    }
  }

  const state = reactive(initial) as T
  let suspended = false

  // flush "sync" agar penulisan terjadi bersamaan dengan perubahan, bukan menyisakan
  // tugas tertunda yang dapat menimpa hasil reset().
  watch(
    state,
    () => {
      if (suspended) return
      const now = Date.now()
      savedAt.value = now
      try {
        storage?.setItem(storageKey, JSON.stringify({ savedAt: now, data: state }))
      } catch {
        // Kuota penuh atau penyimpanan ditolak: draf tidak tersimpan, aplikasi tetap berjalan.
      }
    },
    { deep: true, flush: 'sync' },
  )

  const clock = useNow()
  const isStale = computed(() => savedAt.value !== null && clock.value - savedAt.value > staleAfterMs)
  const label = computed(() => (savedAt.value === null ? null : `Draf dari ${formatClock(savedAt.value)}`))

  function reset() {
    suspended = true
    Object.assign(state, createDefaults())
    suspended = false
    savedAt.value = null
    try {
      storage?.removeItem(storageKey)
    } catch {
      // Abaikan: tidak ada yang perlu dihapus bila penyimpanan tidak dapat diakses.
    }
  }

  return { state, label, isStale, reset }
}