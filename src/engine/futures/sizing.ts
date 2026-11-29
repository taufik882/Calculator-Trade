import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import { floorWithGuard } from '@/engine/shared/floor'
import type { Direction, FuturesInput } from './types'

/** Ukuran posisi (PRD bagian 7.3 Tahap 1). Fungsi murni. */

/** Dampak funding: beban bagi Long dengan FR positif atau Short dengan FR negatif, selain itu pendapatan. */
export type FundingEffect = 'cost' | 'income' | 'none'

export function fundingEffect(direction: Direction, fundingRatePct: Dec): FundingEffect {
  if (fundingRatePct.isZero()) return 'none'
  const positive = fundingRatePct.gt(0)
  return (direction === 'long') === positive ? 'cost' : 'income'
}

/** k = floor(durasi / interval). Durasi negatif dianggap 0. Estimasi, bukan jadwal settlement sebenarnya. */
export function fundingIntervals(durationHours: Dec, intervalHours: Dec): Dec {
  if (!intervalHours.gt(0)) throw new RangeError('Interval funding harus lebih besar dari 0.')
  if (!durationHours.gt(0)) return new D(0)
  return floorWithGuard(durationHours.div(intervalHours))
}

/**
 * Beban risiko per unit pada mode Manajemen Risiko:
 * |E - SL| + E * r_in + SL * r_out_sl + beban funding. Funding hanya ditambahkan bila
 * merugikan posisi; funding yang menguntungkan dihitung nol (keputusan Langkah 2).
 */
export function riskPerUnit(input: FuturesInput): Dec {
  const feeIn = input.entryFeePct.div(100)
  const feeSl = input.stopLossFeePct.div(100)
  const fundingBurden =
    fundingEffect(input.direction, input.fundingRatePct) === 'cost'
      ? input.entry.times(input.fundingIntervals).times(input.fundingRatePct.abs().div(100))
      : new D(0)
  return input.entry
    .minus(input.stopLoss)
    .abs()
    .plus(input.entry.times(feeIn))
    .plus(input.stopLoss.times(feeSl))
    .plus(fundingBurden)
}

/** Ukuran posisi Q, dibulatkan ke bawah ke kelipatan Step Size. Bisa 0 bila modal atau batas rugi terlalu kecil. */
export function positionQuantity(input: FuturesInput): Dec {
  const { sizing, entry, stepSize } = input
  if (sizing.mode === 'manual') {
    return floorWithGuard(sizing.margin.times(input.leverage).div(entry.times(stepSize))).times(stepSize)
  }
  return floorWithGuard(sizing.maxLoss.div(riskPerUnit(input).times(stepSize))).times(stepSize)
}