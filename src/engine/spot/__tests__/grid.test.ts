import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import { generateGrid } from '../grid'

/** Nilai harapan dari PRD 13.1 dan model referensi Python eksak (CP-11), bukan dari kode yang diuji. */
const list = (values: Dec[], dp: number) => values.map((value) => value.toFixed(dp, D.ROUND_HALF_UP))
const grid = (high: number | string, low: number | string, count: number, method: 'geometric' | 'arithmetic', rounding: Parameters<typeof generateGrid>[4]) =>
  generateGrid(new D(high), new D(low), count, method, rounding)

describe('generateGrid: kasus PRD 13.1 (geometrik, fraksi BEI)', () => {
  const result = grid(1480, 1020, 4, 'geometric', { kind: 'bei' })

  it('titik tengah mentah 1.307,30 dan 1.154,75, dibulatkan ke fraksi Rp5', () => {
    expect(list(result.raw, 2)).toEqual(['1480.00', '1307.30', '1154.75', '1020.00'])
    expect(list(result.prices, 0)).toEqual(['1480', '1305', '1155', '1020'])
    expect(result.collapsed).toBe(false)
  })
})

describe('generateGrid: variasi (model referensi)', () => {
  it('aritmetika dengan fraksi BEI', () => {
    const result = grid(1480, 1020, 4, 'arithmetic', { kind: 'bei' })
    expect(list(result.raw, 4)).toEqual(['1480.0000', '1326.6667', '1173.3333', '1020.0000'])
    expect(list(result.prices, 0)).toEqual(['1480', '1325', '1175', '1020'])
  })

  it('aritmetika: 1500 ke 1000 dengan empat level', () => {
    const result = grid(1500, 1000, 4, 'arithmetic', { kind: 'bei' })
    expect(list(result.raw, 6)).toEqual(['1500.000000', '1333.333333', '1166.666667', '1000.000000'])
    expect(list(result.prices, 0)).toEqual(['1500', '1335', '1165', '1000'])
  })

  it('geometrik tanpa pembulatan', () => {
    const result = grid(1500, 1000, 3, 'geometric', { kind: 'none' })
    expect(list(result.prices, 4)).toEqual(['1500.0000', '1224.7449', '1000.0000'])
  })

  it('geometrik dengan deret tepat (rasio 0,5) tidak meleset', () => {
    expect(list(grid(1600, 100, 5, 'geometric', { kind: 'none' }).prices, 4)).toEqual([
      '1600.0000',
      '800.0000',
      '400.0000',
      '200.0000',
      '100.0000',
    ])
    expect(list(grid(100, 25, 3, 'geometric', { kind: 'bei' }).prices, 4)).toEqual(['100.0000', '50.0000', '25.0000'])
  })

  it('pembulatan setengah ke atas pada titik tengah tepat 1,5 (pengaman 25 desimal)', () => {
    const result = grid(3, '0.75', 3, 'geometric', { kind: 'decimals', decimals: 0 })
    expect(result.raw[1]!.equals(new D('1.5'))).toBe(true)
    expect(list(result.prices, 4)).toEqual(['3.0000', '2.0000', '0.7500'])
  })

  it('titik tengah tepat setengah pada deret geometrik: tanpa pengaman 25 desimal, 2,5 terbaca 2,4999...', () => {
    // 62,5 ke 0,5 dengan rasio 1/5: titik tengah tepat 12,5 dan 2,5.
    const five = grid('62.5', '0.5', 4, 'geometric', { kind: 'decimals', decimals: 0 })
    expect(list(five.raw, 4)).toEqual(['62.5000', '12.5000', '2.5000', '0.5000'])
    expect(five.prices.map((price) => price.toString())).toEqual(['62.5', '13', '3', '0.5'])
  })

  it('sapuan 168 titik tengah yang tepat setengah dibulatkan ke atas, sama dengan hitungan eksak', () => {
    let checked = 0
    for (let base = 2; base <= 9; base++) {
      for (let count = 3; count <= 8; count++) {
        const high = new D('0.5').times(new D(base).pow(count - 1))
        const result = generateGrid(high, new D('0.5'), count, 'geometric', { kind: 'decimals', decimals: 0 })
        for (let index = 1; index < count - 1; index++) {
          // Nilai eksak 0,5 x base^(n-1-i) adalah kelipatan 0,5 sehingga setengah dibulatkan ke atas tepat floor(x + 0,5).
          const exact = new D('0.5').times(new D(base).pow(count - 1 - index))
          expect(result.prices[index]!.toString(), `base=${base} n=${count} i=${index}`).toBe(exact.plus('0.5').floor().toString())
          checked++
        }
      }
    }
    expect(checked).toBe(168)
  })

  it('crypto: pembulatan ke presisi harga tertentu', () => {
    expect(list(grid(1480, 1020, 4, 'geometric', { kind: 'decimals', decimals: 0 }).prices, 4)).toEqual([
      '1480.0000',
      '1307.0000',
      '1155.0000',
      '1020.0000',
    ])
    expect(list(grid(1480, 1020, 4, 'geometric', { kind: 'decimals', decimals: 2 }).prices, 2)).toEqual([
      '1480.00',
      '1307.30',
      '1154.75',
      '1020.00',
    ])
  })

  it('dua level: hanya titik ujung', () => {
    const result = grid(1480, 1020, 2, 'geometric', { kind: 'bei' })
    expect(list(result.prices, 0)).toEqual(['1480', '1020'])
    expect(result.collapsed).toBe(false)
  })

  it('titik ujung dikunci walaupun bukan kelipatan fraksi', () => {
    expect(list(grid(1483, 1021, 3, 'arithmetic', { kind: 'bei' }).prices, 0)).toEqual(['1483', '1250', '1021'])
  })
})

describe('generateGrid: grid runtuh', () => {
  it('pembulatan membuat level berdekatan sama: collapsed', () => {
    const result = grid(101, 100, 4, 'arithmetic', { kind: 'bei' })
    expect(list(result.prices, 0)).toEqual(['101', '101', '100', '100'])
    expect(result.collapsed).toBe(true)
  })

  it('tanpa pembulatan, grid yang sah tidak runtuh', () => {
    expect(grid(101, 100, 4, 'arithmetic', { kind: 'none' }).collapsed).toBe(false)
  })
})

describe('generateGrid: argumen tidak sah (kesalahan pemrograman)', () => {
  it.each([
    ['satu level', () => grid(1480, 1020, 1, 'geometric', { kind: 'none' })],
    ['jumlah level pecahan', () => grid(1480, 1020, 2.5, 'geometric', { kind: 'none' })],
    ['P_high sama dengan P_low', () => grid(1000, 1000, 3, 'geometric', { kind: 'none' })],
    ['P_high di bawah P_low', () => grid(1000, 1480, 3, 'geometric', { kind: 'none' })],
    ['P_low nol', () => grid(1000, 0, 3, 'geometric', { kind: 'none' })],
    ['presisi harga negatif', () => grid(1480, 1020, 3, 'geometric', { kind: 'decimals', decimals: -1 })],
  ])('%s melempar RangeError', (_label, call) => {
    expect(call).toThrow(RangeError)
  })
})