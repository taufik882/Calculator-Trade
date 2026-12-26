<script setup lang="ts">
import { computed } from 'vue'
import ResultTable from '@/components/ResultTable.vue'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { ValidationIssue } from '@/engine/shared/validation'
import type { PovResult } from '@/engine/spot/analysis'
import type { EntryWarning } from '@/engine/spot/execution'
import type { TableColumn } from '@/types/table'
import { SCENARIO_OPTIONS } from '@/utils/analysisForm'
import type { AnalysisFormResult } from '@/utils/analysisForm'
import { formatDecimal, formatMoney, formatPrice } from '@/utils/format'
import AnalysisDetail from '@/components/AnalysisDetail.vue'

/**
 * Tampilan hasil Spot Analisis, Bagian 1 (PRD bagian 5.5): tabel perbandingan skenario terpilih pada
 * PoV 1 dan PoV 2, beserta catatan grid, Conviction, Custom, dan peringatan per level.
 */
const props = defineProps<{ result: AnalysisFormResult; warnings: ValidationIssue[] }>()

const WARNING_TEXT: Record<EntryWarning, string> = {
  'min-lot': 'Di Bawah Minimal Lot',
  'min-order': 'Di Bawah Minimal Order',
}
const METHOD_LABEL = { geometric: 'Geometrik', arithmetic: 'Aritmetika' } as const

const view = computed(() => {
  const { inputs, engine, comparison, grid, custom, hiddenCustom, convictionUsed } = props.result
  const currency = inputs.currency
  const isSaham = inputs.mode === 'saham'
  const unitDivisor = isSaham ? new D(100) : new D(1)
  const unitDecimals = isSaham ? 0 : (inputs.quantityDecimals ?? 6)

  const units = (value: Dec) => formatDecimal(value.div(unitDivisor), { decimals: unitDecimals })
  const money = (value: Dec, showPlus = false) => formatMoney(value, currency, { showPlus })

  const rows: Record<string, string>[] = []
  const levelWarnings: string[] = []
  const line = (name: string, pov: PovResult) => {
    const { execution, risk } = pov.plan
    pov.plan.execution.fills.forEach((fill, index) => {
      if (fill.warning) levelWarnings.push(`${name}, level E${index + 1}: ${WARNING_TEXT[fill.warning]}`)
    })
    rows.push({
      scenario: name,
      levels: execution.fills.map((fill) => units(fill.units)).join(' / '),
      totalUnits: units(execution.totalUnits),
      cost: money(execution.totalCost),
      remaining: money(execution.remainingCash),
      average: execution.averagePrice ? money(execution.averagePrice) : '-',
      loss: money(risk.stopLossLoss.negated(), true),
      profit: money(risk.takeProfitProfit, true),
      rr: risk.riskReward ? `${formatDecimal(risk.riskReward, { decimals: 2 })} : 1` : '-',
    })
  }
  for (const key of comparison) {
    const item = engine.scenarios.find((scenario) => scenario.key === key)
    if (!item) continue
    const label = SCENARIO_OPTIONS.find((option) => option.value === key)!.label
    line(`${label} (PoV 1)`, item.pov1)
    if (item.pov2) line(`${label} (PoV 2)`, item.pov2)
  }

  let gridText = ''
  let rawText = ''
  if (engine.grid && !engine.grid.collapsed) {
    const rounding =
      grid.rounding.kind === 'bei'
        ? 'dibulatkan ke fraksi BEI'
        : grid.rounding.kind === 'decimals'
          ? `dibulatkan ke ${grid.rounding.decimals} desimal`
          : 'tanpa pembulatan'
    gridText = `Harga grid PoV 2 (${METHOD_LABEL[grid.method]}, ${rounding}): ${engine.grid.prices.map((price) => formatPrice(price, currency)).join(' / ')}`
    if (grid.rounding.kind !== 'none' && engine.grid.raw.length > 2) {
      const rawDecimals = currency === 'USDT' ? 6 : 2
      rawText = `Titik tengah sebelum pembulatan: ${engine.grid.raw
        .slice(1, -1)
        .map((price) => formatMoney(price, currency, { decimals: rawDecimals }))
        .join(' / ')}`
    }
  }

  return {
    unitLabel: inputs.unitLabel,
    rows,
    levelWarnings,
    gridText,
    rawText,
    pov2Reason: grid.pov2Reason,
    pov2Collapsed: engine.grid?.collapsed === true,
    hiddenCustom,
    customMessage: custom.message,
    convictionUsed,
  }
})

const columns = computed<TableColumn[]>(() => [
  { key: 'scenario', label: 'Skenario' },
  { key: 'levels', label: `${view.value.unitLabel} per level`, align: 'right' },
  { key: 'totalUnits', label: `Total ${view.value.unitLabel}`, align: 'right' },
  { key: 'cost', label: 'Modal Terpakai Bersih', align: 'right' },
  { key: 'remaining', label: 'Sisa Kas', align: 'right' },
  { key: 'average', label: 'Harga Rata-Rata', align: 'right' },
  { key: 'loss', label: 'Rugi SL Bersih', align: 'right' },
  { key: 'profit', label: 'Profit TP Bersih', align: 'right' },
  { key: 'rr', label: 'RR', align: 'right' },
])
</script>

<template>
  <div class="flex flex-col gap-4">
    <p
      v-if="view.pov2Reason"
      :role="view.pov2Collapsed ? 'alert' : 'status'"
      class="rounded-lg border bg-permukaan px-3 py-2 text-sm"
      :class="view.pov2Collapsed ? 'border-rugi' : 'border-peringatan/40'"
    >
      <span aria-hidden="true" class="mr-1 font-semibold" :class="view.pov2Collapsed ? 'text-rugi' : 'text-peringatan'">!</span
      >{{ view.pov2Reason }}
    </p>

    <p v-if="view.hiddenCustom" role="status" class="rounded-lg border border-peringatan/40 bg-permukaan px-3 py-2 text-sm">
      <span aria-hidden="true" class="mr-1 font-semibold text-peringatan">!</span>Skenario Custom tidak ditampilkan.
      {{ view.customMessage ?? 'Periksa kolom bobot Custom yang bertanda galat.' }}
    </p>

    <ul v-if="warnings.length > 0" class="flex flex-col gap-1 text-sm text-peringatan">
      <li v-for="warning in warnings" :key="warning.field + warning.message">
        <span aria-hidden="true" class="mr-1 font-semibold">!</span>{{ warning.message }}
      </li>
    </ul>

    <section aria-label="Bagian 1: Perbandingan skenario" class="flex flex-col gap-2">
      <h3 class="text-sm font-semibold">Bagian 1: Perbandingan skenario</h3>
      <ResultTable caption="Perbandingan skenario pada PoV 1 dan PoV 2" :columns="columns" :rows="view.rows" />
      <p v-if="view.gridText" class="text-xs text-teks/70">{{ view.gridText }}</p>
      <p v-if="view.rawText" class="text-xs text-teks/60">{{ view.rawText }}</p>
      <p v-if="view.convictionUsed" class="text-xs text-teks/60">
        Equal Risk PoV 1 memakai skor Conviction. PoV 2 selalu netral (Conviction = 1) agar kedua sudut pandang
        sebanding.
      </p>
    </section>

    <ul v-if="view.levelWarnings.length > 0" class="flex flex-col gap-1 text-sm text-peringatan">
      <li v-for="warning in view.levelWarnings" :key="warning">
        <span aria-hidden="true" class="mr-1 font-semibold">!</span>{{ warning }}
      </li>
    </ul>
    <AnalysisDetail v-if="result.detail.length > 0" :result="result" />
  </div>
</template>