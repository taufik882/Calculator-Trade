<script setup lang="ts">
import { computed, useId } from 'vue'
import { RouterLink } from 'vue-router'
import FieldError from '@/components/FieldError.vue'
import NumberField from '@/components/NumberField.vue'
import SegmentedControl from '@/components/SegmentedControl.vue'
import { defaultTakeProfitSplits } from '@/engine/spot/risk'
import type { ProfileType, Quote } from '@/types/profile'
import { formatDecimal } from '@/utils/format'
import { SPOT_MAX_LEVELS, SPOT_METHOD_OPTIONS } from '@/utils/spotCepat'
import type { SpotAnalysis, SpotForm } from '@/utils/spotCepat'

/**
 * Panel input Spot Cepat. Isian diikat langsung ke `form` milik store, sedangkan galat
 * dan peringatan per kolom berasal dari `analysis`. Urutan baris level bebas: hasil
 * diurutkan otomatis oleh logika, bukan dengan memindahkan baris yang sedang diketik.
 */
const props = defineProps<{ form: SpotForm; analysis: SpotAnalysis; mode: ProfileType }>()

const methodId = `${useId()}-method`

const isSaham = computed(() => props.mode === 'saham')
const prefix = computed(() => (props.analysis.currency === 'IDR' ? 'Rp' : undefined))
const suffix = computed(() => (props.analysis.currency === 'USDT' ? 'USDT' : undefined))

const quoteOptions: { value: Quote; label: string }[] = [
  { value: 'IDR', label: 'Rupiah (IDR)' },
  { value: 'USDT', label: 'USDT' },
]

const defaults = computed(() => props.analysis.defaults)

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

const defaultSplitsText = computed(() => {
  const count = props.form.takeProfits.length
  if (!props.analysis.splitsAreDefault || count < 2) return ''
  return defaultTakeProfitSplits(count)
    .map((split) => `${formatDecimal(split.times(100))}%`)
    .join(' / ')
})

function addEntry() {
  if (props.form.entries.length < SPOT_MAX_LEVELS) props.form.entries.push('')
}

function removeEntry(index: number) {
  if (props.form.entries.length > 1) props.form.entries.splice(index, 1)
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

      <div class="flex flex-col">
        <label :for="methodId" class="text-sm font-medium">Metode bobot</label>
        <select
          :id="methodId"
          v-model="form.method"
          class="mt-1 min-h-11 rounded-md border border-white/15 bg-latar px-3 text-base outline-none focus:border-aksen"
        >
          <option v-for="option in SPOT_METHOD_OPTIONS" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </div>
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
      <ul class="flex flex-col gap-3">
        <li v-for="(_, index) in form.entries" :key="index" class="flex items-end gap-2">
          <NumberField
            v-model="form.entries[index]!"
            class="min-w-0 flex-1"
            :label="`Harga Entry ${index + 1}`"
            field-key="entry"
            :prefix="prefix"
            :suffix="suffix"
            placeholder="1480"
            :error="errorOf(`entry.${index}`)"
            :warning="warningOf(`entry.${index}`)"
          />
          <button
            v-if="form.entries.length > 1"
            type="button"
            class="min-h-11 shrink-0 rounded-md border border-white/15 px-3 text-sm hover:border-rugi hover:text-rugi"
            :aria-label="`Hapus Harga Entry ${index + 1}`"
            @click="removeEntry(index)"
          >
            Hapus
          </button>
        </li>
      </ul>
      <button
        v-if="form.entries.length < SPOT_MAX_LEVELS"
        type="button"
        class="mt-3 min-h-11 rounded-md border border-white/15 px-4 text-sm hover:border-aksen hover:text-aksen"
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
            class="min-h-11 shrink-0 rounded-md border border-white/15 px-3 text-sm hover:border-rugi hover:text-rugi"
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
        class="mt-3 min-h-11 rounded-md border border-white/15 px-4 text-sm hover:border-aksen hover:text-aksen"
        @click="addTakeProfit"
      >
        Tambah level TP
      </button>
    </fieldset>
  </form>
</template>