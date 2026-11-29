import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import { SAHAM_LOT_SIZE, cryptoUnitStep } from '../execution'
import { defaultTakeProfitSplits } from '../risk'
import { evaluatePlan } from '../scenario'
import type { PlanInput } from '../scenario'
import { customWeights, equalRiskWeights, fixWeights, pyramidWeights } from '../weights'

/*
 * Pengujian ujung ke ujung rencana spot terhadap tabel PRD bagian 13 dan model referensi
 * Python eksak (CP-11). Uang dibulatkan dua desimal sesuai PRD.
 */
const decs = (values: (string | number)[]) => values.map((value) => new D(value))
const fx = (value: Dec | null, dp = 2) => value?.toFixed(dp, D.ROUND_HALF_UP) ?? null
const lots = (plan: ReturnType<typeof evaluatePlan>) => plan.execution.fills.map((fill) => fill.multiples.toNumber())

const entries = decs([1480, 1390, 1120, 1020])
const gridPov2 = decs([1480, 1305, 1155, 1020])
const stopLoss = new D(900)

const sahamPlan = (overrides: Partial<PlanInput> = {}): PlanInput => ({
  capital: new D(100_000_000),
  prices: entries,
  weights: equalRiskWeights(entries, stopLoss),
  unitStep: SAHAM_LOT_SIZE,
  feeBuyPct: new D('0.15'),
  warning: { kind: 'saham' },
  stopLoss,
  feeSellPct: new D('0.25'),
  takeProfits: decs([1800]),
  splits: decs([1]),
  ...overrides,
})

describe('kasus PRD 13.1: tabel skenario terisi penuh', () => {
  it('PoV 1 Equal Risk', () => {
    const plan = evaluatePlan(sahamPlan())
    expect(lots(plan)).toEqual([90, 107, 239, 438])
    expect(fx(plan.execution.totalCost)).toBe('99786455.50')
    expect(fx(plan.execution.remainingCash)).toBe('213544.50')
    expect(fx(plan.execution.averagePrice)).toBe('1140.01')
    expect(fx(plan.risk.stopLossLoss)).toBe('21323105.50')
    expect(fx(plan.risk.takeProfitProfit)).toBe('57140244.50')
    expect(fx(plan.risk.riskReward)).toBe('2.68')
  })

  it('PoV 1 Fix', () => {
    const plan = evaluatePlan(sahamPlan({ weights: fixWeights(4) }))
    expect(lots(plan)).toEqual([168, 179, 222, 244])
    expect(fx(plan.execution.totalCost)).toBe('99646245.50')
    expect(fx(plan.execution.averagePrice)).toBe('1223.83')
    expect(fx(plan.risk.stopLossLoss)).toBe('26659170.50')
    expect(fx(plan.risk.takeProfitProfit)).toBe('46327904.50')
    expect(fx(plan.risk.riskReward)).toBe('1.74')
  })

  it('PoV 2 Equal Risk (Opsi B, C = 1) pada harga grid', () => {
    const plan = evaluatePlan(sahamPlan({ prices: gridPov2, weights: equalRiskWeights(gridPov2, stopLoss) }))
    expect(lots(plan)).toEqual([91, 131, 208, 442])
    expect(fx(plan.execution.totalCost)).toBe('99821007.25')
    expect(fx(plan.execution.remainingCash)).toBe('178992.75')
    expect(fx(plan.execution.averagePrice)).toBe('1143.02')
    expect(fx(plan.risk.stopLossLoss)).toBe('21537207.25')
    expect(fx(plan.risk.takeProfitProfit)).toBe('56746592.75')
    expect(fx(plan.risk.riskReward)).toBe('2.63')
  })

  it('selisih terisi penuh dari nilai yang belum dibulatkan: harga rata-rata -3,01 dan RR +0,04', () => {
    const pov1 = evaluatePlan(sahamPlan())
    const pov2 = evaluatePlan(sahamPlan({ prices: gridPov2, weights: equalRiskWeights(gridPov2, stopLoss) }))
    expect(fx(pov1.execution.averagePrice!.minus(pov2.execution.averagePrice!))).toBe('-3.01')
    expect(fx(pov1.risk.riskReward!.minus(pov2.risk.riskReward!))).toBe('0.04')
  })
})

describe('kasus PRD 13.1: Partial Fill Matrix (Equal Risk)', () => {
  // [k, lot, modal aktif bersih, harga rata-rata, rugi SL, profit TP, RR]
  type Row = [number, number, string, string, string, string, string]
  const pov1: Row[] = [
    [1, 90, '13339980.00', '1480.00', '5260230.00', '2819520.00', '0.54'],
    [2, 197, '28235289.50', '1431.12', '10549614.50', '7136060.50', '0.68'],
    [3, 436, '55043441.50', '1260.57', '15901541.50', '23240358.50', '1.46'],
    [4, 874, '99786455.50', '1140.01', '21323105.50', '57140244.50', '2.68'],
  ]
  const pov2: Row[] = [
    [1, 91, '13488202.00', '1480.00', '5318677.00', '2850848.00', '0.54'],
    [2, 222, '30609345.25', '1376.73', '10679295.25', '9250754.75', '0.87'],
    [3, 430, '54669381.25', '1269.48', '16066131.25', '22537118.75', '1.40'],
    [4, 872, '99821007.25', '1143.02', '21537207.25', '56746592.75', '2.63'],
  ]

  function check(prices: Dec[], rows: Row[]) {
    const weights = equalRiskWeights(prices, stopLoss)
    for (const [k, totalLots, cost, average, loss, profit, rr] of rows) {
      const plan = evaluatePlan(
        sahamPlan({ prices: prices.slice(0, k), weights: weights.slice(0, k) }),
      )
      const label = `k=${k}`
      expect(plan.execution.totalUnits.div(100).toNumber(), label).toBe(totalLots)
      expect(fx(plan.execution.totalCost), label).toBe(cost)
      expect(fx(plan.execution.averagePrice), label).toBe(average)
      expect(fx(plan.risk.stopLossLoss), label).toBe(loss)
      expect(fx(plan.risk.takeProfitProfit), label).toBe(profit)
      expect(fx(plan.risk.riskReward), label).toBe(rr)
    }
  }

  it('PoV 1, k = 1 sampai 4', () => check(entries, pov1))
  it('PoV 2, k = 1 sampai 4', () => check(gridPov2, pov2))
})

describe('kasus PRD 13.2: Spot Crypto (Rupiah, presisi 4 desimal, Equal Risk)', () => {
  it('seluruh keluaran terisi penuh', () => {
    const plan = evaluatePlan({
      capital: new D(100_000_000),
      prices: entries,
      weights: equalRiskWeights(entries, stopLoss),
      unitStep: cryptoUnitStep(4),
      feeBuyPct: new D('0.10'),
      warning: { kind: 'crypto', minOrderValue: null },
      stopLoss,
      feeSellPct: new D('0.10'),
      takeProfits: decs([1800]),
      splits: decs([1]),
    })
    expect(fx(plan.execution.totalUnits, 4)).toBe('87606.2630')
    expect(fx(plan.execution.totalCost)).toBe('99999999.71')
    expect(fx(plan.execution.remainingCash)).toBe('0.29')
    expect(fx(plan.execution.averagePrice)).toBe('1140.33')
    expect(fx(plan.risk.stopLossLoss)).toBe('21233208.65')
    expect(fx(plan.risk.takeProfitProfit)).toBe('57533582.41')
    expect(fx(plan.risk.riskReward)).toBe('2.71')
  })

  it('tiga TP dengan pembulatan unit ke 0,0001 (model referensi)', () => {
    const plan = evaluatePlan({
      capital: new D(100_000_000),
      prices: entries,
      weights: equalRiskWeights(entries, stopLoss),
      unitStep: cryptoUnitStep(4),
      feeBuyPct: new D('0.10'),
      warning: { kind: 'crypto', minOrderValue: null },
      stopLoss,
      feeSellPct: new D('0.10'),
      takeProfits: decs([1500, 1700, 1900]),
      splits: defaultTakeProfitSplits(3),
    })
    expect(plan.risk.takeProfits.map((fill) => fx(fill.units, 4))).toEqual([
      '17521.2526',
      '26281.8789',
      '43803.1315',
    ])
    expect(fx(plan.risk.totalTakeProfitNet)).toBe('154032835.86')
    expect(fx(plan.risk.takeProfitProfit)).toBe('54032836.14')
    expect(fx(plan.risk.riskReward)).toBe('2.54')
  })
})

describe('skenario tambahan terhadap model referensi eksak', () => {
  it('Equal Risk dengan Conviction [5, 3, 8, 2]', () => {
    const plan = evaluatePlan(sahamPlan({ weights: equalRiskWeights(entries, stopLoss, decs([5, 3, 8, 2])) }))
    expect(lots(plan)).toEqual([108, 77, 459, 210])
    expect(fx(plan.execution.totalCost)).toBe('99664272.50')
    expect(fx(plan.risk.stopLossLoss)).toBe('22996422.50')
    expect(fx(plan.risk.takeProfitProfit)).toBe('53671427.50')
    expect(fx(plan.risk.riskReward)).toBe('2.33')
  })

  it('Custom 40/30/20/10', () => {
    const plan = evaluatePlan(sahamPlan({ weights: customWeights(decs([40, 30, 20, 10]))! }))
    expect(lots(plan)).toEqual([269, 215, 178, 97])
    expect(fx(plan.execution.totalCost)).toBe('99676290.50')
    expect(fx(plan.execution.averagePrice)).toBe('1311.29')
    expect(fx(plan.risk.stopLossLoss)).toBe('31537065.50')
    expect(fx(plan.risk.takeProfitProfit)).toBe('36602159.50')
    expect(fx(plan.risk.riskReward)).toBe('1.16')
  })

  it('Pyramid dengan tiga TP bawaan 20/30/50', () => {
    const plan = evaluatePlan(
      sahamPlan({
        weights: pyramidWeights(4),
        takeProfits: decs([1700, 1800, 1900]),
        splits: defaultTakeProfitSplits(3),
      }),
    )
    expect(lots(plan)).toEqual([67, 143, 267, 391])
    expect(fx(plan.execution.totalCost)).toBe('99728368.50')
    expect(fx(plan.execution.averagePrice)).toBe('1147.22')
    expect(fx(plan.risk.totalTakeProfitNet)).toBe('158462850.00')
    expect(fx(plan.risk.riskReward)).toBe('2.69')
  })

  it('modal terlalu kecil: tidak ada unit, rugi dan profit nol, RR null', () => {
    const plan = evaluatePlan(sahamPlan({ capital: new D(100_000), weights: fixWeights(4) }))
    expect(plan.execution.averagePrice).toBeNull()
    expect(fx(plan.risk.stopLossLoss)).toBe('0.00')
    expect(fx(plan.risk.takeProfitProfit)).toBe('0.00')
    expect(plan.risk.riskReward).toBeNull()
  })

  it('satu level (n = 1) berfungsi: seluruh modal ke satu harga', () => {
    const plan = evaluatePlan(sahamPlan({ prices: decs([1480]), weights: fixWeights(1) }))
    expect(lots(plan)).toEqual([674])
    expect(fx(plan.execution.averagePrice)).toBe('1480.00')
    expect(fx(plan.execution.totalCost)).toBe('99901628.00')
  })
})