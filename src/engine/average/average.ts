import type { Dec } from '@/engine/shared/decimal'
import { floorWithGuard } from '@/engine/shared/floor'

/** Average Posisi Spot (PRD bagian 6). Fungsi murni. */

/** Penambahan dalam dana (dibulatkan ke bawah ke kelipatan unit) atau dalam jumlah unit langsung. */
export type AddInput = { mode: 'funds'; funds: Dec } | { mode: 'units'; units: Dec }

export interface AverageInput {
  /** Unit posisi lama: lembar pada saham (lot x 100), koin pada crypto. */
  oldUnits: Dec
  /** Harga rata-rata beli lama, belum termasuk fee. */
  oldAveragePrice: Dec
  addPrice: Dec
  add: AddInput
  /** dQ: kelipatan unit terkecil (100 lembar pada saham, 10 pangkat minus d pada crypto). */
  unitStep: Dec
  /** Fee dalam persen (0,15 berarti 0,15%). */
  feeBuyPct: Dec
  feeSellPct: Dec
}

export interface AverageResult {
  /** Jumlah kelipatan dQ yang terbeli pada mode dana; null pada mode jumlah unit. */
  addMultiples: Dec | null
  addUnits: Dec
  addPurchaseValue: Dec
  addBuyFee: Dec
  /** Dana yang tersisa pada mode dana; null pada mode jumlah unit. */
  remainingFunds: Dec | null
  totalUnits: Dec
  newAveragePrice: Dec
  /** Harga rata-rata baru dikurangi lama: negatif berarti turun. */
  averageChange: Dec
  /** Perubahan dalam persen terhadap harga rata-rata lama. */
  averageChangePct: Dec
  /** Harga impas baru: harga rata-rata baru x (1 + fee beli) / (1 - fee jual). */
  breakEvenPrice: Dec
}

/**
 * Menghitung harga rata-rata baru setelah entry tambahan. Kesalahan pemrograman berupa
 * RangeError: unit lama, harga, dan dana atau jumlah tambahan harus lebih besar dari 0, fee
 * beli di antara 0 dan 100, serta fee jual kurang dari 100. Pemanggil memvalidasinya lebih dulu.
 */
export function computeAverage(input: AverageInput): AverageResult {
  const { oldUnits, oldAveragePrice, addPrice, add, unitStep } = input
  if (![oldUnits, oldAveragePrice, addPrice, unitStep].every((value) => value.gt(0))) {
    throw new RangeError('Unit lama, harga rata-rata lama, harga tambahan, dan satuan unit harus lebih besar dari 0.')
  }
  if ((add.mode === 'funds' ? add.funds : add.units).lte(0)) {
    throw new RangeError('Dana atau jumlah tambahan harus lebih besar dari 0.')
  }
  if (input.feeBuyPct.isNegative() || input.feeBuyPct.gt(100)) throw new RangeError('Fee beli harus di antara 0 dan 100.')
  if (input.feeSellPct.isNegative() || !input.feeSellPct.lt(100)) {
    throw new RangeError('Fee jual harus di antara 0 dan kurang dari 100.')
  }

  const feeBuy = input.feeBuyPct.div(100)
  const feeSell = input.feeSellPct.div(100)

  let addMultiples: Dec | null = null
  let addUnits: Dec
  if (add.mode === 'funds') {
    addMultiples = floorWithGuard(add.funds.div(feeBuy.plus(1)).div(addPrice.times(unitStep)))
    addUnits = addMultiples.times(unitStep)
  } else {
    addUnits = add.units
  }

  const addPurchaseValue = addUnits.times(addPrice)
  const addBuyFee = addPurchaseValue.times(feeBuy)
  const totalUnits = oldUnits.plus(addUnits)
  const newAveragePrice = oldUnits.times(oldAveragePrice).plus(addPurchaseValue).div(totalUnits)
  const averageChange = newAveragePrice.minus(oldAveragePrice)

  return {
    addMultiples,
    addUnits,
    addPurchaseValue,
    addBuyFee,
    remainingFunds: add.mode === 'funds' ? add.funds.minus(addPurchaseValue).minus(addBuyFee) : null,
    totalUnits,
    newAveragePrice,
    averageChange,
    averageChangePct: averageChange.div(oldAveragePrice).times(100),
    breakEvenPrice: newAveragePrice.times(feeBuy.plus(1)).div(feeSell.negated().plus(1)),
  }
}