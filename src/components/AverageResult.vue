<script setup lang="ts">
import { computed } from 'vue'
import ResultCard from '@/components/ResultCard.vue'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { ValidationIssue } from '@/engine/shared/validation'
import { formatDecimal, formatMoney, formatPercent } from '@/utils/format'
import type { AverageFormResult } from '@/utils/averageForm'

/** Tampilan hasil Average Posisi (PRD bagian 6): unit tambahan, harga rata-rata baru, dan harga impas. */
const props = defineProps<{ result: AverageFormResult; warnings: ValidationIssue[] }>()

const view = computed(() => {
  const { input, result, currency, unitLabel, unitDecimals, priceDecimals } = props.result
  const isSaham = unitLabel === 'Lot'
  const divisor = isSaham ? new D(100) : new D(1)
  const units = (value: Dec) => formatDecimal(value.div(divisor), { decimals: unitDecimals })
  const money = (value: Dec) => formatMoney(value, currency)
  const price = (value: Dec) => formatMoney(value, currency, { decimals: priceDecimals })

  const change = result.averageChange
  const changeNote = change.isZero()
    ? `Tidak berubah dari ${price(input.oldAveragePrice)}`
    : `${change.isNegative() ? 'Turun' : 'Naik'} ${price(change.abs())} (${formatPercent(result.averageChangePct.abs())}) dari ${price(input.oldAveragePrice)}`

  return {
    unitLabel,
    cards: {
      addUnits: units(result.addUnits),
      addValue: money(result.addPurchaseValue),
      addFee: money(result.addBuyFee),
      remaining: result.remainingFunds ? money(result.remainingFunds) : null,
      totalUnits: units(result.totalUnits),
      average: price(result.newAveragePrice),
      changeNote,
      breakEven: price(result.breakEvenPrice),
    },
  }
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <ul v-if="warnings.length > 0" class="flex flex-col gap-1 text-sm text-peringatan">
      <li v-for="warning in warnings" :key="warning.field + warning.message">
        <span aria-hidden="true" class="mr-1 font-semibold">!</span>{{ warning.message }}
      </li>
    </ul>

    <div class="grid grid-cols-2 gap-3">
      <ResultCard class="col-span-2" label="Harga Rata-Rata Baru" :value="view.cards.average" :note="view.cards.changeNote" />
      <ResultCard :label="`${view.unitLabel} Tambahan`" :value="view.cards.addUnits" />
      <ResultCard :label="`Total ${view.unitLabel}`" :value="view.cards.totalUnits" />
      <ResultCard label="Nilai Beli Tambahan" :value="view.cards.addValue" />
      <ResultCard label="Fee Beli Tambahan" :value="view.cards.addFee" />
      <ResultCard v-if="view.cards.remaining" label="Sisa Dana" :value="view.cards.remaining" />
      <ResultCard label="Harga Impas Baru" :value="view.cards.breakEven" />
    </div>

    <p class="text-xs text-teks/60">
      Harga impas baru adalah harga jual minimal agar seluruh posisi tidak rugi, memperhitungkan fee beli dan fee
      jual pada harga rata-rata baru.
    </p>
  </div>
</template>