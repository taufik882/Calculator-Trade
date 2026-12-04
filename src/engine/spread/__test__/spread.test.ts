import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import { computeSpread } from '../spread'

/** Nilai harapan dari PRD 13.5 dan model referensi Python eksak (Fraction), bukan dari kode yang diuji (CP-11). */
const fx = (value: Dec, dp: number) => value.toFixed(dp, D.ROUND_HALF_UP)

const spread = (bid: string, ask: string, feeBuyPct: string, feeSellPct: string) =>
  computeSpread({ bid: new D(bid), ask: new D(ask), feeBuyPct: new D(feeBuyPct), feeSellPct: new D(feeSellPct) })

describe('computeSpread: kasus PRD 13.5', () => {
  const result = spread('0.95', '1', '0.1', '0.1')

  it('spread absolut dan persen terhadap harga tengah', () => {
    expect(fx(result.spreadAbsolute, 4)).toBe('0.0500')
    expect(fx(result.spreadPct, 2)).toBe('5.13')
    expect(fx(result.spreadPct, 4)).toBe('5.1282')
  })

  it('harga jual impas dan kenaikan yang dibutuhkan dari Bid', () => {
    expect(fx(result.breakEvenSellPrice, 4)).toBe('1.0020')
    expect(fx(result.breakEvenSellPrice, 8)).toBe('1.00200200')
    expect(fx(result.breakEvenRisePct, 2)).toBe('5.47')
    expect(fx(result.breakEvenRisePct, 4)).toBe('5.4739')
  })

  it('pembanding tanpa fee', () => {
    expect(fx(result.riseWithoutFeesPct, 2)).toBe('5.26')
  })
})

describe('computeSpread: variasi (model referensi)', () => {
  it.each([
    ['100', '101', '0.1', '0.1', '1.0000', '0.9950', '101.20220220', '1.2022'],
    ['60000.25', '60001', '0.1', '0.1', '0.7500', '0.0012', '60121.12212212', '0.2015'],
    ['0.0000125', '0.000013', '0.2', '0.3', '0.0000', '3.9216', '0.00001307', '4.5216'],
    ['100', '110', '1', '2', '10.0000', '9.5238', '113.36734694', '13.3673'],
    ['0.95', '1', '0.2', '0.3', '0.0500', '5.1282', '1.00501505', '5.7911'],
    ['0.95', '1', '0.05', '0.06', '0.0500', '5.1282', '1.00110066', '5.3790'],
  ])('bid %s, ask %s, fee %s%% dan %s%%', (bid, ask, feeBuy, feeSell, absolute, pct, breakEven, rise) => {
    const result = spread(bid, ask, feeBuy, feeSell)
    expect(fx(result.spreadAbsolute, 4)).toBe(absolute)
    expect(fx(result.spreadPct, 4)).toBe(pct)
    expect(fx(result.breakEvenSellPrice, 8)).toBe(breakEven)
    expect(fx(result.breakEvenRisePct, 4)).toBe(rise)
  })

  it('fee nol: harga impas sama dengan Ask dan kenaikan sama dengan pembanding tanpa fee', () => {
    const result = spread('0.95', '1', '0', '0')
    expect(fx(result.breakEvenSellPrice, 8)).toBe('1.00000000')
    expect(fx(result.breakEvenRisePct, 4)).toBe('5.2632')
    expect(result.breakEvenRisePct.equals(result.riseWithoutFeesPct)).toBe(true)
  })

  it('spread nol (Ask sama dengan Bid): kenaikan hanya berasal dari fee', () => {
    const result = spread('100', '100', '0.1', '0.1')
    expect(result.spreadAbsolute.isZero()).toBe(true)
    expect(result.spreadPct.isZero()).toBe(true)
    expect(fx(result.breakEvenSellPrice, 8)).toBe('100.20020020')
    expect(fx(result.breakEvenRisePct, 4)).toBe('0.2002')
  })
})

describe('computeSpread: argumen tidak sah (kesalahan pemrograman)', () => {
  it.each([
    ['Bid nol', ['0', '1', '0.1', '0.1']],
    ['Bid negatif', ['-1', '1', '0.1', '0.1']],
    ['Ask di bawah Bid', ['1', '0.9', '0.1', '0.1']],
    ['fee beli negatif', ['1', '1', '-0.1', '0.1']],
    ['fee beli di atas 100', ['1', '1', '101', '0.1']],
    ['fee jual negatif', ['1', '1', '0.1', '-0.1']],
    ['fee jual 100 (penyebut nol)', ['1', '1', '0.1', '100']],
  ] as const)('%s melempar RangeError', (_label, [bid, ask, feeBuy, feeSell]) => {
    expect(() => spread(bid, ask, feeBuy, feeSell)).toThrow(RangeError)
  })
})