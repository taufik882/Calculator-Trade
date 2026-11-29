import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { PnlResult } from './pnl'
import type { FuturesInput, LiquidationEstimate, LiquidationGuard, LiquidationMode } from './types'

/**
 * Estimasi likuidasi Cross dan Isolated serta Liquidation Guard (PRD bagian 7.2 butir 4 dan
 * 7.3 Tahap 4). Mengasumsikan satu posisi dan MMR tunggal; bursa memakai mark price dan MMR
 * berjenjang, sehingga hasil hanyalah estimasi.
 */

function estimate(
  mode: LiquidationMode,
  collateral: Dec,
  input: FuturesInput,
  quantity: Dec,
  notional: Dec,
): LiquidationEstimate {
  const long = input.direction === 'long'
  const mmr = input.mmrPct.div(100)
  const feeSl = input.stopLossFeePct.div(100)

  const denominator = long ? new D(1).minus(mmr).minus(feeSl) : new D(1).plus(mmr).plus(feeSl)
  if (!denominator.gt(0)) throw new RangeError('MMR dan fee SL terlalu besar untuk menghitung likuidasi.')

  const price = long
    ? notional.minus(collateral).div(quantity.times(denominator))
    : notional.plus(collateral).div(quantity.times(denominator))

  if (long && !price.gt(0)) return { mode, price: null, distancePct: null, status: 'never' }

  const danger = long ? input.stopLoss.lte(price) : input.stopLoss.gte(price)
  return {
    mode,
    price,
    distancePct: price.minus(input.entry).abs().div(input.entry).times(100),
    status: danger ? 'danger' : 'safe',
  }
}

export function estimateLiquidation(input: FuturesInput, quantity: Dec, pnl: PnlResult) {
  // Hanya funding yang membebani yang mengurangi jaminan; pendapatan tidak dihitung.
  const burden = pnl.fundingNominal.lt(0) ? pnl.fundingNominal : new D(0)
  const crossCollateral = input.balance.minus(pnl.entryFee).plus(burden)
  const isolatedCollateral = pnl.initialMargin.minus(pnl.entryFee).plus(burden)

  const cross = estimate('cross', crossCollateral, input, quantity, pnl.notional)
  const isolated = estimate('isolated', isolatedCollateral, input, quantity, pnl.notional)

  const violated = [cross, isolated].filter((item) => item.status === 'danger').map((item) => item.mode)
  const prices = [cross, isolated].flatMap((item) => (item.price ? [item.price] : []))
  const long = input.direction === 'long'
  const nearestPrice =
    prices.length === 0 ? null : prices.reduce((best, price) => (long ? (price.gt(best) ? price : best) : price.lt(best) ? price : best))

  const guard: LiquidationGuard = { danger: violated.length > 0, violated, nearestPrice }
  return { cross, isolated, guard }
}