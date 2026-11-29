import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { FuturesInput } from '../types'

/** Nilai uang dua desimal sebagai teks, sesuai tampilan PRD. */
export const fx = (value: Dec | null, dp = 2) => value?.toFixed(dp, D.ROUND_HALF_UP) ?? null

/**
 * Parameter umum PRD bagian 13.3: saldo 2.000 USDT, BTC/USDT, step 0,001, MMR 0,5%, fee maker
 * 0,02% (entry dan TP), fee taker 0,05% (SL), funding +0,01% per 8 jam, durasi 24 jam
 * (3 interval), leverage 10x. Default berupa Kasus A (Long, Manual, margin 500).
 */
export function futuresInput(overrides: Partial<FuturesInput> = {}): FuturesInput {
  return {
    direction: 'long',
    balance: new D(2000),
    leverage: new D(10),
    sizing: { mode: 'manual', margin: new D(500) },
    entry: new D(60000),
    stopLoss: new D(58800),
    takeProfit: new D(63600),
    entryFeePct: new D('0.02'),
    takeProfitFeePct: new D('0.02'),
    stopLossFeePct: new D('0.05'),
    mmrPct: new D('0.5'),
    stepSize: new D('0.001'),
    fundingRatePct: new D('0.01'),
    fundingIntervals: new D(3),
    minNotional: null,
    otherPositions: null,
    ...overrides,
  }
}

/** Kasus B: Long, Manajemen Risiko, batas rugi 2% saldo = 40 USDT. */
export const caseB = () => futuresInput({ sizing: { mode: 'risk', maxLoss: new D(40) } })

/** Kasus C: Short, Manual, margin 500, SL 61.200, TP 56.400. */
export const caseC = () => futuresInput({ direction: 'short', stopLoss: new D(61200), takeProfit: new D(56400) })