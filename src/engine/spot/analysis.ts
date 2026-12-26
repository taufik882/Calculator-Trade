import type { Dec } from '@/engine/shared/decimal'
import type { WarningRule } from './execution'
import { generateGrid } from './grid'
import type { GridMethod, GridResult, GridRounding } from './grid'
import { evaluatePlan } from './scenario'
import type { PlanResult } from './scenario'
import { customWeights, equalRiskWeights, fixWeights, pyramidWeights } from './weights'

/** Spot Analisis: perbandingan skenario PoV 1 dan PoV 2 beserta Partial Fill Matrix (PRD bagian 5.3 Tahap 1, 2, 5). */

export type ScenarioKey = 'fix' | 'pyramid' | 'equalRisk' | 'custom'

export interface AnalysisInput {
  capital: Dec
  stopLoss: Dec
  feeBuyPct: Dec
  feeSellPct: Dec
  unitStep: Dec
  warning: WarningRule
  /** Harga entry PoV 1, sudah diurutkan menurun (E_1 tertinggi). */
  entries: readonly Dec[]
  /** Skor Conviction per level (urutan sama dengan entries), atau null bila toggle nonaktif. */
  convictions: readonly Dec[] | null
  /** Persentase Custom per level (urutan sama dengan entries). Wajib berjumlah 100 bila skenario custom dipilih. */
  customPercents: readonly Dec[] | null
  takeProfits: readonly Dec[]
  splits: readonly Dec[]
  scenarios: readonly ScenarioKey[]
  grid: { method: GridMethod; rounding: GridRounding }
}

export interface PartialFillRow {
  /** Jumlah level yang terisi (1 sampai n). */
  k: number
  /** Harga pemicu: harga level ke-k. */
  triggerPrice: Dec
  totalUnits: Dec
  /** Modal aktif bersih: nilai beli ditambah fee beli untuk level yang terisi. */
  activeNetCapital: Dec
  averagePrice: Dec | null
  stopLossLoss: Dec
  takeProfitProfit: Dec
  riskReward: Dec | null
}

export interface PovResult {
  prices: Dec[]
  weights: Dec[]
  /** Rencana terisi penuh (sama dengan baris Partial Fill terakhir). */
  plan: PlanResult
  matrix: PartialFillRow[]
}

export interface ScenarioResult {
  key: ScenarioKey
  pov1: PovResult
  /** Null bila PoV 2 tidak aktif (n kurang dari 2, E_1 sama dengan E_n, atau grid runtuh). */
  pov2: PovResult | null
  /** Selisih terisi penuh PoV 1 dikurangi PoV 2 pada nilai yang belum dibulatkan; null bila PoV 2 tidak ada atau salah satu sisi tidak terdefinisi. */
  fullFillDelta: { averagePrice: Dec | null; riskReward: Dec | null } | null
}

export interface AnalysisResult {
  /** Grid PoV 2; null bila PoV 2 tidak aktif karena n kurang dari 2 atau E_1 sama dengan E_n. */
  grid: GridResult | null
  scenarios: ScenarioResult[]
}

function weightsFor(
  key: ScenarioKey,
  prices: readonly Dec[],
  input: AnalysisInput,
  withConviction: boolean,
): Dec[] {
  switch (key) {
    case 'fix':
      return fixWeights(prices.length)
    case 'pyramid':
      return pyramidWeights(prices.length)
    case 'equalRisk':
      // PoV 2 memakai Equal Risk netral (C = 1) agar sebanding (Opsi B).
      return equalRiskWeights(prices, input.stopLoss, withConviction ? (input.convictions ?? undefined) : undefined)
    case 'custom': {
      const weights = input.customPercents ? customWeights(input.customPercents) : null
      if (!weights) throw new RangeError('Skenario Custom memerlukan persentase yang berjumlah 100.')
      return weights
    }
  }
}

function buildPov(prices: readonly Dec[], weights: readonly Dec[], input: AnalysisInput): PovResult {
  const plans = prices.map((_, index) =>
    evaluatePlan({
      capital: input.capital,
      prices: prices.slice(0, index + 1),
      weights: weights.slice(0, index + 1),
      unitStep: input.unitStep,
      feeBuyPct: input.feeBuyPct,
      warning: input.warning,
      stopLoss: input.stopLoss,
      feeSellPct: input.feeSellPct,
      takeProfits: input.takeProfits,
      splits: input.splits,
    }),
  )
  const matrix = plans.map((plan, index): PartialFillRow => ({
    k: index + 1,
    triggerPrice: prices[index]!,
    totalUnits: plan.execution.totalUnits,
    activeNetCapital: plan.execution.totalCost,
    averagePrice: plan.execution.averagePrice,
    stopLossLoss: plan.risk.stopLossLoss,
    takeProfitProfit: plan.risk.takeProfitProfit,
    riskReward: plan.risk.riskReward,
  }))
  return { prices: [...prices], weights: [...weights], plan: plans[plans.length - 1]!, matrix }
}

/**
 * Menghitung seluruh skenario terpilih pada PoV 1 dan PoV 2. Bobot Partial Fill tetap dari skenario
 * terisi penuh dan tidak dinormalisasi ulang, sehingga sisa kas pada level yang belum terisi tampak.
 * Kesalahan pemrograman berupa RangeError: entry kosong atau tidak terurut menurun, entry tidak lebih
 * besar dari SL, TP tidak di atas entry tertinggi, panjang data pendamping tidak sama, atau skenario
 * Custom tanpa persentase yang berjumlah 100.
 */
export function analyzeSpot(input: AnalysisInput): AnalysisResult {
  const { entries } = input
  const count = entries.length
  if (count < 1) throw new RangeError('Minimal satu level entry diperlukan.')
  if (!input.capital.gt(0)) throw new RangeError('Modal harus lebih besar dari 0.')
  if (entries.some((price, index) => index > 0 && price.gt(entries[index - 1]!))) {
    throw new RangeError('Level entry harus terurut menurun dari harga tertinggi.')
  }
  if (!entries.every((price) => price.gt(input.stopLoss))) {
    throw new RangeError('Setiap harga entry harus lebih besar dari stop loss.')
  }
  if (input.takeProfits.length === 0 || !input.takeProfits.every((price) => price.gt(entries[0]!))) {
    throw new RangeError('Setiap harga TP harus lebih besar dari harga entry tertinggi.')
  }
  if (input.convictions && input.convictions.length !== count) {
    throw new RangeError('Jumlah skor Conviction harus sama dengan jumlah level.')
  }
  if (input.customPercents && input.customPercents.length !== count) {
    throw new RangeError('Jumlah persentase Custom harus sama dengan jumlah level.')
  }
  if (input.scenarios.length === 0) throw new RangeError('Pilih minimal satu skenario.')

  const pov2Active = count >= 2 && entries[0]!.gt(entries[count - 1]!)
  const grid = pov2Active
    ? generateGrid(entries[0]!, entries[count - 1]!, count, input.grid.method, input.grid.rounding)
    : null
  const gridPrices = grid && !grid.collapsed ? grid.prices : null

  const scenarios = input.scenarios.map((key): ScenarioResult => {
    const pov1 = buildPov(entries, weightsFor(key, entries, input, true), input)
    const pov2 = gridPrices ? buildPov(gridPrices, weightsFor(key, gridPrices, input, false), input) : null

    let fullFillDelta: ScenarioResult['fullFillDelta'] = null
    if (pov2) {
      const a = pov1.plan
      const b = pov2.plan
      fullFillDelta = {
        averagePrice:
          a.execution.averagePrice && b.execution.averagePrice ? a.execution.averagePrice.minus(b.execution.averagePrice) : null,
        riskReward: a.risk.riskReward && b.risk.riskReward ? a.risk.riskReward.minus(b.risk.riskReward) : null,
      }
    }
    return { key, pov1, pov2, fullFillDelta }
  })

  return { grid, scenarios }
}