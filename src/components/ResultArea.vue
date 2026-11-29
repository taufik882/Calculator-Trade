<script setup lang="ts" generic="R">
import type { Evaluation } from '@/composables/useAutoCalc'
import type { ValidationIssue } from '@/engine/shared/validation'

/**
 * Area hasil dengan empat keadaan. Hasil lengkap ditampilkan lewat slot dan hanya
 * muncul bila seluruh kolom wajib valid, sehingga hasil parsial tidak pernah tampil.
 */
defineProps<{
  evaluation: Evaluation<R>
  /** True selama jeda hitung otomatis: hasil lama diredupkan sampai hasil baru terbit. */
  stale?: boolean
  /** Petunjuk saat semua kolom masih kosong. */
  emptyHint: string
}>()

defineSlots<{
  default(props: { result: R; warnings: ValidationIssue[] }): unknown
}>()
</script>

<template>
  <section aria-label="Hasil perhitungan" :aria-busy="stale === true">
    <div
      v-if="evaluation.status === 'empty'"
      role="status"
      class="rounded-lg border border-dashed border-white/15 bg-permukaan p-6 text-sm text-teks/70"
    >
      {{ emptyHint }}
    </div>

    <div
      v-else-if="evaluation.status === 'incomplete'"
      role="status"
      class="rounded-lg border border-peringatan/40 bg-permukaan p-4"
    >
      <p class="font-semibold text-peringatan">Lengkapi {{ evaluation.missing.length }} kolom</p>
      <ul class="mt-2 list-disc pl-5 text-sm">
        <li v-for="name in evaluation.missing" :key="name">{{ name }}</li>
      </ul>
    </div>

    <div
      v-else-if="evaluation.status === 'invalid'"
      role="status"
      class="rounded-lg border border-rugi/40 bg-permukaan p-4"
    >
      <p class="font-semibold text-rugi">Perbaiki {{ evaluation.issues.length }} galat untuk melihat hasil</p>
      <ul class="mt-2 list-disc pl-5 text-sm">
        <li v-for="(issue, index) in evaluation.issues" :key="index">{{ issue.message }}</li>
      </ul>
    </div>

    <div v-else :class="stale ? 'opacity-60' : ''">
      <slot :result="evaluation.result" :warnings="evaluation.warnings" />
    </div>
  </section>
</template>