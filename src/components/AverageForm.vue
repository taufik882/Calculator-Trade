<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import NumberField from '@/components/NumberField.vue'
import SegmentedControl from '@/components/SegmentedControl.vue'
import type { ProfileType, Quote } from '@/types/profile'
import { formatDecimal } from '@/utils/format'
import type { AddMode, AverageAnalysis, AverageForm } from '@/utils/averageForm'

/**
 * Panel input Average Posisi. Isian diikat langsung ke `form` milik store, sedangkan galat dan
 * peringatan per kolom berasal dari `analysis`. Saham memakai lot, crypto memakai koin.
 */
const props = defineProps<{ form: AverageForm; analysis: AverageAnalysis; mode: ProfileType }>()

const isSaham = computed(() => props.mode === 'saham')
const unitName = computed(() => (isSaham.value ? 'lot' : 'koin'))
const defaults = computed(() => props.analysis.defaults)
const prefix = computed(() => (props.analysis.currency === 'IDR' ? 'Rp' : undefined))
const suffix = computed(() => (props.analysis.currency === 'USDT' ? 'USDT' : undefined))

const quoteOptions: { value: Quote; label: string }[] = [
  { value: 'IDR', label: 'Rupiah (IDR)' },
  { value: 'USDT', label: 'USDT' },
]
const addModeOptions: { value: AddMode; label: string }[] = [
  { value: 'funds', label: 'Dana' },
  { value: 'units', label: 'Jumlah unit' },
]

function message(field: string, severity: 'error' | 'warning'): string | undefined {
  return props.analysis.issues.find((issue) => issue.field === field && issue.severity === severity)?.message
}
const errorOf = (field: string) => message(field, 'error')
const warningOf = (field: string) => message(field, 'warning')

const profileHint = (value: string | null) =>
  value && defaults.value.profileName ? `Memakai profil ${defaults.value.profileName}: ${value}` : undefined
const feeBuyHint = computed(() =>
  profileHint(defaults.value.feeBuyPct ? `${formatDecimal(defaults.value.feeBuyPct)}%` : null),
)
const feeSellHint = computed(() =>
  profileHint(defaults.value.feeSellPct ? `${formatDecimal(defaults.value.feeSellPct)}%` : null),
)
const decimalsHint = computed(() =>
  defaults.value.quantityDecimals !== null
    ? profileHint(String(defaults.value.quantityDecimals))
    : 'Bawaan 6 desimal bila kosong.',
)
const minOrderHint = computed(() =>
  defaults.value.minOrderValue?.gt(0) ? profileHint(formatDecimal(defaults.value.minOrderValue)) : undefined,
)
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent>
    <div v-if="!isSaham">
      <SegmentedControl v-model="form.quote" :options="quoteOptions" label="Kuotasi" />
    </div>

    <p v-if="defaults.missingQuote" role="status" class="rounded-md border border-peringatan/40 px-3 py-2 text-sm">
      <span aria-hidden="true" class="mr-1 font-semibold text-peringatan">!</span>Profil "{{ defaults.profileName }}"
      belum memiliki konfigurasi spot {{ form.quote }}. Isi fee secara manual atau
      <RouterLink to="/settings" class="text-aksen underline underline-offset-2">tambahkan di Pengaturan</RouterLink>.
    </p>
    <p v-else-if="defaults.profileName" class="text-sm text-teks/70">Profil aktif: {{ defaults.profileName }}</p>
    <p v-else class="text-sm text-teks/70">Tanpa profil: isi fee beli dan fee jual secara manual.</p>

    <fieldset class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Posisi lama</legend>
      <div class="grid gap-4 sm:grid-cols-2">
        <NumberField
          v-model="form.oldUnits"
          :label="`Posisi Lama (${unitName})`"
          field-key="avgOldUnits"
          :suffix="unitName"
          :placeholder="isSaham ? '50' : '0,5'"
          :error="errorOf('oldUnits')"
        />
        <NumberField
          v-model="form.oldPrice"
          label="Harga Rata-Rata Lama"
          field-key="avgOldPrice"
          :prefix="prefix"
          :suffix="suffix"
          placeholder="1500"
          :error="errorOf('oldPrice')"
          :warning="warningOf('oldPrice')"
        />
      </div>
      <p class="mt-2 text-xs text-teks/60">Harga rata-rata beli sebelum fee, sesuai catatan di aplikasi broker atau exchange.</p>
    </fieldset>

    <fieldset class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Entry tambahan</legend>
      <div class="flex flex-col gap-4">
        <NumberField
          v-model="form.addPrice"
          label="Harga Entry Tambahan"
          field-key="avgAddPrice"
          :prefix="prefix"
          :suffix="suffix"
          placeholder="1400"
          :error="errorOf('addPrice')"
          :warning="warningOf('addPrice')"
        />
        <SegmentedControl v-model="form.addMode" :options="addModeOptions" label="Cara menambah" />
        <NumberField
          v-if="form.addMode === 'funds'"
          v-model="form.addFunds"
          label="Dana Tambahan"
          field-key="avgAddFunds"
          :prefix="prefix"
          :suffix="suffix"
          placeholder="20000000"
          :error="errorOf('addFunds')"
          :warning="warningOf('addFunds')"
        />
        <NumberField
          v-else
          v-model="form.addUnits"
          :label="`Jumlah Tambahan (${unitName})`"
          field-key="avgAddUnits"
          :suffix="unitName"
          :placeholder="isSaham ? '100' : '0,25'"
          :error="errorOf('addUnits')"
          :warning="warningOf('addUnits')"
        />
      </div>
    </fieldset>

    <fieldset class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Fee</legend>
      <div class="grid gap-4 sm:grid-cols-2">
        <NumberField
          v-model="form.feeBuy"
          label="Fee Beli"
          field-key="feeBuyPct"
          suffix="%"
          placeholder="0,15"
          :hint="feeBuyHint"
          :error="errorOf('feeBuy')"
        />
        <NumberField
          v-model="form.feeSell"
          label="Fee Jual"
          field-key="feeSellPct"
          suffix="%"
          placeholder="0,25"
          :hint="feeSellHint"
          :error="errorOf('feeSell')"
        />
      </div>
    </fieldset>

    <fieldset v-if="!isSaham" class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Aturan exchange</legend>
      <div class="grid gap-4 sm:grid-cols-2">
        <NumberField
          v-model="form.quantityDecimals"
          label="Presisi desimal koin"
          field-key="quantityDecimals"
          suffix="desimal"
          placeholder="6"
          :hint="decimalsHint"
          :error="errorOf('quantityDecimals')"
        />
        <NumberField
          v-model="form.minOrder"
          label="Minimal order"
          field-key="minOrderValue"
          :required="false"
          :prefix="prefix"
          :suffix="suffix"
          placeholder="10000"
          :hint="minOrderHint"
          :error="errorOf('minOrder')"
        />
      </div>
    </fieldset>
  </form>
</template>