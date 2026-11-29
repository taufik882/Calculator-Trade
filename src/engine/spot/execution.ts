import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import { floorWithGuard } from '@/engine/shared/floor'

/*
 * Mesin eksekusi unit (PRD bagian 5.3 Tahap 3). Fungsi murni tanpa ketergantungan UI.
 * Menerima irisan level dengan bobot apa adanya (tidak dinormalisasi ulang), sehingga
 * dapat dipakai ulang oleh Partial Fill Matrix.
 */

/** Satu lot saham berisi 100 lembar (PRD bagian 4 butir 5). */
export const SAHAM_LOT_SIZE = new D(100)

/** Kelipatan unit terkecil crypto: 10 pangkat minus d, dengan d presisi desimal koin. */
export function cryptoUnitStep(decimals: number): Dec {
  if (!Number.isInteger(decimals) || decimals < 0) {
    throw new RangeError('Presisi desimal koin harus bilangan bulat tidak negatif.')
  }
  return new D(10).pow(-decimals)
}

export type EntryWarning = 'min-lot' | 'min-order'

export type WarningRule =
  /** Saham: peringatan "Di Bawah Minimal Lot" bila kelipatan = 0. */
  | { kind: 'saham' }
  /** Crypto: peringatan "Di Bawah Minimal Order" bila nilai beli lebih kecil dari minimal order. */
  | { kind: 'crypto'; minOrderValue: Dec | null }

export interface ExecutionInput {
  capital: Dec
  prices: readonly Dec[]
  /** Pecahan bobot per level, sejajar dengan `prices`. */
  weights: readonly Dec[]
  /** dQ: kelipatan unit terkecil. */
  unitStep: Dec
  /** Fee beli dalam persen (0,15 berarti 0,15%). */
  feeBuyPct: Dec
  warning: WarningRule
}

export interface EntryFill {
  price: Dec
  weight: Dec
  grossFunds: Dec
  netFunds: Dec
  /** Jumlah kelipatan dQ (lot pada saham). */
  multiples: Dec
  units: Dec
  purchaseValue: Dec
  buyFee: Dec
  warning: EntryWarning | null
}

export interface Execution {
  fills: EntryFill[]
  totalUnits: Dec
  totalPurchaseValue: Dec
  totalBuyFee: Dec
  /** Total Modal Terpakai Bersih = total nilai beli + total fee beli. */
  totalCost: Dec
  remainingCash: Dec
  /** Total nilai beli dibagi total unit; null bila belum ada unit terbeli. */
  averagePrice: Dec | null
}

export function executeEntries(input: ExecutionInput): Execution {
  const { capital, prices, weights, unitStep, warning } = input
  if (prices.length !== weights.length) {
    throw new RangeError('Jumlah harga dan bobot harus sama.')
  }
  const feeBuy = input.feeBuyPct.div(100)

  const fills = prices.map((price, index): EntryFill => {
    const weight = weights[index]!
    const grossFunds = capital.times(weight)
    const netFunds = grossFunds.div(feeBuy.plus(1))
    const multiples = floorWithGuard(netFunds.div(price.times(unitStep)))
    const units = multiples.times(unitStep)
    const purchaseValue = units.times(price)
    const buyFee = purchaseValue.times(feeBuy)

    let entryWarning: EntryWarning | null = null
    if (warning.kind === 'saham') {
      if (multiples.isZero()) entryWarning = 'min-lot'
    } else if (warning.minOrderValue !== null && purchaseValue.lt(warning.minOrderValue)) {
      entryWarning = 'min-order'
    }
    return { price, weight, grossFunds, netFunds, multiples, units, purchaseValue, buyFee, warning: entryWarning }
  })

  const sum = (pick: (fill: EntryFill) => Dec) => fills.reduce((total, fill) => total.plus(pick(fill)), new D(0))
  const totalUnits = sum((fill) => fill.units)
  const totalPurchaseValue = sum((fill) => fill.purchaseValue)
  const totalBuyFee = sum((fill) => fill.buyFee)
  const totalCost = totalPurchaseValue.plus(totalBuyFee)

  return {
    fills,
    totalUnits,
    totalPurchaseValue,
    totalBuyFee,
    totalCost,
    remainingCash: capital.minus(totalCost),
    averagePrice: totalUnits.isZero() ? null : totalPurchaseValue.div(totalUnits),
  }
}