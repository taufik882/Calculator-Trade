<script setup lang="ts">
import { computed, useId, watch } from 'vue'
import { RouterLink } from 'vue-router'
import FieldError from '@/components/FieldError.vue'
import NumberField from '@/components/NumberField.vue'
import SegmentedControl from '@/components/SegmentedControl.vue'
import { defaultTakeProfitSplits } from '@/engine/spot/risk'
import type { ProfileType, Quote } from '@/types/profile'
import { GRID_METHOD_OPTIONS, SCENARIO_OPTIONS } from '@/utils/analysisForm'
import type { AnalysisForm, AnalysisFormAnalysis } from '@/utils/analysisForm'
import { formatDecimal } from '@/utils/format'
import { SPOT_MAX_LEVELS } from '@/utils/spotCepat'

/**
 * Panel input Spot Analisis. Isian diikat langsung ke `form` milik store; galat dan peringatan per
 * kolom berasal dari `analysis`. Urutan baris level bebas: hasil diurutkan otomatis beserta skor
 * Conviction dan bobot Custom milik tiap baris.
 */
const props = defineProps<{ form: AnalysisForm; analysis: AnalysisFormAnalysis; mode: ProfileType }>()
const emit = defineEmits<{ (event: 'copy-from-spot'): void }>()

const gridMethodId = `${useId()}-grid-method`

const isSaham = computed(() => props.mode === 'saham')
const base = computed(() => props.analysis.base)
const defaults = computed(() => base.value.defaults)
const prefix = computed(() => (base.value.currency === 'IDR' ? 'Rp' : undefined))
const suffix = computed(() => (base.value.currency === 'USDT' ? 'USDT' : undefined))

const quoteOptions: { value: Quote; label: string }[] = [
  { value: 'IDR', label: 'Rupiah (IDR)' },
  { value: 'USDT', label: 'USDT' },
]

function message(field: string, severity: 'error' | 'warning'): string | undefined {
  return props.analysis.issues.find((issue) => issue.field === field && issue.severity === severity)?.message
}
const errorOf = (field: string) => message(field, 'error')
const warningOf = (field: string) => message(field, 'warning')
const customFieldError = (index: number) => props.analysis.custom.fieldMessages[`custom.${index}`]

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
const precisionHint = computed(() =>
  props.analysis.grid.autoDecimals !== null
    ? `Otomatis: ${props.analysis.grid.autoDecimals} desimal, mengikuti harga entry. Isi untuk menimpa.`
    : 'Bilangan bulat 0 sampai 18.',
)

const defaultSplitsText = computed(() => {
  const count = props.form.takeProfits.length
  if (!base.value.splitsAreDefault || count < 2) return ''
  return defaultTakeProfitSplits(count)
    .map((split) => `${formatDecimal(split.times(100))}%`)
    .join(' / ')
})

const customHint = computed(() => {
  const { custom } = props.analysis
  if (custom.state === 'unused') return 'Isi bobot Custom pada setiap level (total 100%) untuk mengaktifkan skenario Custom.'
  if (custom.state === 'invalid') return 'Skenario Custom disembunyikan sampai bobotnya valid.'
  return 'Skenario Custom siap dipakai.'
})

/** Menjaga daftar skor Conviction dan bobot Custom tetap sejajar dengan daftar level entry. */
function syncLevelArrays() {
  const count = props.form.entries.length
  while (props.form.convictions.length < count) props.form.convictions.push('')
  props.form.convictions.length = count
  while (props.form.customPercents.length < count) props.form.customPercents.push('')
  props.form.customPercents.length = count
}
syncLevelArrays()
watch(() => props.form.entries.length, syncLevelArrays)

function addEntry() {
  if (props.form.entries.length >= SPOT_MAX_LEVELS) return
  syncLevelArrays()
  props.form.entries.push('')
  props.form.convictions.push('')
  props.form.customPercents.push('')
}

function removeEntry(index: number) {
  if (props.form.entries.length <= 1) return
  syncLevelArrays()
  props.form.entries.splice(index, 1)
  props.form.convictions.splice(index, 1)
  props.form.customPercents.splice(index, 1)
}

/** Menjaga daftar pembagian jual tetap sejajar dengan daftar TP. */
function syncSplits() {
  while (props.form.tpSplits.length < props.form.takeProfits.length) props.form.tpSplits.push('')
  props.form.tpSplits.length = props.form.takeProfits.length
}

function addTakeProfit() {
  if (props.form.takeProfits.length >= SPOT_MAX_LEVELS) return
  syncSplits()
  props.form.takeProfits.push('')
  props.form.tpSplits.push('')
}

function removeTakeProfit(index: number) {
  if (props.form.takeProfits.length <= 1) return
  syncSplits()
  props.form.takeProfits.splice(index, 1)
  props.form.tpSplits.splice(index, 1)
}
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent>
    <div>
      <button
        type="button"
        class="min-h-11 rounded-md border border-white/40 px-4 text-sm hover:border-aksen hover:text-aksen"
        @click="emit('copy-from-spot')"
      >
        Salin dari Spot Cepat
      </button>
      <p class="mt-1 text-xs text-teks/60">
        Menyalin modal, stop loss, fee, aturan exchange, level entry, dan level TP dari form Spot Cepat. Skor
        Conviction dan bobot Custom dikosongkan.
      </p>
    </div>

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

    <div class="flex flex-col gap-4">
      <NumberField
        v-model="form.capital"
        label="Modal Alokasi"
        field-key="capital"
        :prefix="prefix"
        :suffix="suffix"
        placeholder="100000000"
        :error="errorOf('capital')"
        :warning="warningOf('capital')"
      />
      <NumberField
        v-model="form.stopLoss"
        label="Stop Loss"
        field-key="stopLoss"
        :prefix="prefix"
        :suffix="suffix"
        placeholder="900"
        :error="errorOf('stopLoss')"
        :warning="warningOf('stopLoss')"
      />
    </div>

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
          required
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

    <fieldset class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Level entry</legend>
      <p class="mb-3 text-xs text-teks/60">Urutan input bebas, hasil diurutkan otomatis dari harga tertinggi.</p>

      <label class="mb-3 flex min-h-11 items-center gap-2 text-sm">
        <input v-model="form.convictionOn" type="checkbox" class="size-5 accent-aksen" />
        Gunakan skor Conviction (1 sampai 10) pada Equal Risk PoV 1
      </label>

      <ul class="flex flex-col gap-3">
        <li v-for="(_, index) in form.entries" :key="index" class="flex flex-wrap items-end gap-2">
          <NumberField
            v-model="form.entries[index]!"
            class="min-w-40 flex-1"
            :label="`Harga Entry ${index + 1}`"
            field-key="entry"
            :prefix="prefix"
            :suffix="suffix"
            placeholder="1480"
            :error="errorOf(`entry.${index}`)"
            :warning="warningOf(`entry.${index}`)"
          />
          <NumberField
            v-if="form.convictionOn"
            v-model="form.convictions[index]!"
            class="w-32 shrink-0"
            :label="`Skor Conviction ${index + 1}`"
            field-key="conviction"
            placeholder="1"
            :error="errorOf(`conviction.${index}`)"
          />
          <NumberField
            v-model="form.customPercents[index]!"
            class="w-32 shrink-0"
            :label="`Bobot Custom ${index + 1}`"
            field-key="customWeight"
            suffix="%"
            :required="false"
            placeholder="25"
            :error="customFieldError(index)"
          />
          <button
            v-if="form.entries.length > 1"
            type="button"
            class="min-h-11 shrink-0 rounded-md border border-white/40 px-3 text-sm hover:border-rugi hover:text-rugi"
            :aria-label="`Hapus Harga Entry ${index + 1}`"
            @click="removeEntry(index)"
          >
            Hapus
          </button>
        </li>
      </ul>
      <FieldError v-if="analysis.custom.message" :message="analysis.custom.message" />
      <p class="mt-2 text-xs text-teks/60">{{ customHint }}</p>
      <button
        v-if="form.entries.length < SPOT_MAX_LEVELS"
        type="button"
        class="mt-3 min-h-11 rounded-md border border-white/40 px-4 text-sm hover:border-aksen hover:text-aksen"
        @click="addEntry"
      >
        Tambah level entry
      </button>
    </fieldset>

    <fieldset class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Level TP</legend>
      <ul class="flex flex-col gap-3">
        <li v-for="(_, index) in form.takeProfits" :key="index" class="flex items-end gap-2">
          <NumberField
            v-model="form.takeProfits[index]!"
            class="min-w-0 flex-1"
            :label="`Harga TP ${index + 1}`"
            field-key="takeProfit"
            :prefix="prefix"
            :suffix="suffix"
            placeholder="1800"
            :error="errorOf(`takeProfit.${index}`)"
            :warning="warningOf(`takeProfit.${index}`)"
          />
          <NumberField
            v-model="form.tpSplits[index]!"
            class="w-32 shrink-0"
            :label="`Jual di TP ${index + 1}`"
            field-key="tpSplit"
            suffix="%"
            :required="false"
            placeholder="100"
            :error="errorOf(`tpSplit.${index}`)"
          />
          <button
            v-if="form.takeProfits.length > 1"
            type="button"
            class="min-h-11 shrink-0 rounded-md border border-white/40 px-3 text-sm hover:border-rugi hover:text-rugi"
            :aria-label="`Hapus Harga TP ${index + 1}`"
            @click="removeTakeProfit(index)"
          >
            Hapus
          </button>
        </li>
      </ul>
      <FieldError v-if="errorOf('tpSplits')" :message="errorOf('tpSplits')!" />
      <p v-if="defaultSplitsText" class="mt-2 text-xs text-teks/60">
        Pembagian jual bawaan: {{ defaultSplitsText }} (berurutan dari TP terendah). Isi kolom "Jual di TP" untuk
        mengubahnya.
      </p>
      <button
        v-if="form.takeProfits.length < SPOT_MAX_LEVELS"
        type="button"
        class="mt-3 min-h-11 rounded-md border border-white/40 px-4 text-sm hover:border-aksen hover:text-aksen"
        @click="addTakeProfit"
      >
        Tambah level TP
      </button>
    </fieldset>

    <fieldset class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Grid PoV 2</legend>
      <div class="flex flex-col gap-4">
        <div class="flex flex-col">
          <label :for="gridMethodId" class="text-sm font-medium">Metode grid</label>
          <select
            :id="gridMethodId"
            v-model="form.gridMethod"
            class="mt-1 min-h-11 rounded-md border border-white/40 bg-latar px-3 text-base outline-none focus:border-aksen"
          >
            <option v-for="option in GRID_METHOD_OPTIONS" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </div>
        <label v-if="isSaham" class="flex min-h-11 items-center gap-2 text-sm">
          <input v-model="form.bei" type="checkbox" class="size-5 accent-aksen" />
          Bulatkan harga grid ke fraksi BEI
        </label>
        <NumberField
          v-else
          v-model="form.pricePrecision"
          label="Presisi harga (desimal)"
          field-key="pricePrecision"
          suffix="desimal"
          :required="false"
          placeholder="Otomatis"
          :hint="precisionHint"
          :error="errorOf('pricePrecision')"
        />
      </div>
    </fieldset>

    <fieldset class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Skenario perbandingan (Bagian 1)</legend>
      <div class="flex flex-wrap gap-x-6 gap-y-1">
        <label v-for="option in SCENARIO_OPTIONS" :key="option.value" class="flex min-h-11 items-center gap-2 text-sm">
          <input
            v-model="form.comparison"
            type="checkbox"
            class="size-5 accent-aksen"
            :value="option.value"
            :disabled="option.value === 'custom' && analysis.custom.state !== 'valid'"
          />
          {{ option.label }}
        </label>
      </div>
      <FieldError v-if="errorOf('scenarios')" :message="errorOf('scenarios')!" />
    </fieldset>
        <fieldset class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Skenario rincian (Bagian 2 dan 3)</legend>
      <div class="flex flex-wrap gap-x-6 gap-y-1">
        <label
          v-for="option in SCENARIO_OPTIONS"
          :key="`detail-${option.value}`"
          class="flex min-h-11 items-center gap-2 text-sm"
        >
          <input
            v-model="form.detail"
            type="checkbox"
            class="size-5 accent-aksen"
            :value="option.value"
            :disabled="option.value === 'custom' && analysis.custom.state !== 'valid'"
          />
          {{ option.label }}
        </label>
      </div>
      <p class="mt-1 text-xs text-teks/60">
        Kosongkan semua untuk menyembunyikan audit harga dan Partial Fill Matrix.
      </p>
    </fieldset>
  </form>
</template>