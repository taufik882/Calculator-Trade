import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { CryptoProfile, SahamProfile } from '@/types/profile'
import { analyzeAverageForm, createAverageForm, evaluateAverageForm } from '../averageForm'
import type { AverageForm } from '../averageForm'
import type { SpotContext } from '../spotCepat'

/** Nilai harapan dari PRD 13.4 dan model referensi Python eksak (CP-11). */
const fx = (value: Dec | null, dp = 2) => value?.toFixed(dp, D.ROUND_HALF_UP) ?? null

const sahamProfile: SahamProfile = { id: 'p_s', name: 'Broker A', type: 'saham', spot: { feeBuyPct: 0.15, feeSellPct: 0.25 } }
const cryptoProfile: CryptoProfile = {
  id: 'p_c',
  name: 'Exchange X',
  type: 'crypto',
  spot: {
    IDR: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 4, minOrderValue: 10000 },
    USDT: { feeBuyPct: 0.05, feeSellPct: 0.06, quantityDecimals: 2, minOrderValue: 5 },
  },
}

const sahamContext: SpotContext = { mode: 'saham', profile: sahamProfile }
const cryptoContext: SpotContext = { mode: 'crypto', profile: cryptoProfile }

/** Kasus PRD 13.4: 50 lot di Rp1.500, tambah dana Rp20 juta di Rp1.400. */
const caseE = (overrides: Partial<AverageForm> = {}): AverageForm => ({
  ...createAverageForm(),
  oldUnits: '50',
  oldPrice: '1500',
  addPrice: '1400',
  addMode: 'funds',
  addFunds: '20000000',
  ...overrides,
})

const analyze = (form: AverageForm, context: SpotContext = sahamContext) => analyzeAverageForm(form, context)
const run = (form: AverageForm, context: SpotContext = sahamContext) => evaluateAverageForm(analyze(form, context))

function complete(form: AverageForm, context: SpotContext = sahamContext) {
  const evaluation = run(form, context)
  if (evaluation.status !== 'complete') throw new Error(`Status ${evaluation.status}: ${JSON.stringify(evaluation)}`)
  return evaluation
}

const errorsOf = (form: AverageForm, context: SpotContext = sahamContext) =>
  analyze(form, context).issues.filter((issue) => issue.severity === 'error')

describe('keadaan area hasil', () => {
  it('semua kolom wajib kosong: empty', () => {
    expect(run(createAverageForm())).toEqual({ status: 'empty' })
  })

  it('sebagian terisi: incomplete berurutan sesuai form', () => {
    expect(run({ ...createAverageForm(), oldUnits: '50' })).toEqual({
      status: 'incomplete',
      missing: ['Harga Rata-Rata Lama', 'Harga Entry Tambahan', 'Dana Tambahan'],
    })
  })

  it('mode jumlah unit meminta Jumlah Tambahan, bukan Dana Tambahan', () => {
    expect(run({ ...createAverageForm(), oldUnits: '50', addMode: 'units' })).toEqual({
      status: 'incomplete',
      missing: ['Harga Rata-Rata Lama', 'Harga Entry Tambahan', 'Jumlah Tambahan (lot)'],
    })
  })

  it('label satuan crypto memakai koin; tanpa profil, fee menjadi kolom wajib', () => {
    expect(run({ ...createAverageForm(), oldUnits: '1' }, { mode: 'crypto', profile: null })).toEqual({
      status: 'incomplete',
      missing: ['Harga Rata-Rata Lama', 'Harga Entry Tambahan', 'Dana Tambahan', 'Fee Beli', 'Fee Jual'],
    })
    expect(run({ ...createAverageForm(), oldUnits: '1', addMode: 'units' }, cryptoContext)).toEqual({
      status: 'incomplete',
      missing: ['Harga Rata-Rata Lama', 'Harga Entry Tambahan', 'Jumlah Tambahan (koin)'],
    })
  })

  it('belum lengkap didahulukan dari galat logika', () => {
    expect(run(caseE({ oldUnits: '50,5', addFunds: '' }))).toEqual({ status: 'incomplete', missing: ['Dana Tambahan'] })
  })
})

describe('kasus PRD 13.4 melalui form (saham, fee dari profil)', () => {
  const { result: view, warnings } = complete(caseE())

  it('unit dalam lot dan nilai tambahan', () => {
    expect(view.unitLabel).toBe('Lot')
    expect(view.oldLots.toString()).toBe('50')
    expect(view.input.oldUnits.toString()).toBe('5000')
    expect(view.result.addMultiples?.toString()).toBe('142')
    expect(fx(view.result.addPurchaseValue)).toBe('19880000.00')
    expect(fx(view.result.addBuyFee)).toBe('29820.00')
    expect(fx(view.result.remainingFunds)).toBe('90180.00')
    expect(view.result.totalUnits.toString()).toBe('19200')
    expect(warnings).toEqual([])
  })

  it('harga rata-rata baru dan harga impas', () => {
    expect(fx(view.result.newAveragePrice)).toBe('1426.04')
    expect(fx(view.result.breakEvenPrice)).toBe('1431.76')
    expect(view.priceDecimals).toBe(2)
    expect(view.unitDecimals).toBe(0)
  })

  it('mode jumlah unit: 100 lot memberi 15.000 lembar total', () => {
    const { result } = complete(caseE({ addMode: 'units', addUnits: '100' }))
    expect(result.input.add).toEqual({ mode: 'units', units: new D(10000) })
    expect(fx(result.result.newAveragePrice)).toBe('1433.33')
    expect(result.result.remainingFunds).toBeNull()
  })

  it('fee yang diketik mengalahkan fee profil, dan tanpa profil fee diketik manual', () => {
    const manual = complete(caseE({ feeBuy: '0,15', feeSell: '0,25' }), { mode: 'saham', profile: null })
    expect(fx(manual.result.result.breakEvenPrice)).toBe('1431.76')
    const typed = complete(caseE({ feeBuy: '0', feeSell: '0' }))
    expect(fx(typed.result.result.breakEvenPrice)).toBe(fx(typed.result.result.newAveragePrice))
  })

  it('harga rata-rata lama berdesimal diterima tanpa peringatan', () => {
    const evaluation = complete(caseE({ oldPrice: '1426,04', addPrice: '1300', addFunds: '10000000' }))
    expect(fx(evaluation.result.result.newAveragePrice)).toBe('1350.02')
    expect(evaluation.warnings).toEqual([])
  })
})

describe('validasi saham', () => {
  const messageOf = (form: AverageForm, field: string) => errorsOf(form).find((issue) => issue.field === field)?.message

  it('posisi lama dan jumlah tambahan dalam lot harus bilangan bulat', () => {
    expect(messageOf(caseE({ oldUnits: '50,5' }), 'oldUnits')).toBe('Posisi Lama (lot) harus bilangan bulat.')
    expect(messageOf(caseE({ addMode: 'units', addUnits: '100,5' }), 'addUnits')).toBe(
      'Jumlah Tambahan (lot) harus bilangan bulat.',
    )
  })

  it('nilai nol atau negatif ditolak', () => {
    expect(messageOf(caseE({ oldUnits: '0' }), 'oldUnits')).toBe('Posisi Lama (lot) harus lebih besar dari 0.')
    expect(messageOf(caseE({ oldPrice: '0' }), 'oldPrice')).toBe('Harga Rata-Rata Lama harus lebih besar dari 0.')
    expect(messageOf(caseE({ addPrice: '-1' }), 'addPrice')).toBe('Harga Entry Tambahan harus lebih besar dari 0.')
    expect(messageOf(caseE({ addFunds: '0' }), 'addFunds')).toBe('Dana Tambahan harus lebih besar dari 0.')
    expect(messageOf(caseE({ addMode: 'units', addUnits: '0' }), 'addUnits')).toBe('Jumlah Tambahan (lot) harus lebih besar dari 0.')
  })

  it('harga entry tambahan "1.400" terbaca 1,4: galat dengan saran, tanpa hasil', () => {
    const form = caseE({ addPrice: '1.400' })
    expect(messageOf(form, 'addPrice')).toBe(
      'Harga Entry Tambahan terbaca 1,4. Harga saham harus bilangan bulat. Apakah maksud Anda 1400? Tulis tanpa pemisah ribuan.',
    )
    expect(run(form).status).toBe('invalid')
  })

  it('harga entry yang bukan kelipatan fraksi: peringatan non-blokir', () => {
    const evaluation = complete(caseE({ addPrice: '1402' }))
    expect(evaluation.warnings.map((issue) => issue.field)).toEqual(['addPrice'])
    expect(evaluation.warnings[0]?.message).toBe('Harga Entry Tambahan bukan kelipatan fraksi BEI (Rp5 pada rentang harga ini).')
  })

  it('harga rata-rata lama berpola ribuan ("1.426"): peringatan non-blokir, hasil tetap dihitung', () => {
    const evaluation = complete(caseE({ oldPrice: '1.426' }))
    expect(evaluation.warnings).toEqual([
      {
        field: 'oldPrice',
        severity: 'warning',
        message: 'Harga Rata-Rata Lama terbaca 1,426. Bila maksud Anda 1426, tulis tanpa pemisah ribuan.',
      },
    ])
  })

  it('dana tidak cukup untuk satu lot: peringatan Di Bawah Minimal Lot dan harga rata-rata tidak berubah', () => {
    const evaluation = complete(caseE({ addFunds: '100000' }))
    expect(evaluation.warnings).toEqual([
      {
        field: 'addFunds',
        severity: 'warning',
        message: 'Di Bawah Minimal Lot: dana tidak cukup untuk membeli satu lot pada harga ini.',
      },
    ])
    expect(fx(evaluation.result.result.newAveragePrice)).toBe('1500.00')
    expect(fx(evaluation.result.result.remainingFunds)).toBe('100000.00')
  })

  it('fee jual harus kurang dari 100 dan fee tidak boleh negatif', () => {
    expect(messageOf(caseE({ feeSell: '100' }), 'feeSell')).toBe('Fee Jual harus kurang dari 100.')
    expect(messageOf(caseE({ feeBuy: '-1' }), 'feeBuy')).toBe('Fee Beli tidak boleh negatif.')
    expect(messageOf(caseE({ feeBuy: '101' }), 'feeBuy')).toBe('Fee Beli tidak boleh lebih dari 100.')
  })
})

describe('crypto', () => {
  const cryptoCase = (overrides: Partial<AverageForm> = {}): AverageForm => ({
    ...createAverageForm(),
    oldUnits: '0,5',
    oldPrice: '60000',
    addPrice: '50000',
    addMode: 'funds',
    addFunds: '10000000',
    ...overrides,
  })

  it('mode dana pada kuotasi Rupiah memakai presisi dan fee profil (model referensi)', () => {
    const { result, warnings } = complete(cryptoCase(), cryptoContext)
    expect(result.unitLabel).toBe('Koin')
    expect(result.unitDecimals).toBe(4)
    expect(fx(result.result.addUnits, 4)).toBe('199.8001')
    expect(fx(result.result.newAveragePrice)).toBe('50024.96')
    expect(fx(result.result.breakEvenPrice)).toBe('50125.11')
    expect(warnings).toEqual([])
  })

  it('posisi lama boleh berdesimal pada crypto', () => {
    expect(errorsOf(cryptoCase({ oldUnits: '0,5' }), cryptoContext)).toEqual([])
  })

  it('mode jumlah koin: harus kelipatan presisi koin', () => {
    const ok = complete(cryptoCase({ addMode: 'units', addUnits: '0,25' }), cryptoContext)
    expect(fx(ok.result.result.newAveragePrice)).toBe('56666.67')
    const tooPrecise = errorsOf(cryptoCase({ addMode: 'units', addUnits: '0,00001' }), cryptoContext)
    expect(tooPrecise.map((issue) => [issue.field, issue.message])).toEqual([
      ['addUnits', 'Jumlah Tambahan (koin) melebihi presisi koin (4 desimal).'],
    ])
  })

  it('presisi koin yang diketik mengalahkan profil dan harus bilangan bulat 0 sampai 18', () => {
    const typed = complete(cryptoCase({ addMode: 'units', addUnits: '0,00001', quantityDecimals: '5' }), cryptoContext)
    expect(typed.result.unitDecimals).toBe(5)
    expect(errorsOf(cryptoCase({ quantityDecimals: '2,5' }), cryptoContext)[0]?.field).toBe('quantityDecimals')
    expect(errorsOf(cryptoCase({ quantityDecimals: '19' }), cryptoContext)[0]?.field).toBe('quantityDecimals')
  })

  it('nilai beli di bawah minimal order: peringatan, dan minimal order 0 tidak memberi peringatan', () => {
    const small = cryptoCase({ addMode: 'units', addUnits: '0,0001' })
    const evaluation = complete(small, cryptoContext)
    expect(evaluation.warnings.map((issue) => issue.field)).toEqual(['addUnits'])
    expect(evaluation.warnings[0]?.message).toBe(
      'Di Bawah Minimal Order: nilai beli Rp5,00 kurang dari minimal order Rp10.000,00.',
    )
    expect(complete({ ...small, minOrder: '0' }, cryptoContext).warnings).toEqual([])
    expect(errorsOf({ ...small, minOrder: '-1' }, cryptoContext)[0]?.field).toBe('minOrder')
  })

  it('kuotasi USDT memakai konfigurasi USDT (presisi 2 desimal, fee 0,05% dan 0,06%): harga kecil', () => {
    const form = cryptoCase({ quote: 'USDT', oldUnits: '1000', oldPrice: '0,0125', addPrice: '0,0100', addFunds: '50' })
    const { result } = complete(form, cryptoContext)
    expect(result.currency).toBe('USDT')
    expect(result.unitDecimals).toBe(2)
    expect(fx(result.result.addUnits, 2)).toBe('4997.50')
    expect(fx(result.result.addPurchaseValue, 4)).toBe('49.9750')
    expect(fx(result.result.addBuyFee, 6)).toBe('0.024988')
    expect(fx(result.result.remainingFunds, 6)).toBe('0.000013')
    expect(fx(result.result.newAveragePrice, 8)).toBe('0.01041684')
    expect(fx(result.result.averageChange, 8)).toBe('-0.00208316')
    expect(fx(result.result.averageChangePct, 4)).toBe('-16.6653')
    expect(fx(result.result.breakEvenPrice, 8)).toBe('0.01042831')
    expect(result.priceDecimals).toBe(4)
  })

  it('profil tanpa konfigurasi kuotasi terpilih: fee menjadi wajib', () => {
    const idrOnly: CryptoProfile = { ...cryptoProfile, spot: { IDR: cryptoProfile.spot.IDR } }
    expect(run(cryptoCase({ quote: 'USDT' }), { mode: 'crypto', profile: idrOnly })).toEqual({
      status: 'incomplete',
      missing: ['Fee Beli', 'Fee Jual'],
    })
  })

  it('crypto tidak diperiksa fraksi dan tidak memberi peringatan pola ribuan', () => {
    const evaluation = complete(cryptoCase({ addPrice: '49999,5', oldPrice: '60.123' }), cryptoContext)
    expect(evaluation.warnings).toEqual([])
  })
})

describe('jumlah desimal tampilan harga', () => {
  it('minimal 2, mengikuti desimal terbanyak pada harga lama atau tambahan, maksimal 8', () => {
    expect(analyze(caseE()).priceDecimals).toBe(2)
    expect(analyze(caseE({ oldPrice: '1426,0417' })).priceDecimals).toBe(4)
    expect(analyze(caseE({ oldPrice: '1426,123456789' })).priceDecimals).toBe(8)
  })
})