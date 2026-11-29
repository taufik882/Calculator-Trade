<script setup lang="ts">
import { computed } from 'vue'
import ResultCard from '@/components/ResultCard.vue'
import ResultTable from '@/components/ResultTable.vue'
import type { LiquidationEstimate, LiquidationMode } from '@/engine/futures/types'
import type { Dec } from '@/engine/shared/decimal'
import type { ValidationIssue } from '@/engine/shared/validation'
import type { TableColumn } from '@/types/table'
import { formatDecimal, formatMoney, formatPercent } from '@/utils/format'
import type { FuturesFormResult } from '@/utils/futuresForm'

/** Tampilan hasil Futures (PRD bagian 7.4): kartu ringkasan, PnL berlapis, dan audit likuidasi. */
const props = defineProps<{ result: FuturesFormResult; warnings: ValidationIssue[] }>()

const MODE_LABEL: Record<LiquidationMode, string> = { cross: 'Cross', isolated: 'Isolated' }

const view = computed(() => {
  const { input, result, fundingActive, maxLoss } = props.result
  const long = input.direction === 'long'
  const usdt = (value: Dec, showPlus = false) => formatMoney(value, 'USDT', { showPlus })
  const quantityDecimals = Math.max(0, input.stepSize.decimalPlaces())

  const fundingText = (value: Dec) => (fundingActive ? usdt(value, true) : 'Tidak dihitung')
  const pnlRows = [
    { item: 'Gross PnL', tp: usdt(result.tp.gross, true), sl: usdt(result.sl.gross, true) },
    { item: 'Total Fee', tp: usdt(result.tp.totalFee.negated(), true), sl: usdt(result.sl.totalFee.negated(), true) },
    { item: 'Net sebelum Funding', tp: usdt(result.tp.netBeforeFunding, true), sl: usdt(result.sl.netBeforeFunding, true) },
    {
      item: fundingActive ? `Funding (${result.fundingIntervals.toString()} interval, estimasi)` : 'Funding',
      tp: fundingText(result.tp.funding),
      sl: fundingText(result.sl.funding),
    },
    { item: 'Net setelah Funding', tp: usdt(result.tp.net, true), sl: usdt(result.sl.net, true) },
    {
      item: 'ROE',
      tp: formatPercent(result.tp.roe, { showPlus: true }),
      sl: formatPercent(result.sl.roe, { showPlus: true }),
    },
  ]

  const liquidationRow = (estimate: LiquidationEstimate) => ({
    mode: MODE_LABEL[estimate.mode],
    price: estimate.price ? usdt(estimate.price) : '-',
    distance: estimate.distancePct ? formatPercent(estimate.distancePct) : '-',
    status:
      estimate.status === 'danger'
        ? '! BAHAYA'
        : estimate.status === 'never'
          ? 'Tidak Terlikuidasi'
          : 'Aman',
  })

  const { guard } = result.liquidation
  const dangerText = guard.danger
    ? `Likuidasi ${guard.violated.map((mode) => MODE_LABEL[mode]).join(' dan ')} terjadi sebelum Stop Loss tercapai: harga likuidasi terdekat ${usdt(guard.nearestPrice!)} berada ${long ? 'di atas' : 'di bawah'} Stop Loss ${usdt(input.stopLoss)}. Turunkan leverage atau tambah margin.`
    : ''

  return {
    quantity: formatDecimal(result.quantity, { decimals: quantityDecimals }),
    maxLossNote: maxLoss ? `Batas rugi ${usdt(maxLoss.usdt)}` : '',
    cards: {
      notional: usdt(result.notional),
      margin: usdt(result.initialMargin),
      free: usdt(result.freeBalance),
      leverage: `${formatDecimal(result.exchangeLeverage)}x`,
      leverageNote: `Efektif ${formatDecimal(result.effectiveLeverage, { decimals: 2 })}x terhadap saldo`,
      rr: result.riskReward ? `${formatDecimal(result.riskReward, { decimals: 2 })} : 1` : '-',
      breakEven: usdt(result.breakEven),
    },
    pnlRows,
    liquidationRows: [liquidationRow(result.liquidation.cross), liquidationRow(result.liquidation.isolated)],
    dangerText,
    other: result.otherPositions
      ? {
          wallet: usdt(result.otherPositions.walletBalanceTotal),
          risk: `${usdt(result.otherPositions.totalRisk)} (${formatPercent(result.otherPositions.totalRiskPct)})`,
        }
      : null,
  }
})

const pnlColumns: TableColumn[] = [
  { key: 'item', label: 'Komponen' },
  { key: 'tp', label: 'Take Profit', align: 'right' },
  { key: 'sl', label: 'Stop Loss', align: 'right' },
]

const liquidationColumns: TableColumn[] = [
  { key: 'mode', label: 'Mode' },
  { key: 'price', label: 'Harga Likuidasi (estimasi)', align: 'right' },
  { key: 'distance', label: 'Jarak dari Entry', align: 'right' },
  { key: 'status', label: 'Status SL' },
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <div
      v-if="view.dangerText"
      role="alert"
      class="rounded-lg border-2 border-rugi bg-permukaan p-4 text-sm"
    >
      <p class="font-semibold text-rugi"><span aria-hidden="true" class="mr-1.5">!</span>BAHAYA LIKUIDASI</p>
      <p class="mt-1">{{ view.dangerText }}</p>
    </div>

    <ul v-if="warnings.length > 0" class="flex flex-col gap-1 text-sm text-peringatan">
      <li v-for="warning in warnings" :key="warning.field + warning.message">
        <span aria-hidden="true" class="mr-1 font-semibold">!</span>{{ warning.message }}
      </li>
    </ul>

    <div class="grid grid-cols-2 gap-3">
      <ResultCard label="Ukuran Posisi (Q)" :value="view.quantity" :note="view.maxLossNote || undefined" />
      <ResultCard label="Nilai Kontrak" :value="view.cards.notional" />
      <ResultCard label="Margin Awal" :value="view.cards.margin" />
      <ResultCard label="Saldo Bebas" :value="view.cards.free" />
      <ResultCard label="Leverage" :value="view.cards.leverage" :note="view.cards.leverageNote" />
      <ResultCard label="Harga Impas" :value="view.cards.breakEven" />
      <ResultCard class="col-span-2" label="Risk Reward (RR)" :value="view.cards.rr" />
    </div>

    <ResultTable caption="PnL berlapis pada Take Profit dan Stop Loss" :columns="pnlColumns" :rows="view.pnlRows" />

    <section aria-label="Audit likuidasi" class="flex flex-col gap-2">
      <h3 class="text-sm font-semibold">Audit likuidasi <span class="font-normal text-teks/60">(estimasi)</span></h3>
      <ResultTable
        caption="Estimasi harga likuidasi Cross dan Isolated"
        :columns="liquidationColumns"
        :rows="view.liquidationRows"
      />
      <p class="text-xs text-teks/60">
        Estimasi untuk satu posisi dengan MMR tunggal. Bursa memakai mark price dan MMR berjenjang, jadi bandingkan
        dengan kalkulator resmi bursa sebelum mengambil keputusan.
      </p>
    </section>

    <section v-if="view.other" aria-label="Posisi lain" class="grid grid-cols-2 gap-3">
      <ResultCard label="Saldo Dompet Total" :value="view.other.wallet" />
      <ResultCard label="Total Risiko Gabungan" :value="view.other.risk" tone="warning" />
      <p class="col-span-2 text-xs text-teks/60">Estimasi likuidasi Cross tidak memperhitungkan posisi lain.</p>
    </section>
  </div>
</template>