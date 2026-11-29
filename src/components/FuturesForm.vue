<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import CollapsiblePanel from '@/components/CollapsiblePanel.vue'
import NumberField from '@/components/NumberField.vue'
import SegmentedControl from '@/components/SegmentedControl.vue'
import type { Direction } from '@/engine/futures/types'
import type { Dec } from '@/engine/shared/decimal'
import { formatDecimal } from '@/utils/format'
import type { FuturesAnalysis, FuturesForm, OrderType, RiskUnit, SizingMode } from '@/utils/futuresForm'

/**
 * Panel input Futures. Isian diikat langsung ke `form` milik store, sedangkan galat dan
 * peringatan per kolom berasal dari `analysis`.
 */
const props = defineProps<{ form: FuturesForm; analysis: FuturesAnalysis }>()

const directionOptions: { value: Direction; label: string }[] = [
  { value: 'long', label: 'Long' },
  { value: 'short', label: 'Short' },
]
const sizingOptions: { value: SizingMode; label: string }[] = [
  { value: 'manual', label: 'Manual' },
  { value: 'risk', label: 'Manajemen Risiko' },
]
const unitOptions: { value: RiskUnit; label: string }[] = [
  { value: 'pct', label: '% Saldo' },
  { value: 'usdt', label: 'USDT' },
]
const orderOptions: { value: OrderType; label: string }[] = [
  { value: 'maker', label: 'Maker' },
  { value: 'taker', label: 'Taker' },
]

const defaults = computed(() => props.analysis.defaults)

function message(field: string, severity: 'error' | 'warning'): string | undefined {
  return props.analysis.issues.find((issue) => issue.field === field && issue.severity === severity)?.message
}
const errorOf = (field: string) => message(field, 'error')
const warningOf = (field: string) => message(field, 'warning')

const profileHint = (value: string | null) =>
  value && defaults.value.profileName ? `Memakai profil ${defaults.value.profileName}: ${value}` : undefined

const percentHint = (value: Dec | null) => profileHint(value ? `${formatDecimal(value)}%` : null)
const feeMakerHint = computed(() => percentHint(defaults.value.feeMakerPct))
const feeTakerHint = computed(() => percentHint(defaults.value.feeTakerPct))
const mmrHint = computed(() => percentHint(defaults.value.mmrPct))
const stepHint = computed(() => profileHint(defaults.value.stepSize ? formatDecimal(defaults.value.stepSize) : null))
const intervalHint = computed(() =>
  defaults.value.fundingIntervalHours
    ? profileHint(`${formatDecimal(defaults.value.fundingIntervalHours)} jam`)
    : 'Bawaan 8 jam bila kosong.',
)
const minNotionalHint = computed(() =>
  defaults.value.minNotional ? profileHint(`${formatDecimal(defaults.value.minNotional)} USDT`) : undefined,
)

/** Rincian batas rugi dalam USDT beserta dasar persentasenya (CP-7). */
const maxLossNote = computed(() => {
  const info = props.analysis.maxLoss
  if (!info || props.form.sizingMode !== 'risk' || props.form.maxLossUnit !== 'pct') return ''
  const base = info.baseIsTotal ? 'Saldo Dompet Total' : 'Saldo Tersedia'
  return `Setara ${formatDecimal(info.usdt)} USDT (${props.form.maxLoss}% dari ${base} ${formatDecimal(info.base)} USDT).`
})
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent>
    <div class="flex flex-wrap gap-3">
      <SegmentedControl v-model="form.direction" :options="directionOptions" label="Arah posisi" />
      <SegmentedControl v-model="form.sizingMode" :options="sizingOptions" label="Mode ukuran posisi" />
    </div>

    <p v-if="defaults.missingFutures" role="status" class="rounded-md border border-peringatan/40 px-3 py-2 text-sm">
      <span aria-hidden="true" class="mr-1 font-semibold text-peringatan">!</span>Profil "{{ defaults.profileName }}"
      belum memiliki konfigurasi futures. Isi parameter exchange secara manual atau
      <RouterLink to="/settings" class="text-aksen underline underline-offset-2">tambahkan di Pengaturan</RouterLink>.
    </p>
    <p v-else-if="defaults.profileName" class="text-sm text-teks/70">Profil aktif: {{ defaults.profileName }}</p>
    <p v-else class="text-sm text-teks/70">Tanpa profil: isi parameter exchange secara manual.</p>

    <div class="grid gap-4 sm:grid-cols-2">
      <NumberField
        v-model="form.balance"
        label="Saldo Tersedia"
        field-key="balance"
        suffix="USDT"
        placeholder="2000"
        :error="errorOf('balance')"
      />
      <NumberField
        v-model="form.leverage"
        label="Leverage"
        field-key="leverage"
        suffix="x"
        placeholder="10"
        :error="errorOf('leverage')"
        :warning="warningOf('leverage')"
      />
    </div>

    <div v-if="form.sizingMode === 'manual'">
      <NumberField
        v-model="form.margin"
        label="Margin Awal"
        field-key="margin"
        suffix="USDT"
        placeholder="500"
        :error="errorOf('margin')"
      />
    </div>
    <div v-else class="flex flex-col gap-2">
      <SegmentedControl v-model="form.maxLossUnit" :options="unitOptions" label="Satuan batas rugi" />
      <NumberField
        v-model="form.maxLoss"
        label="Batas Rugi"
        field-key="maxLoss"
        :suffix="form.maxLossUnit === 'pct' ? '%' : 'USDT'"
        :placeholder="form.maxLossUnit === 'pct' ? '2' : '40'"
        :error="errorOf('maxLoss')"
      />
      <p v-if="maxLossNote" class="text-xs text-teks/60">{{ maxLossNote }}</p>
    </div>

    <div class="grid gap-4 sm:grid-cols-3">
      <NumberField
        v-model="form.entry"
        label="Harga Entry"
        field-key="futuresEntry"
        suffix="USDT"
        placeholder="60000"
        :error="errorOf('entry')"
      />
      <NumberField
        v-model="form.stopLoss"
        label="Stop Loss"
        field-key="futuresStopLoss"
        suffix="USDT"
        placeholder="58800"
        :error="errorOf('stopLoss')"
      />
      <NumberField
        v-model="form.takeProfit"
        label="Take Profit"
        field-key="futuresTakeProfit"
        suffix="USDT"
        placeholder="63600"
        :error="errorOf('takeProfit')"
      />
    </div>

    <fieldset class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Jenis order</legend>
      <div class="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
        <div class="flex items-center gap-2">
          <span>Entry</span>
          <SegmentedControl v-model="form.entryOrder" :options="orderOptions" label="Jenis order Entry" />
        </div>
        <div class="flex items-center gap-2">
          <span>TP</span>
          <SegmentedControl v-model="form.takeProfitOrder" :options="orderOptions" label="Jenis order TP" />
        </div>
      </div>
      <p class="mt-2 text-xs text-teks/60">Stop Loss selalu dihitung sebagai Taker.</p>
    </fieldset>

    <fieldset class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Parameter exchange</legend>
      <div class="grid gap-4 sm:grid-cols-2">
        <NumberField
          v-model="form.feeMaker"
          label="Fee Maker"
          field-key="makerFeePct"
          suffix="%"
          placeholder="0,02"
          :hint="feeMakerHint"
          :error="errorOf('feeMaker')"
        />
        <NumberField
          v-model="form.feeTaker"
          label="Fee Taker"
          field-key="takerFeePct"
          suffix="%"
          placeholder="0,05"
          :hint="feeTakerHint"
          :error="errorOf('feeTaker')"
        />
        <NumberField
          v-model="form.mmr"
          label="MMR"
          field-key="mmrPct"
          suffix="%"
          placeholder="0,5"
          :hint="mmrHint"
          :error="errorOf('mmr')"
        />
        <NumberField
          v-model="form.stepSize"
          label="Step Size"
          field-key="stepSize"
          placeholder="0,001"
          :hint="stepHint"
          :error="errorOf('stepSize')"
        />
        <NumberField
          v-model="form.fundingInterval"
          label="Interval funding"
          field-key="fundingIntervalHours"
          suffix="jam"
          :required="false"
          placeholder="8"
          :hint="intervalHint"
          :error="errorOf('fundingInterval')"
        />
        <NumberField
          v-model="form.minNotional"
          label="Minimal notional"
          field-key="minNotional"
          suffix="USDT"
          :required="false"
          placeholder="5"
          :hint="minNotionalHint"
          :error="errorOf('minNotional')"
          :warning="warningOf('minNotional')"
        />
      </div>
    </fieldset>

    <CollapsiblePanel title="Funding" :summary="analysis.advancedSummary">
      <div class="grid gap-4 sm:grid-cols-2">
        <NumberField
          v-model="form.fundingRate"
          label="Funding Rate"
          field-key="fundingRate"
          suffix="%"
          :required="false"
          placeholder="0,01"
          :error="errorOf('fundingRate')"
        />
        <NumberField
          v-model="form.holdHours"
          label="Durasi tahan"
          field-key="holdHours"
          suffix="jam"
          :required="false"
          placeholder="24"
          :error="errorOf('holdHours')"
        />
      </div>
      <p class="mt-3 text-xs text-teks/60">
        Kosongkan keduanya bila funding tidak ingin dihitung. Nilai yang terisi tetap berlaku walau panel dilipat.
      </p>
    </CollapsiblePanel>

    <CollapsiblePanel title="Posisi lain" :summary="analysis.otherSummary">
      <div class="grid gap-4 sm:grid-cols-2">
        <NumberField
          v-model="form.otherMargin"
          label="Margin posisi lain"
          field-key="otherMargin"
          suffix="USDT"
          :required="false"
          placeholder="300"
          :error="errorOf('otherMargin')"
        />
        <NumberField
          v-model="form.otherLoss"
          label="Rugi posisi lain"
          field-key="otherLoss"
          suffix="USDT"
          :required="false"
          placeholder="50"
          :error="errorOf('otherLoss')"
        />
      </div>
      <p class="mt-3 text-xs text-teks/60">
        Dipakai untuk total risiko gabungan dan sebagai dasar persen batas rugi. Estimasi likuidasi Cross tidak
        memperhitungkan posisi lain.
      </p>
    </CollapsiblePanel>
  </form>
</template>