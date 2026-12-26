import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import { computeAverage } from '../average'
import type { AverageInput } from '../average'

/** Nilai harapan dari PRD 13.4 dan model referensi Python eksak (Fraction), bukan dari kode yang diuji (CP-11). */
const fx = (value: Dec | null, dp = 2) => value?.toFixed(dp, D.ROUND_HALF_UP) ?? null

const saham = (overrides: Partial<AverageInput> = {}): AverageInput => ({
  oldUnits: new D(5000),
  oldAveragePrice: new D(1500),
  addPrice: new D(1400),
  add: { mode: 'funds', funds: new D(20_000_000) },
  unitStep: new D(100),
  feeBuyPct: new D('0.15'),
  feeSellPct: new D('0.25'),
  ...overrides,
})

describe('computeAverage: kasus PRD 13.4 (saham, dana Rp20 juta)', () => {
  const result = computeAverage(saham())

  it('unit tambahan 142 lot dari dana setelah fee', () => {
    expect(result.addMultiples?.toString()).toBe('142')
    expect(result.addUnits.toString()).toBe('14200')
    expect(fx(result.addPurchaseValue)).toBe('19880000.00')
    expect(fx(result.addBuyFee)).toBe('29820.00')
    expect(fx(result.remainingFunds)).toBe('90180.00')
    expect(result.totalUnits.toString()).toBe('19200')
  })

  it('harga rata-rata baru dan perubahannya', () => {
    expect(fx(result.newAveragePrice)).toBe('1426.04')
    expect(fx(result.newAveragePrice, 8)).toBe('1426.04166667')
    expect(fx(result.averageChange, 4)).toBe('-73.9583')
    expect(fx(result.averageChangePct, 4)).toBe('-4.9306')
  })

  it('harga impas baru', () => {
    expect(fx(result.breakEvenPrice)).toBe('1431.76')
  })
})

describe('computeAverage: variasi (model referensi)', () => {
  it('mode jumlah unit: 100 lot tambahan tanpa sisa dana', () => {
    const result = computeAverage(saham({ add: { mode: 'units', units: new D(10000) } }))
    expect(result.addMultiples).toBeNull()
    expect(result.remainingFunds).toBeNull()
    expect(fx(result.addPurchaseValue)).toBe('14000000.00')
    expect(fx(result.addBuyFee)).toBe('21000.00')
    expect(result.totalUnits.toString()).toBe('15000')
    expect(fx(result.newAveragePrice)).toBe('1433.33')
    expect(fx(result.averageChange, 4)).toBe('-66.6667')
    expect(fx(result.averageChangePct, 4)).toBe('-4.4444')
    expect(fx(result.breakEvenPrice)).toBe('1439.08')
  })

  it('entry di atas harga lama: harga rata-rata naik', () => {
    const result = computeAverage(
      saham({ oldUnits: new D(10000), oldAveragePrice: new D(1000), addPrice: new D(1200), add: { mode: 'units', units: new D(5000) } }),
    )
    expect(fx(result.newAveragePrice)).toBe('1066.67')
    expect(fx(result.averageChange, 4)).toBe('66.6667')
    expect(fx(result.averageChangePct, 4)).toBe('6.6667')
    expect(fx(result.breakEvenPrice)).toBe('1070.94')
  })

  it('dana tidak cukup untuk satu lot: tidak ada unit tambahan dan harga rata-rata tidak berubah', () => {
    const result = computeAverage(saham({ add: { mode: 'funds', funds: new D(100_000) } }))
    expect(result.addMultiples?.toString()).toBe('0')
    expect(result.addUnits.isZero()).toBe(true)
    expect(fx(result.remainingFunds)).toBe('100000.00')
    expect(fx(result.newAveragePrice)).toBe('1500.00')
    expect(result.averageChange.isZero()).toBe(true)
    expect(fx(result.breakEvenPrice)).toBe('1506.02')
  })

  it('harga tambahan sama dengan harga lama: harga rata-rata tetap', () => {
    const result = computeAverage(saham({ addPrice: new D(1500), add: { mode: 'units', units: new D(100) } }))
    expect(fx(result.newAveragePrice)).toBe('1500.00')
    expect(result.averageChange.isZero()).toBe(true)
  })

  it('harga rata-rata lama berdesimal (dari catatan broker)', () => {
    const result = computeAverage(
      saham({ oldAveragePrice: new D('1426.04'), addPrice: new D(1300), add: { mode: 'funds', funds: new D(10_000_000) } }),
    )
    expect(result.addMultiples?.toString()).toBe('76')
    expect(fx(result.addPurchaseValue)).toBe('9880000.00')
    expect(fx(result.addBuyFee)).toBe('14820.00')
    expect(fx(result.remainingFunds)).toBe('105180.00')
    expect(fx(result.newAveragePrice)).toBe('1350.02')
    expect(fx(result.averageChange, 4)).toBe('-76.0241')
    expect(fx(result.breakEvenPrice)).toBe('1355.43')
  })

  const crypto = (overrides: Partial<AverageInput> = {}): AverageInput => ({
    oldUnits: new D('0.5'),
    oldAveragePrice: new D(60000),
    addPrice: new D(50000),
    add: { mode: 'funds', funds: new D(10_000_000) },
    unitStep: new D('0.0001'),
    feeBuyPct: new D('0.1'),
    feeSellPct: new D('0.1'),
    ...overrides,
  })

  it('crypto, mode dana, presisi 4 desimal', () => {
    const result = computeAverage(crypto())
    expect(result.addMultiples?.toString()).toBe('1998001')
    expect(fx(result.addUnits, 4)).toBe('199.8001')
    expect(fx(result.addPurchaseValue)).toBe('9990005.00')
    expect(fx(result.addBuyFee)).toBe('9990.01')
    expect(fx(result.remainingFunds)).toBe('5.00')
    expect(fx(result.totalUnits, 4)).toBe('200.3001')
    expect(fx(result.newAveragePrice)).toBe('50024.96')
    expect(fx(result.averageChangePct, 4)).toBe('-16.6251')
    expect(fx(result.breakEvenPrice)).toBe('50125.11')
  })

  it('crypto, mode jumlah koin', () => {
    const result = computeAverage(crypto({ add: { mode: 'units', units: new D('0.25') } }))
    expect(fx(result.addPurchaseValue)).toBe('12500.00')
    expect(fx(result.addBuyFee)).toBe('12.50')
    expect(fx(result.totalUnits, 4)).toBe('0.7500')
    expect(fx(result.newAveragePrice)).toBe('56666.67')
    expect(fx(result.averageChange, 4)).toBe('-3333.3333')
    expect(fx(result.averageChangePct, 4)).toBe('-5.5556')
    expect(fx(result.breakEvenPrice)).toBe('56780.11')
  })
})

describe('computeAverage: ketelitian floor pada dana yang tepat kelipatan', () => {
  it('dana 14.000.000 tanpa fee pada harga 1.400 memberi tepat 100 lot', () => {
    const result = computeAverage(
      saham({ feeBuyPct: new D(0), add: { mode: 'funds', funds: new D(14_000_000) } }),
    )
    expect(result.addMultiples?.toString()).toBe('100')
  })

  it('sapuan kombinasi dana yang tepat kelipatan tidak pernah kurang satu lot', () => {
    for (const price of [333, 777, 1000, 1480, 1390]) {
      for (let lots = 1; lots <= 400; lots += 7) {
        const result = computeAverage(
          saham({ addPrice: new D(price), feeBuyPct: new D(0), add: { mode: 'funds', funds: new D(lots * price * 100) } }),
        )
        expect(result.addMultiples?.toNumber(), `harga=${price} lot=${lots}`).toBe(lots)
      }
    }
  })
})

describe('computeAverage: argumen tidak sah (kesalahan pemrograman)', () => {
  it.each([
    ['unit lama nol', { oldUnits: new D(0) }],
    ['harga lama nol', { oldAveragePrice: new D(0) }],
    ['harga tambahan negatif', { addPrice: new D(-1) }],
    ['satuan unit nol', { unitStep: new D(0) }],
    ['dana nol', { add: { mode: 'funds', funds: new D(0) } as const }],
    ['jumlah unit nol', { add: { mode: 'units', units: new D(0) } as const }],
    ['fee beli negatif', { feeBuyPct: new D(-1) }],
    ['fee beli di atas 100', { feeBuyPct: new D(101) }],
    ['fee jual 100', { feeSellPct: new D(100) }],
  ])('%s melempar RangeError', (_label, overrides) => {
    expect(() => computeAverage(saham(overrides))).toThrow(RangeError)
  })
})