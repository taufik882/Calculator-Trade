import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import { sortLevelsDescending } from '../levels'

describe('sortLevelsDescending (PRD 5.2 butir 4)', () => {
  const level = (price: number, conviction: number, percent: number) => ({ price: new D(price), conviction, percent })

  it('mengurutkan menurun dan membawa pasangan Conviction dan Custom', () => {
    const sorted = sortLevelsDescending([level(1120, 5, 20), level(1480, 3, 40), level(1020, 1, 10), level(1390, 2, 30)])
    expect(sorted.map((item) => item.price.toNumber())).toEqual([1480, 1390, 1120, 1020])
    expect(sorted.map((item) => item.conviction)).toEqual([3, 2, 5, 1])
    expect(sorted.map((item) => item.percent)).toEqual([40, 30, 20, 10])
  })

  it('stabil untuk harga yang sama dan tidak mengubah array asal', () => {
    const input = [level(1000, 1, 10), level(1000, 2, 20), level(1100, 3, 30)]
    const sorted = sortLevelsDescending(input)
    expect(sorted.map((item) => item.conviction)).toEqual([3, 1, 2])
    expect(input.map((item) => item.conviction)).toEqual([1, 2, 3])
  })

  it('daftar kosong dan satu level', () => {
    expect(sortLevelsDescending([])).toEqual([])
    expect(sortLevelsDescending([level(1000, 1, 100)])).toHaveLength(1)
  })
})