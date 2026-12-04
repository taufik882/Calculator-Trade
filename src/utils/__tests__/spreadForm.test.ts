import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { CryptoProfile } from '@/types/profile'
import { analyzeSpreadForm, createSpreadForm, evaluateSpreadForm, resolveSpreadDefaults } from '../spreadForm'
import type { SpreadForm } from '../spreadForm'

/** Nilai harapan dari PRD 13.5 dan model referensi Python eksak (CP-11). */
const fx = (value: Dec, dp: number) => value.toFixed(dp, D.ROUND_HALF_UP)

const profile: CryptoProfile = {
  id: 'p_c',
  name: 'Exchange X',
  type: 'crypto',
  spot: {
    IDR: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 6, minOrderValue: 10000 },
    USDT: { feeBuyPct: 0.05, feeSellPct: 0.06, quantityDecimals: 6, minOrderValue: 5 },
  },
}

const idrOnly: CryptoProfile = { ...profile, spot: { IDR: profile.spot.IDR } }

const caseDefault = (overrides: Partial<SpreadForm> = {}): SpreadForm => ({
  ...createSpreadForm(),
  bid: '0,95',
  ask: '1',
  ...overrides,
})

const analyze = (form: SpreadForm, withProfile: CryptoProfile | null = profile) => analyzeSpreadForm(form, withProfile)
const run = (form: SpreadForm, withProfile: CryptoProfile | null = profile) => evaluateSpreadForm(analyze(form, withProfile))

function complete(form: SpreadForm, withProfile: CryptoProfile | null = profile) {
  const evaluation = run(form, withProfile)
  if (evaluation.status !== 'complete') throw new Error(`Status ${evaluation.status}: ${JSON.stringify(evaluation)}`)
  return evaluation.result
}

const errorsOf = (form: SpreadForm, withProfile: CryptoProfile | null = profile) =>
  analyze(form, withProfile).issues.filter((issue) => issue.severity === 'error')

describe('keadaan area hasil', () => {
  it('semua kolom wajib kosong: empty', () => {
    expect(run(createSpreadForm())).toEqual({ status: 'empty' })
  })

  it('hanya Bid terisi: Ask belum lengkap (fee dari profil tidak dihitung kolom wajib)', () => {
    expect(run({ ...createSpreadForm(), bid: '1' })).toEqual({ status: 'incomplete', missing: ['Ask'] })
  })

  it('tanpa profil, fee beli dan fee jual menjadi kolom wajib', () => {
    expect(run({ ...createSpreadForm(), bid: '1' }, null)).toEqual({
      status: 'incomplete',
      missing: ['Ask', 'Fee Beli', 'Fee Jual'],
    })
  })

  it('belum lengkap didahulukan dari galat logika', () => {
    expect(run(caseDefault({ ask: '', bid: '-1' }))).toEqual({ status: 'incomplete', missing: ['Ask'] })
  })
})

describe('kasus PRD 13.5 melalui form', () => {
  it('fee dari profil pada kuotasi Rupiah', () => {
    const { result, currency } = complete(caseDefault())
    expect(currency).toBe('IDR')
    expect(fx(result.spreadAbsolute, 4)).toBe('0.0500')
    expect(fx(result.spreadPct, 2)).toBe('5.13')
    expect(fx(result.breakEvenSellPrice, 4)).toBe('1.0020')
    expect(fx(result.breakEvenRisePct, 2)).toBe('5.47')
    expect(fx(result.riseWithoutFeesPct, 2)).toBe('5.26')
  })

  it('titik atau koma desimal sama saja', () => {
    expect(fx(complete(caseDefault({ bid: '0.95' })).result.spreadAbsolute, 4)).toBe('0.0500')
  })

  it('fee yang diketik mengalahkan fee profil (model referensi)', () => {
    const { result } = complete(caseDefault({ feeBuy: '0,2', feeSell: '0,3' }))
    expect(fx(result.breakEvenSellPrice, 8)).toBe('1.00501505')
    expect(fx(result.breakEvenRisePct, 4)).toBe('5.7911')
  })

  it('tanpa profil, fee diketik manual', () => {
    const { result } = complete(caseDefault({ feeBuy: '0,1', feeSell: '0,1' }), null)
    expect(fx(result.breakEvenRisePct, 2)).toBe('5.47')
  })
})

describe('pemilih kuotasi dan fee bawaan (CP-5)', () => {
  it('fee bawaan mengikuti kuotasi: USDT memakai fee 0,05% dan 0,06%', () => {
    const idr = resolveSpreadDefaults(profile, 'IDR')
    const usdt = resolveSpreadDefaults(profile, 'USDT')
    expect(idr.feeBuyPct?.toString()).toBe('0.1')
    expect(usdt.feeBuyPct?.toString()).toBe('0.05')
    expect(usdt.feeSellPct?.toString()).toBe('0.06')

    const { result, currency } = complete(caseDefault({ quote: 'USDT' }))
    expect(currency).toBe('USDT')
    expect(fx(result.breakEvenSellPrice, 8)).toBe('1.00110066')
    expect(fx(result.breakEvenRisePct, 4)).toBe('5.3790')
  })

  it('profil tanpa konfigurasi kuotasi terpilih: missingQuote dan fee menjadi wajib', () => {
    expect(resolveSpreadDefaults(idrOnly, 'USDT')).toMatchObject({ profileName: 'Exchange X', missingQuote: true, feeBuyPct: null })
    expect(run(caseDefault({ quote: 'USDT' }), idrOnly)).toEqual({ status: 'incomplete', missing: ['Fee Beli', 'Fee Jual'] })
    expect(run(caseDefault({ quote: 'IDR' }), idrOnly).status).toBe('complete')
  })

  it('tanpa profil: tidak ada nilai bawaan dan tidak ada missingQuote', () => {
    expect(resolveSpreadDefaults(null, 'IDR')).toEqual({ profileName: null, feeBuyPct: null, feeSellPct: null, missingQuote: false })
  })

  it('kuotasi tidak dikenal diperlakukan sebagai Rupiah', () => {
    expect(analyze({ ...caseDefault(), quote: 'EUR' as never }).currency).toBe('IDR')
  })
})

describe('validasi galat (menahan hasil)', () => {
  const messageOf = (form: SpreadForm, field: string) => errorsOf(form).find((issue) => issue.field === field)?.message

  it('Ask lebih kecil dari Bid: data pasar terbalik', () => {
    const form = caseDefault({ bid: '1', ask: '0,95' })
    expect(messageOf(form, 'ask')).toBe('Data pasar terbalik: Ask lebih kecil dari Bid.')
    expect(run(form).status).toBe('invalid')
  })

  it('Ask sama dengan Bid diperbolehkan (spread nol)', () => {
    const { result } = complete(caseDefault({ bid: '1', ask: '1' }))
    expect(result.spreadAbsolute.isZero()).toBe(true)
  })

  it('Bid dan Ask nol atau negatif', () => {
    expect(messageOf(caseDefault({ bid: '0' }), 'bid')).toBe('Bid harus lebih besar dari 0.')
    expect(messageOf(caseDefault({ ask: '-1' }), 'ask')).toBe('Ask harus lebih besar dari 0.')
  })

  it('galat urutan tidak muncul bila salah satu harga tidak valid', () => {
    expect(errorsOf(caseDefault({ bid: '0', ask: '0,5' })).map((issue) => issue.field)).toEqual(['bid'])
  })

  it('fee di luar rentang; fee jual harus kurang dari 100 agar penyebut tidak nol', () => {
    expect(messageOf(caseDefault({ feeBuy: '-1' }), 'feeBuy')).toBe('Fee Beli tidak boleh negatif.')
    expect(messageOf(caseDefault({ feeBuy: '101' }), 'feeBuy')).toBe('Fee Beli tidak boleh lebih dari 100.')
    expect(messageOf(caseDefault({ feeBuy: '100' }), 'feeBuy')).toBeUndefined()
    expect(messageOf(caseDefault({ feeSell: '-1' }), 'feeSell')).toBe('Fee Jual tidak boleh negatif.')
    expect(messageOf(caseDefault({ feeSell: '100' }), 'feeSell')).toBe('Fee Jual harus kurang dari 100.')
    expect(messageOf(caseDefault({ feeSell: '99,99' }), 'feeSell')).toBeUndefined()
  })
})

describe('jumlah desimal tampilan', () => {
  it('minimal 4, mengikuti desimal terbanyak pada Bid atau Ask, maksimal 12', () => {
    expect(analyze(caseDefault({ bid: '1', ask: '2' })).priceDecimals).toBe(4)
    expect(analyze(caseDefault({ bid: '0,0000125', ask: '0,000013' })).priceDecimals).toBe(7)
    expect(analyze(caseDefault({ bid: '0,1234567890123456', ask: '1' })).priceDecimals).toBe(12)
  })
})