<script setup lang="ts">
import { computed } from 'vue'
import ResultCard from '@/components/ResultCard.vue'
import ResultTable from '@/components/ResultTable.vue'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { ValidationIssue } from '@/engine/shared/validation'
import type { EntryWarning } from '@/engine/spot/execution'
import { defaultTakeProfitSplits } from '@/engine/spot/risk'
import type { TableColumn } from '@/types/table'
import { formatDecimal, formatMoney, formatPercent, formatPrice } from '@/utils/format'
import type { SpotCepatResult } from '@/utils/spotCepat'

/** Tampilan hasil Spot Cepat (PRD bagian 5.4). Seluruh angka diformat dari nilai Decimal. */
const props = defineProps<{ result: SpotCepatResult; warnings: ValidationIssue[] }>()

const WARNING_TEXT: Record<EntryWarning, string> = {
  'min-lot': '! Di Bawah Minimal Lot',
  'min-order': '! Di Bawah Minimal Order',
}

const view = computed(() => {
  const { inputs, plan } = props.result
  const { execution, risk } = plan
  const currency = inputs.currency
  const isSaham = inputs.mode === 'saham'
  const unitDivisor = isSaham ? new D(100) : new D(1)
  const unitDecimals = isSaham ? 0 : (inputs.quantityDecimals ?? 6)

  const units = (value: Dec) => formatDecimal(value.div(unitDivisor), { decimals: unitDecimals })
  const money = (value: Dec, showPlus = false) => formatMoney(value, currency, { showPlus })

  const lossPercent = inputs.capital.gt(0) ? risk.stopLossLoss.div(inputs.capital).times(100) : new D(0)
  const profit = risk.takeProfitProfit

  const levelRows = execution.fills.map((fill, index) => ({
    level: `E${index + 1}`,
    price: formatPrice(fill.price, currency),
    weight: formatPercent(fill.weight.times(100)),
    units: units(fill.units),
    value: money(fill.purchaseValue),
    note: fill.warning ? WARNING_TEXT[fill.warning] : '-',
  }))

  const takeProfitRows = risk.takeProfits.map((fill, index) => ({
    level: `TP${index + 1}`,
    price: formatPrice(fill.price, currency),
    units: units(fill.units),
    value: money(fill.netValue),
  }))

  const splitText =
    inputs.usedDefaultSplits && inputs.takeProfits.length > 1
      ? defaultTakeProfitSplits(inputs.takeProfits.length)
          .map((split) => `${formatDecimal(split.times(100))}%`)
          .join(' / ')
      : ''

  return {
    unitLabel: inputs.unitLabel,
    noUnits: execution.totalUnits.isZero(),
    cards: {
      totalCost: money(execution.totalCost),
      remainingCash: money(execution.remainingCash),
      average: execution.averagePrice ? money(execution.averagePrice) : '-',
      totalUnits: units(execution.totalUnits),
      loss: money(risk.stopLossLoss.negated(), true),
      lossNote: `${formatPercent(lossPercent)} dari Modal Alokasi`,
      profit: money(profit, true),
      profitTone: profit.gt(0) ? ('profit' as const) : profit.lt(0) ? ('loss' as const) : ('neutral' as const),
      rr: risk.riskReward ? `${formatDecimal(risk.riskReward, { decimals: 2 })} : 1` : '-',
    },
    levelRows,
    takeProfitRows,
    splitText,
  }
})

const levelColumns = computed<TableColumn[]>(() => [
  { key: 'level', label: 'Level' },
  { key: 'price', label: 'Harga', align: 'right' },
  { key: 'weight', label: 'Bobot', align: 'right' },
  { key: 'units', label: view.value.unitLabel, align: 'right' },
  { key: 'value', label: 'Nilai Beli', align: 'right' },
  { key: 'note', label: 'Catatan' },
])

const takeProfitColumns = computed<TableColumn[]>(() => [
  { key: 'level', label: 'Level' },
  { key: 'price', label: 'Harga', align: 'right' },
  { key: 'units', label: `${view.value.unitLabel} dijual`, align: 'right' },
  { key: 'value', label: 'Nilai Bersih', align: 'right' },
])
</script>

<template>
  <div class="flex flex-col gap-4">
    <p
      v-if="view.noUnits"
      role="status"
      class="rounded-lg border border-peringatan/40 bg-permukaan px-3 py-2 text-sm"
    >
      <span aria-hidden="true" class="mr-1 font-semibold text-peringatan">!</span>Modal Alokasi terlalu kecil untuk
      membeli satu {{ view.unitLabel.toLowerCase() }} pada level mana pun. Harga rata-rata dan RR tidak dapat
      dihitung.
    </p>

    <ul v-if="warnings.length > 0" class="flex flex-col gap-1 text-sm text-peringatan">
      <li v-for="warning in warnings" :key="warning.field">
        <span aria-hidden="true" class="mr-1 font-semibold">!</span>{{ warning.message }}
      </li>
    </ul>

    <div class="grid grid-cols-2 gap-3">
      <ResultCard label="Total Modal Terpakai Bersih" :value="view.cards.totalCost" />
      <ResultCard label="Sisa Kas" :value="view.cards.remainingCash" />
      <ResultCard label="Harga Rata-Rata" :value="view.cards.average" />
      <ResultCard :label="`Total ${view.unitLabel}`" :value="view.cards.totalUnits" />
      <ResultCard label="Rugi SL Bersih" :value="view.cards.loss" tone="loss" :note="view.cards.lossNote" />
      <ResultCard label="Profit TP Bersih" :value="view.cards.profit" :tone="view.cards.profitTone" />
      <ResultCard class="col-span-2" label="Risk Reward (RR)" :value="view.cards.rr" />
    </div>

    <ResultTable
      caption="Rincian pembelian per level entry"
      :columns="levelColumns"
      :rows="view.levelRows"
    />
    <ResultTable caption="Rincian penjualan per level TP" :columns="takeProfitColumns" :rows="view.takeProfitRows" />

    <p v-if="view.splitText" class="text-xs text-teks/60">
      Pembagian jual memakai bawaan: {{ view.splitText }} (berurutan dari TP terendah).
    </p>
  </div>
</template>