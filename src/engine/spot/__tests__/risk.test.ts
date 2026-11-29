import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import { computeRisk, defaultTakeProfitSplits } from '../risk'
import type { RiskInput } from '../risk'

/** Nilai harapan dari PRD 13.1 dan model referensi Python eksak (CP-11). */
const decs = (values: (string | number)[]) => values.map((value) => new D(value))
const fx = (value: Dec | null, dp = 2) => value?.toFixed(dp, D.ROUND_HALF_UP) ?? null

/** PoV 1 Equal Risk kasus 13.1: 87.400 lembar, modal terpakai bersih Rp99.786.455,50. */
const base = (overrides: Partial<RiskInput> = {}): RiskInput => ({
  totalUnits: new D(87_400),
  totalCost: new D('99786455.5'),
  stopLoss: new D(900),
  takeProfits: decs([1800]),
  splits: decs([1]),
  unitStep: new D(100),
  feeSellPct: new D('0.25'),
  ...overrides,
})

describe('defaultTakeProfitSplits', () => {
  it.each([
    [1, ['1']],
    [2, ['0.5', '0.5']],
    [3, ['0.2', '0.3', '0.5']],
    [4, ['0.25', '0.25', '0.25', '0.25']],
    [5, ['0.2', '0.2', '0.2', '0.2', '0.2']],
  ])('jumlah TP %i', (count, expected) => {
    expect(defaultTakeProfitSplits(count).map(String)).toEqual(expected)
  })

  it('menolak jumlah tidak sah', () => {
    expect(() => defaultTakeProfitSplits(0)).toThrow(RangeError)
  })
})

describe('computeRisk: kasus PRD 13.1', () => {
  it('satu TP: rugi SL, profit TP, dan RR', () => {
    const result = computeRisk(base())
    expect(fx(result.stopLossNetValue)).toBe('78463350.00')
    expect(fx(result.stopLossLoss)).toBe('21323105.50')
    expect(result.takeProfits.map((fill) => fill.units.toString())).toEqual(['87400'])
    expect(fx(result.totalTakeProfitNet)).toBe('156926700.00')
    expect(fx(result.takeProfitProfit)).toBe('57140244.50')
    expect(fx(result.riskReward)).toBe('2.68')
  })

  it('dua TP 50/50: seluruh unit terjual dan hasil sama karena harga rata-rata TP sama dengan TP tunggal', () => {
    const result = computeRisk(base({ takeProfits: decs([1600, 2000]), splits: decs(['0.5', '0.5']) }))
    expect(result.takeProfits.map((fill) => fill.units.toString())).toEqual(['43700', '43700'])
    expect(fx(result.totalTakeProfitNet)).toBe('156926700.00')
    expect(fx(result.takeProfitProfit)).toBe('57140244.50')
    expect(fx(result.riskReward)).toBe('2.68')
  })
})

describe('computeRisk: pembulatan unit TP', () => {
  it('TP selain terakhir dibulatkan ke bawah ke kelipatan lot, TP terakhir menjual sisa', () => {
    const result = computeRisk(
      base({ takeProfits: decs([1, 1, 1]), splits: decs(['0.2', '0.3', '0.5']), totalCost: new D(0) }),
    )
    // 87.400 * 20% = 174,8 lot menjadi 174 lot; 87.400 * 30% = 262,2 lot menjadi 262 lot.
    expect(result.takeProfits.map((fill) => fill.units.toString())).toEqual(['17400', '26200', '43800'])
    expect(result.takeProfits.reduce((sum, fill) => sum.plus(fill.units), new D(0)).toString()).toBe('87400')
  })

  it('tiga TP pada skenario Pyramid kasus A (model referensi)', () => {
    const result = computeRisk({
      totalUnits: new D(86_800),
      totalCost: new D('99728368.5'),
      stopLoss: new D(900),
      takeProfits: decs([1700, 1800, 1900]),
      splits: defaultTakeProfitSplits(3),
      unitStep: new D(100),
      feeSellPct: new D('0.25'),
    })
    expect(result.takeProfits.map((fill) => fill.units.toString())).toEqual(['17300', '26000', '43500'])
    expect(fx(result.totalTakeProfitNet)).toBe('158462850.00')
    expect(fx(result.stopLossLoss)).toBe('21803668.50')
    expect(fx(result.takeProfitProfit)).toBe('58734481.50')
    expect(fx(result.riskReward)).toBe('2.69')
  })

  it('pembagian pecahan tak berhingga (1/3) tidak menyisakan unit karena TP terakhir menjual sisa', () => {
    const result = computeRisk(
      base({ takeProfits: decs([1, 1, 1]), splits: [new D(1).div(3), new D(1).div(3), new D(1).div(3)] }),
    )
    const sold = result.takeProfits.reduce((sum, fill) => sum.plus(fill.units), new D(0))
    expect(sold.toString()).toBe('87400')
  })

  it('pengaman 25 desimal: 30% dari 100 lot tepat 30 lot walau pecahan 0,3 tidak eksak', () => {
    const result = computeRisk(
      base({
        totalUnits: new D(10_000),
        takeProfits: decs([1, 1, 1]),
        splits: [new D(3).div(10), new D(1).div(3), new D(1).minus(new D(3).div(10)).minus(new D(1).div(3))],
      }),
    )
    expect(result.takeProfits[0]!.units.toString()).toBe('3000')
  })
})

describe('computeRisk: tanpa unit terbeli', () => {
  it('rugi dan profit nol, RR null', () => {
    const result = computeRisk(base({ totalUnits: new D(0), totalCost: new D(0) }))
    expect(fx(result.stopLossLoss)).toBe('0.00')
    expect(fx(result.takeProfitProfit)).toBe('0.00')
    expect(result.riskReward).toBeNull()
  })
})

describe('computeRisk: argumen tidak sah', () => {
  it('menolak tanpa TP dan jumlah TP berbeda dengan pembagian', () => {
    expect(() => computeRisk(base({ takeProfits: [], splits: [] }))).toThrow(RangeError)
    expect(() => computeRisk(base({ takeProfits: decs([1800, 1900]), splits: decs([1]) }))).toThrow(RangeError)
  })
})