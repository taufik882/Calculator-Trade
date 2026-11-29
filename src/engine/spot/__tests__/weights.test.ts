import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import { customWeights, equalRiskWeights, fixWeights, pyramidWeights } from '../weights'

const decs = (values: (string | number)[]) => values.map((value) => new D(value))
const total = (weights: ReturnType<typeof fixWeights>) =>
  weights.reduce((acc, weight) => acc.plus(weight), new D(0))
const places = (weights: ReturnType<typeof fixWeights>, dp: number) =>
  weights.map((weight) => weight.toDecimalPlaces(dp).toString())

/** Level dan SL pada kasus uji PRD 13.1. */
const entries = decs([1480, 1390, 1120, 1020])
const stopLoss = new D(900)

describe('fixWeights', () => {
  it.each([1, 2, 3, 4, 7])('n = %i: bobot sama dan berjumlah 1', (n) => {
    const weights = fixWeights(n)
    expect(weights).toHaveLength(n)
    expect(new Set(weights.map((weight) => weight.toString())).size).toBe(1)
    expect(total(weights).minus(1).abs().lt('1e-30')).toBe(true)
  })

  it('menolak jumlah level tidak sah', () => {
    expect(() => fixWeights(0)).toThrow(RangeError)
    expect(() => fixWeights(1.5)).toThrow(RangeError)
  })
})

describe('pyramidWeights', () => {
  it('n = 4: 10%, 20%, 30%, 40% (level lebih rendah lebih besar)', () => {
    expect(places(pyramidWeights(4), 6)).toEqual(['0.1', '0.2', '0.3', '0.4'])
  })

  it('n = 1 memberi bobot 1', () => {
    expect(pyramidWeights(1).map(String)).toEqual(['1'])
  })

  it('berjumlah 1', () => {
    expect(total(pyramidWeights(6)).minus(1).abs().lt('1e-30')).toBe(true)
  })
})

describe('equalRiskWeights', () => {
  it('kasus PRD 13.1: 13,44%, 14,95%, 26,82%, 44,79%', () => {
    const weights = equalRiskWeights(entries, stopLoss)
    expect(places(weights.map((weight) => weight.times(100)), 2)).toEqual(['13.44', '14.95', '26.82', '44.79'])
  })

  it('nilai presisi tinggi cocok dengan model referensi eksak', () => {
    expect(places(equalRiskWeights(entries, stopLoss), 12)).toEqual([
      '0.134447266543',
      '0.149464128912',
      '0.268233858558',
      '0.447854745986',
    ])
  })

  it('dengan Conviction [5, 3, 8, 2] cocok dengan model referensi', () => {
    const weights = equalRiskWeights(entries, stopLoss, decs([5, 3, 8, 2]))
    expect(places(weights, 12)).toEqual([
      '0.161509506085',
      '0.107729423998',
      '0.515560565862',
      '0.215200504054',
    ])
  })

  it('Conviction seragam sama dengan tanpa Conviction', () => {
    const plain = equalRiskWeights(entries, stopLoss)
    const uniform = equalRiskWeights(entries, stopLoss, decs([7, 7, 7, 7]))
    plain.forEach((weight, index) => expect(weight.minus(uniform[index]!).abs().lt('1e-30')).toBe(true))
  })

  it('berjumlah 1 dan risiko per level (jumlah dana kali jarak ke SL) seimbang', () => {
    const weights = equalRiskWeights(entries, stopLoss)
    expect(total(weights).minus(1).abs().lt('1e-30')).toBe(true)
    const risks = weights.map((weight, index) => {
      const price = entries[index]!
      return weight.times(price.minus(stopLoss)).div(price)
    })
    risks.forEach((risk) => expect(risk.div(risks[0]!).minus(1).abs().lt('1e-30')).toBe(true))
  })

  it('menolak harga entry sama dengan atau di bawah SL, Conviction tidak sah, dan panjang tidak cocok', () => {
    expect(() => equalRiskWeights(decs([900, 1000]), stopLoss)).toThrow(RangeError)
    expect(() => equalRiskWeights(decs([800]), stopLoss)).toThrow(RangeError)
    expect(() => equalRiskWeights(entries, stopLoss, decs([1, 2]))).toThrow(RangeError)
    expect(() => equalRiskWeights(entries, stopLoss, decs([1, 2, 0, 4]))).toThrow(RangeError)
    expect(() => equalRiskWeights([], stopLoss)).toThrow(RangeError)
  })
})

describe('customWeights', () => {
  it('total 100 diubah menjadi pecahan', () => {
    const weights = customWeights(decs([40, 30, 20, 10]))
    expect(weights?.map(String)).toEqual(['0.4', '0.3', '0.2', '0.1'])
  })

  it('menerima desimal yang berjumlah tepat 100 dan nilai nol', () => {
    expect(customWeights(decs(['33.33', '33.33', '33.34']))).not.toBeNull()
    expect(customWeights(decs([100, 0]))?.map(String)).toEqual(['1', '0'])
  })

  it.each([
    ['total kurang dari 100', [40, 30, 20, 9]],
    ['total lebih dari 100', [60, 50]],
    ['pembulatan 33,3 tiga kali', ['33.3', '33.3', '33.3']],
    ['ada nilai negatif', [120, -20]],
    ['kosong', []],
  ])('mengembalikan null: %s', (_label, values) => {
    expect(customWeights(decs(values as (string | number)[]))).toBeNull()
  })
})