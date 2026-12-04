<script setup lang="ts">
import { computed } from 'vue'
import ResultCard from '@/components/ResultCard.vue'
import { formatDecimal, formatMoney, formatPercent } from '@/utils/format'
import type { SpreadFormResult } from '@/utils/spreadForm'

/** Tampilan hasil Spread (PRD bagian 8): spread, harga jual impas, dan kenaikan yang dibutuhkan. */
const props = defineProps<{ result: SpreadFormResult }>()

const view = computed(() => {
  const { result, currency, priceDecimals, input } = props.result
  const price = (value: typeof result.spreadAbsolute) => formatMoney(value, currency, { decimals: priceDecimals })
  return {
    spreadAbsolute: price(result.spreadAbsolute),
    spreadPct: formatPercent(result.spreadPct),
    breakEven: price(result.breakEvenSellPrice),
    rise: formatPercent(result.breakEvenRisePct),
    riseNote: `Tanpa fee: ${formatPercent(result.riseWithoutFeesPct)}`,
    spreadNote: `Terhadap harga tengah ${price(input.bid.plus(input.ask).div(2))}`,
    zeroFees: input.feeBuyPct.isZero() && input.feeSellPct.isZero(),
    fees: `Fee beli ${formatDecimal(input.feeBuyPct)}% dan fee jual ${formatDecimal(input.feeSellPct)}%`,
  }
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="grid grid-cols-2 gap-3">
      <ResultCard label="Spread Absolut" :value="view.spreadAbsolute" />
      <ResultCard label="Spread (%)" :value="view.spreadPct" :note="view.spreadNote" />
      <ResultCard label="Harga Jual Impas" :value="view.breakEven" :note="view.fees" />
      <ResultCard label="Kenaikan Harga untuk Impas" :value="view.rise" tone="warning" :note="view.riseNote" />
    </div>

    <p v-if="view.zeroFees" class="text-xs text-teks/60">
      Kedua fee bernilai 0, sehingga kenaikan untuk impas hanya mencerminkan spread.
    </p>
    <p class="text-xs text-teks/60">
      Harga jual impas adalah harga minimal agar tidak rugi bila membeli di Ask lalu langsung menjual kembali, sudah
      memperhitungkan fee beli dan fee jual. Bid dan Ask hanya mencerminkan level teratas order book, jadi order besar
      pada koin dengan likuiditas tipis dapat tereksekusi pada harga yang lebih buruk.
    </p>
  </div>
</template>