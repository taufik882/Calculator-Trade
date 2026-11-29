import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import { fundingEffect, fundingIntervals, positionQuantity, riskPerUnit } from '../sizing'
import { caseB, caseC, fx, futuresInput } from './helpers'

/** Nilai harapan dari PRD 13.3 dan model referensi Python eksak (CP-11). */
describe('fundingEffect', () => {
  it.each([
    ['long', '0.01', 'cost'],
    ['long', '-0.01', 'income'],
    ['short', '0.01', 'income'],
    ['short', '-0.01', 'cost'],
    ['long', '0', 'none'],
    ['short', '0', 'none'],
  ] as const)('%s dengan FR %s: %s', (direction, rate, expected) => {
    expect(fundingEffect(direction, new D(rate))).toBe(expected)
  })
})

describe('fundingIntervals', () => {
  it.each([
    [24, 8, 3],
    [23, 8, 2],
    [8, 8, 1],
    [7.99, 8, 0],
    [0, 8, 0],
    [100, 8, 12],
    [-5, 8, 0],
  ])('durasi %s jam, interval %s jam: k = %s', (duration, interval, expected) => {
    expect(fundingIntervals(new D(duration), new D(interval)).toNumber()).toBe(expected)
  })

  it('menolak interval 0 atau negatif', () => {
    expect(() => fundingIntervals(new D(24), new D(0))).toThrow(RangeError)
    expect(() => fundingIntervals(new D(24), new D(-8))).toThrow(RangeError)
  })
})

describe('riskPerUnit (mode Manajemen Risiko)', () => {
  const risk = (overrides: Parameters<typeof futuresInput>[0]) =>
    futuresInput({ sizing: { mode: 'risk', maxLoss: new D(40) }, ...overrides })

  it('kasus B: 1.259,40 (funding merugikan ikut dihitung)', () => {
    expect(fx(riskPerUnit(caseB()), 4)).toBe('1259.4000')
  })

  it('Long dengan funding pendapatan: funding dihitung nol', () => {
    expect(fx(riskPerUnit(risk({ fundingRatePct: new D('-0.01') })), 4)).toBe('1241.4000')
  })

  it('Short dengan funding menguntungkan (FR positif): funding dihitung nol, bukan nilai absolut', () => {
    const input = risk({ direction: 'short', stopLoss: new D(61200), takeProfit: new D(56400) })
    expect(fx(riskPerUnit(input), 4)).toBe('1242.6000')
  })

  it('Short dengan funding merugikan (FR negatif): funding ikut dihitung', () => {
    const input = risk({
      direction: 'short',
      stopLoss: new D(61200),
      takeProfit: new D(56400),
      fundingRatePct: new D('-0.01'),
    })
    expect(fx(riskPerUnit(input), 4)).toBe('1260.6000')
  })

  it('tanpa interval funding atau FR 0, tidak ada beban funding', () => {
    expect(fx(riskPerUnit(risk({ fundingIntervals: new D(0) })), 4)).toBe('1241.4000')
    expect(fx(riskPerUnit(risk({ fundingRatePct: new D(0) })), 4)).toBe('1241.4000')
  })
})

describe('positionQuantity', () => {
  it('Manual kasus A: margin 500 dengan leverage 10x memberi 0,083 BTC', () => {
    expect(positionQuantity(futuresInput()).toString()).toBe('0.083')
  })

  it('Manual dengan margin sama dengan saldo', () => {
    const input = futuresInput({ sizing: { mode: 'manual', margin: new D(2000) } })
    expect(positionQuantity(input).toString()).toBe('0.333')
  })

  it('Manual dengan margin terlalu kecil memberi 0', () => {
    const input = futuresInput({ sizing: { mode: 'manual', margin: new D(1) } })
    expect(positionQuantity(input).isZero()).toBe(true)
  })

  it('Manajemen Risiko kasus B: 0,031 BTC', () => {
    expect(positionQuantity(caseB()).toString()).toBe('0.031')
  })

  it('Manajemen Risiko: arah dan funding memengaruhi ukuran (model referensi)', () => {
    const base = { sizing: { mode: 'risk', maxLoss: new D(40) } } as const
    const short = { direction: 'short', stopLoss: new D(61200), takeProfit: new D(56400) } as const
    expect(positionQuantity(futuresInput({ ...base, ...short })).toString()).toBe('0.032')
    expect(positionQuantity(futuresInput({ ...base, ...short, fundingRatePct: new D('-0.01') })).toString()).toBe('0.031')
    expect(positionQuantity(futuresInput({ ...base, fundingRatePct: new D('-0.01') })).toString()).toBe('0.032')
  })

  it('Manajemen Risiko dengan batas rugi terlalu kecil memberi 0', () => {
    expect(positionQuantity(futuresInput({ sizing: { mode: 'risk', maxLoss: new D(1) } })).isZero()).toBe(true)
  })

  it('Short kasus C memberi Q yang sama dengan Long', () => {
    expect(positionQuantity(caseC()).toString()).toBe('0.083')
  })
})