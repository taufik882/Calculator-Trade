import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import { fundingEffect } from './sizing'
import type { FuturesInput, PnlLayer } from './types'

/** PnL berlapis, ROE, RR, dan harga impas (PRD bagian 7.3 Tahap 2 dan 3). Fungsi murni. */

export interface PnlResult {
  notional: Dec
  initialMargin: Dec
  entryFee: Dec
  /** Nominal funding bertanda: negatif bila beban, positif bila pendapatan. */
  fundingNominal: Dec
  tp: PnlLayer
  sl: PnlLayer
  riskReward: Dec | null
  breakEven: Dec
}

export function computePnl(input: FuturesInput, quantity: Dec): PnlResult {
  const long = input.direction === 'long'
  const { entry, stopLoss, takeProfit } = input
  const feeIn = input.entryFeePct.div(100)
  const feeTp = input.takeProfitFeePct.div(100)
  const feeSl = input.stopLossFeePct.div(100)

  const notional = quantity.times(entry)
  const initialMargin = notional.div(input.leverage)
  const entryFee = notional.times(feeIn)

  const effect = fundingEffect(input.direction, input.fundingRatePct)
  const fundingMagnitude = notional.times(input.fundingRatePct.abs().div(100)).times(input.fundingIntervals)
  const fundingNominal =
    effect === 'cost' ? fundingMagnitude.negated() : effect === 'income' ? fundingMagnitude : new D(0)

  const layer = (exitPrice: Dec, exitFeeRate: Dec): PnlLayer => {
    const gross = long ? quantity.times(exitPrice.minus(entry)) : quantity.times(entry.minus(exitPrice))
    const exitFee = quantity.times(exitPrice).times(exitFeeRate)
    const netBeforeFunding = gross.minus(entryFee).minus(exitFee)
    const net = netBeforeFunding.plus(fundingNominal)
    return {
      gross,
      entryFee,
      exitFee,
      totalFee: entryFee.plus(exitFee),
      netBeforeFunding,
      funding: fundingNominal,
      net,
      roe: net.div(initialMargin).times(100),
    }
  }

  const tp = layer(takeProfit, feeTp)
  const sl = layer(stopLoss, feeSl)

  const breakEven = long
    ? notional.plus(entryFee).minus(fundingNominal).div(quantity.times(new D(1).minus(feeSl)))
    : notional.minus(entryFee).plus(fundingNominal).div(quantity.times(new D(1).plus(feeSl)))

  return {
    notional,
    initialMargin,
    entryFee,
    fundingNominal,
    tp,
    sl,
    riskReward: sl.net.isZero() ? null : tp.net.div(sl.net.abs()),
    breakEven,
  }
}