import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import { SAHAM_LOT_SIZE, cryptoUnitStep, executeEntries } from '../execution'
import type { ExecutionInput } from '../execution'
import { equalRiskWeights, fixWeights } from '../weights'

/*
 * Nilai harapan berasal dari PRD bagian 13 dan model referensi Python eksak (Fraction),
 * bukan dari kode yang diuji (CP-11).
 */
const decs = (values: (string | number)[]) => values.map((value) => new D(value))
const fx = (value: Dec | null, dp = 2) => value?.toFixed(dp, D.ROUND_HALF_UP) ?? null
const lots = (fills: { multiples: Dec }[]) => fills.map((fill) => fill.multiples.toNumber())

const entries = decs([1480, 1390, 1120, 1020])
const stopLoss = new D(900)
const gridPov2 = decs([1480, 1305, 1155, 1020])

const saham = (overrides: Partial<ExecutionInput> = {}): ExecutionInput => ({
  capital: new D(100_000_000),
  prices: entries,
  weights: equalRiskWeights(entries, stopLoss),
  unitStep: SAHAM_LOT_SIZE,
  feeBuyPct: new D('0.15'),
  warning: { kind: 'saham' },
  ...overrides,
})

describe('satuan unit', () => {
  it('lot saham 100 lembar', () => {
    expect(SAHAM_LOT_SIZE.toString()).toBe('100')
  })

  it.each([
    [0, '1'],
    [2, '0.01'],
    [4, '0.0001'],
    [6, '0.000001'],
    [8, '0.00000001'],
  ])('cryptoUnitStep(%i) = %s', (decimals, expected) => {
    expect(cryptoUnitStep(decimals).toString()).toBe(expected)
  })

  it('menolak presisi tidak sah', () => {
    expect(() => cryptoUnitStep(-1)).toThrow(RangeError)
    expect(() => cryptoUnitStep(1.5)).toThrow(RangeError)
  })
})

describe('executeEntries: kasus PRD 13.1 (saham)', () => {
  it('PoV 1 Equal Risk', () => {
    const result = executeEntries(saham())
    expect(lots(result.fills)).toEqual([90, 107, 239, 438])
    expect(result.totalUnits.toString()).toBe('87400')
    expect(fx(result.totalPurchaseValue)).toBe('99637000.00')
    expect(fx(result.totalBuyFee)).toBe('149455.50')
    expect(fx(result.totalCost)).toBe('99786455.50')
    expect(fx(result.remainingCash)).toBe('213544.50')
    expect(fx(result.averagePrice)).toBe('1140.01')
  })

  it('PoV 1 Fix', () => {
    const result = executeEntries(saham({ weights: fixWeights(4) }))
    expect(lots(result.fills)).toEqual([168, 179, 222, 244])
    expect(result.totalUnits.div(100).toString()).toBe('813')
    expect(fx(result.totalCost)).toBe('99646245.50')
    expect(fx(result.remainingCash)).toBe('353754.50')
    expect(fx(result.averagePrice)).toBe('1223.83')
  })

  it('PoV 2 Equal Risk pada harga grid [1480, 1305, 1155, 1020]', () => {
    const result = executeEntries(
      saham({ prices: gridPov2, weights: equalRiskWeights(gridPov2, stopLoss) }),
    )
    expect(lots(result.fills)).toEqual([91, 131, 208, 442])
    expect(fx(result.totalCost)).toBe('99821007.25')
    expect(fx(result.remainingCash)).toBe('178992.75')
    expect(fx(result.averagePrice)).toBe('1143.02')
  })

  it('rincian satu level: dana kotor, dana bersih, nilai beli, dan fee', () => {
    const [first] = executeEntries(saham()).fills
    expect(fx(first!.grossFunds, 0)).toBe('13444727')
    expect(fx(first!.netFunds, 0)).toBe('13424590')
    expect(first!.units.toString()).toBe('9000')
    expect(fx(first!.purchaseValue, 0)).toBe('13320000')
    expect(fx(first!.buyFee)).toBe('19980.00')
  })
})

describe('executeEntries: irisan level untuk Partial Fill Matrix (PRD 13.1)', () => {
  const slice = (prices: Dec[], weights: Dec[], k: number) =>
    executeEntries(saham({ prices: prices.slice(0, k), weights: weights.slice(0, k) }))

  const pov1Weights = equalRiskWeights(entries, stopLoss)
  const pov2Weights = equalRiskWeights(gridPov2, stopLoss)

  // [k, lot kumulatif, modal aktif bersih, harga rata-rata]
  const pov1: [number, number, string, string][] = [
    [1, 90, '13339980.00', '1480.00'],
    [2, 197, '28235289.50', '1431.12'],
    [3, 436, '55043441.50', '1260.57'],
    [4, 874, '99786455.50', '1140.01'],
  ]
  const pov2: [number, number, string, string][] = [
    [1, 91, '13488202.00', '1480.00'],
    [2, 222, '30609345.25', '1376.73'],
    [3, 430, '54669381.25', '1269.48'],
    [4, 872, '99821007.25', '1143.02'],
  ]

  it.each(pov1)('PoV 1 k=%i: %i lot, modal %s, rata-rata %s', (k, totalLots, cost, average) => {
    const result = slice(entries, pov1Weights, k)
    expect(result.totalUnits.div(100).toNumber()).toBe(totalLots)
    expect(fx(result.totalCost)).toBe(cost)
    expect(fx(result.averagePrice)).toBe(average)
  })

  it.each(pov2)('PoV 2 k=%i: %i lot, modal %s, rata-rata %s', (k, totalLots, cost, average) => {
    const result = slice(gridPov2, pov2Weights, k)
    expect(result.totalUnits.div(100).toNumber()).toBe(totalLots)
    expect(fx(result.totalCost)).toBe(cost)
    expect(fx(result.averagePrice)).toBe(average)
  })

  it('bobot irisan tidak dinormalisasi ulang sehingga sisa kas tampak besar', () => {
    const result = slice(entries, pov1Weights, 1)
    expect(fx(result.remainingCash)).toBe('86660020.00')
  })
})

describe('executeEntries: kasus PRD 13.2 (crypto, presisi 4 desimal)', () => {
  it('Equal Risk pada kuotasi Rupiah', () => {
    const result = executeEntries({
      capital: new D(100_000_000),
      prices: entries,
      weights: equalRiskWeights(entries, stopLoss),
      unitStep: cryptoUnitStep(4),
      feeBuyPct: new D('0.10'),
      warning: { kind: 'crypto', minOrderValue: null },
    })
    expect(result.fills.map((fill) => fx(fill.units, 4))).toEqual([
      '9075.1995',
      '10742.0729',
      '23925.5261',
      '43863.4645',
    ])
    expect(fx(result.totalUnits, 4)).toBe('87606.2630')
    expect(fx(result.totalCost)).toBe('99999999.71')
    expect(fx(result.remainingCash)).toBe('0.29')
    expect(fx(result.averagePrice)).toBe('1140.33')
    expect(result.fills.every((fill) => fill.warning === null)).toBe(true)
  })
})

describe('peringatan minimal lot dan minimal order', () => {
  it('saham: level dengan kelipatan 0 diberi min-lot (modal kecil Rp1.000.000)', () => {
    const result = executeEntries(saham({ capital: new D(1_000_000) }))
    expect(lots(result.fills)).toEqual([0, 1, 2, 4])
    expect(result.fills.map((fill) => fill.warning)).toEqual(['min-lot', null, null, null])
    expect(fx(result.totalCost)).toBe('772156.50')
    expect(fx(result.remainingCash)).toBe('227843.50')
    expect(fx(result.averagePrice)).toBe('1101.43')
  })

  it('saham: modal terlalu kecil menghasilkan nol unit, rata-rata null, dan semua level min-lot', () => {
    const result = executeEntries(saham({ capital: new D(100_000), weights: fixWeights(4) }))
    expect(lots(result.fills)).toEqual([0, 0, 0, 0])
    expect(result.fills.every((fill) => fill.warning === 'min-lot')).toBe(true)
    expect(result.totalUnits.isZero()).toBe(true)
    expect(result.averagePrice).toBeNull()
    expect(fx(result.totalCost)).toBe('0.00')
    expect(fx(result.remainingCash)).toBe('100000.00')
  })

  it('crypto: nilai beli di bawah minimal order diberi min-order', () => {
    const result = executeEntries({
      capital: new D(1_000_000),
      prices: entries,
      weights: equalRiskWeights(entries, stopLoss),
      unitStep: cryptoUnitStep(4),
      feeBuyPct: new D('0.10'),
      warning: { kind: 'crypto', minOrderValue: new D(300_000) },
    })
    expect(result.fills.map((fill) => fx(fill.units, 4))).toEqual([
      '90.7519',
      '107.4207',
      '239.2552',
      '438.6346',
    ])
    expect(result.fills.map((fill) => fx(fill.purchaseValue))).toEqual([
      '134312.81',
      '149314.77',
      '267965.82',
      '447407.29',
    ])
    expect(result.fills.map((fill) => fill.warning)).toEqual(['min-order', 'min-order', 'min-order', null])
    expect(fx(result.totalCost)).toBe('999999.70')
    expect(fx(result.remainingCash)).toBe('0.30')
  })

  it('crypto tanpa minimal order tidak pernah memberi peringatan', () => {
    const result = executeEntries({
      capital: new D(1_000_000),
      prices: entries,
      weights: fixWeights(4),
      unitStep: cryptoUnitStep(4),
      feeBuyPct: new D('0.10'),
      warning: { kind: 'crypto', minOrderValue: null },
    })
    expect(result.fills.every((fill) => fill.warning === null)).toBe(true)
  })
})

describe('executeEntries: ketelitian floor pada hasil bagi yang tepat bilangan bulat', () => {
  it('300.000 dibagi tiga level Rp1.000 tanpa fee memberi tepat 1 lot per level', () => {
    const prices = decs([1000, 1000, 1000])
    const result = executeEntries({
      capital: new D(300_000),
      prices,
      weights: fixWeights(3),
      unitStep: SAHAM_LOT_SIZE,
      feeBuyPct: new D(0),
      warning: { kind: 'saham' },
    })
    expect(lots(result.fills)).toEqual([1, 1, 1])
  })

  it('tanpa pengaman, floor biasa gagal pada sekitar 4% kombinasi ini; mesin harus benar pada semuanya', () => {
    for (const n of [3, 6, 7, 9, 11, 12, 13]) {
      for (const price of [1000, 1480, 1390, 1120, 1020, 777, 333]) {
        for (let k = 1; k <= 400; k += 13) {
          const prices = Array.from({ length: n }, () => new D(price))
          const result = executeEntries({
            capital: new D(n * k * price * 100),
            prices,
            weights: fixWeights(n),
            unitStep: SAHAM_LOT_SIZE,
            feeBuyPct: new D(0),
            warning: { kind: 'saham' },
          })
          expect(lots(result.fills), `n=${n} harga=${price} k=${k}`).toEqual(Array(n).fill(k))
        }
      }
    }
  })
})

describe('executeEntries: argumen tidak sah', () => {
  it('menolak jumlah harga dan bobot yang berbeda', () => {
    expect(() => executeEntries(saham({ weights: fixWeights(3) }))).toThrow(RangeError)
  })
})