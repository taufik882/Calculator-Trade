import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import { floorWithGuard } from '@/engine/shared/floor'

/** Risiko dan target (PRD bagian 5.3 Tahap 4). Fungsi murni. */

export interface RiskInput {
  totalUnits: Dec
  /** Total Modal Terpakai Bersih dari Tahap 3. */
  totalCost: Dec
  stopLoss: Dec
  takeProfits: readonly Dec[]
  /** Pecahan jual per TP, sejajar dengan `takeProfits`. Total diharapkan 1 (divalidasi pemanggil). */
  splits: readonly Dec[]
  unitStep: Dec
  /** Fee jual dalam persen, satu nilai untuk TP dan SL. */
  feeSellPct: Dec
}

export interface TakeProfitFill {
  price: Dec
  units: Dec
  netValue: Dec
}

export interface RiskResult {
  stopLossNetValue: Dec
  /** Rugi SL bersih = modal terpakai bersih dikurangi nilai SL bersih. */
  stopLossLoss: Dec
  takeProfits: TakeProfitFill[]
  totalTakeProfitNet: Dec
  takeProfitProfit: Dec
  /** Profit TP dibagi rugi SL; null bila rugi SL tidak positif (belum ada unit terbeli). */
  riskReward: Dec | null
}

/**
 * Pembagian jual bawaan (PRD bagian 5.2 butir 8): satu level 100%, tiga level 20%, 30%,
 * dan 50%, selain itu dibagi rata. Dikembalikan sebagai pecahan.
 */
export function defaultTakeProfitSplits(count: number): Dec[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError('Jumlah level TP harus bilangan bulat minimal 1.')
  }
  if (count === 3) return [new D('0.2'), new D('0.3'), new D('0.5')]
  return Array.from({ length: count }, () => new D(1).div(count))
}

export function computeRisk(input: RiskInput): RiskResult {
  const { totalUnits, totalCost, stopLoss, takeProfits, splits, unitStep } = input
  if (takeProfits.length === 0) throw new RangeError('Minimal satu level TP diperlukan.')
  if (takeProfits.length !== splits.length) {
    throw new RangeError('Jumlah level TP dan pembagian jual harus sama.')
  }
  const sellFactor = new D(1).minus(input.feeSellPct.div(100))

  const stopLossNetValue = totalUnits.times(stopLoss).times(sellFactor)
  const stopLossLoss = totalCost.minus(stopLossNetValue)

  // TP selain yang terakhir dibulatkan ke bawah ke kelipatan dQ; TP terakhir menjual sisa.
  let sold = new D(0)
  const fills = takeProfits.map((price, index): TakeProfitFill => {
    const isLast = index === takeProfits.length - 1
    const units = isLast
      ? totalUnits.minus(sold)
      : floorWithGuard(totalUnits.times(splits[index]!).div(unitStep)).times(unitStep)
    sold = sold.plus(units)
    return { price, units, netValue: units.times(price).times(sellFactor) }
  })

  const totalTakeProfitNet = fills.reduce((total, fill) => total.plus(fill.netValue), new D(0))
  const takeProfitProfit = totalTakeProfitNet.minus(totalCost)

  return {
    stopLossNetValue,
    stopLossLoss,
    takeProfits: fills,
    totalTakeProfitNet,
    takeProfitProfit,
    riskReward: stopLossLoss.gt(0) ? takeProfitProfit.div(stopLossLoss) : null,
  }
}