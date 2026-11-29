import { describe, expect, it } from 'vitest'
import type { CryptoProfile, Profile, SahamProfile } from '@/types/profile'
import {
  createForm,
  describeProfile,
  formToDraft,
  futuresKey,
  profileToForm,
  sahamKey,
  spotKey,
} from '../profileForm'

const sahamProfile: SahamProfile = {
  id: 'p_01',
  name: 'Broker A',
  type: 'saham',
  spot: { feeBuyPct: 0.15, feeSellPct: 0.25 },
}

/** Contoh crypto dari PRD bagian 12. */
const cryptoProfile: CryptoProfile = {
  id: 'p_02',
  name: 'Exchange X',
  type: 'crypto',
  spot: {
    USDT: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 6, minOrderValue: 5 },
    IDR: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 6, minOrderValue: 10000 },
  },
  futures: { makerFeePct: 0.02, takerFeePct: 0.05, mmrPct: 0.5, stepSize: 0.001, fundingIntervalHours: 8 },
}

const withoutId = ({ id: _id, ...rest }: Profile) => rest

describe('createForm', () => {
  it('saham: dua kolom fee kosong dan tanpa bagian crypto aktif', () => {
    const form = createForm('saham')
    expect(Object.keys(form.fields).sort()).toEqual(['name', 'spot.feeBuyPct', 'spot.feeSellPct'])
    expect(Object.values(form.fields).every((value) => value === '')).toBe(true)
  })

  it('crypto: nilai bawaan PRD (presisi 6 dan interval funding 8) dan semua bagian nonaktif', () => {
    const form = createForm('crypto')
    expect(form.enabled).toEqual({ IDR: false, USDT: false, futures: false })
    expect(form.fields[spotKey('IDR', 'quantityDecimals')]).toBe('6')
    expect(form.fields[spotKey('USDT', 'quantityDecimals')]).toBe('6')
    expect(form.fields[futuresKey('fundingIntervalHours')]).toBe('8')
    expect(form.fields[spotKey('IDR', 'feeBuyPct')]).toBe('')
    expect(form.fields[futuresKey('stepSize')]).toBe('')
  })
})

describe('profileToForm dan formToDraft (bolak-balik)', () => {
  it('profil saham kembali identik', () => {
    const result = formToDraft(profileToForm(sahamProfile))
    expect(result).toEqual({ ok: true, draft: withoutId(sahamProfile) })
  })

  it('profil crypto lengkap kembali identik', () => {
    const result = formToDraft(profileToForm(cryptoProfile))
    expect(result).toEqual({ ok: true, draft: withoutId(cryptoProfile) })
  })

  it('minimal notional opsional: terisi kembali identik, kosong tidak disimpan', () => {
    const withMin: CryptoProfile = {
      ...cryptoProfile,
      futures: { ...cryptoProfile.futures!, minNotional: 5 },
    }
    const form = profileToForm(withMin)
    expect(form.fields[futuresKey('minNotional')]).toBe('5')
    expect(formToDraft(form)).toEqual({ ok: true, draft: withoutId(withMin) })

    const empty = profileToForm(cryptoProfile)
    expect(empty.fields[futuresKey('minNotional')]).toBe('')
    const result = formToDraft(empty)
    expect(result.ok && result.draft.type === 'crypto' && 'minNotional' in (result.draft.futures ?? {})).toBe(false)
  })

  it('minimal notional negatif atau salah format dilaporkan sebagai galat kolom', () => {
    const form = profileToForm(cryptoProfile)
    form.fields[futuresKey('minNotional')] = '-1'
    const negative = formToDraft(form)
    expect(!negative.ok && negative.issues.map((issue) => issue.path)).toEqual(['futures.minNotional'])
    form.fields[futuresKey('minNotional')] = 'abc'
    expect(formToDraft(form).ok).toBe(false)
  })

  it('profil crypto hanya satu kuotasi tanpa futures hanya menyimpan bagian yang aktif', () => {
    const only: CryptoProfile = { ...cryptoProfile, spot: { USDT: cryptoProfile.spot.USDT }, futures: undefined }
    const form = profileToForm(only)
    expect(form.enabled).toEqual({ IDR: false, USDT: true, futures: false })
    const result = formToDraft(form)
    expect(result.ok && 'IDR' in result.draft.spot).toBe(false)
    expect(result.ok && 'futures' in result.draft).toBe(false)
  })

  it('angka sangat kecil ditulis tanpa notasi eksponen agar dapat diurai kembali', () => {
    const tiny: CryptoProfile = {
      ...cryptoProfile,
      futures: { ...cryptoProfile.futures!, stepSize: 0.0000001 },
    }
    const form = profileToForm(tiny)
    expect(form.fields[futuresKey('stepSize')]).toBe('0.0000001')
    expect(formToDraft(form)).toEqual({ ok: true, draft: withoutId(tiny) })
  })
})

describe('formToDraft: galat', () => {
  const messages = (result: ReturnType<typeof formToDraft>) =>
    result.ok ? {} : Object.fromEntries(result.issues.map((issue) => [issue.path, issue.message]))

  it('saham kosong: nama dan kedua fee wajib diisi, semuanya dilaporkan sekaligus', () => {
    const result = formToDraft(createForm('saham'))
    expect(messages(result)).toEqual({
      'spot.feeBuyPct': 'Kolom ini wajib diisi.',
      'spot.feeSellPct': 'Kolom ini wajib diisi.',
      name: 'Nama profil tidak boleh kosong.',
    })
  })

  it('menggabungkan galat penguraian dan galat rentang tanpa menggandakan kolom yang sama', () => {
    const form = profileToForm(sahamProfile)
    form.fields[sahamKey('feeBuyPct')] = ''
    form.fields[sahamKey('feeSellPct')] = '-1'
    form.fields.name = '   '
    expect(messages(formToDraft(form))).toEqual({
      'spot.feeBuyPct': 'Kolom ini wajib diisi.',
      'spot.feeSellPct': 'Fee jual tidak boleh negatif.',
      name: 'Nama profil tidak boleh kosong.',
    })
  })

  it('melaporkan format angka salah memakai pesan parser', () => {
    const form = profileToForm(sahamProfile)
    form.fields[sahamKey('feeBuyPct')] = '1.480.000'
    expect(messages(formToDraft(form))['spot.feeBuyPct']).toContain('pemisah ribuan')
  })

  it('crypto: bagian yang diaktifkan wajib terisi, bagian nonaktif diabaikan', () => {
    const form = createForm('crypto')
    form.fields.name = 'Exchange X'
    form.enabled.USDT = true
    const result = messages(formToDraft(form))
    expect(Object.keys(result).sort()).toEqual([
      'spot.USDT.feeBuyPct',
      'spot.USDT.feeSellPct',
      'spot.USDT.minOrderValue',
    ])
    expect(Object.keys(result).some((key) => key.startsWith('spot.IDR') || key.startsWith('futures'))).toBe(false)
  })

  it('futures: step size dan interval 0 ditolak oleh skema', () => {
    const form = profileToForm(cryptoProfile)
    form.fields[futuresKey('stepSize')] = '0'
    form.fields[futuresKey('fundingIntervalHours')] = '0'
    expect(messages(formToDraft(form))).toEqual({
      'futures.stepSize': 'Step size harus lebih dari 0.',
      'futures.fundingIntervalHours': 'Interval funding harus lebih dari 0.',
    })
  })

  it('presisi koin non-bulat ditolak', () => {
    const form = profileToForm(cryptoProfile)
    form.fields[spotKey('USDT', 'quantityDecimals')] = '2,5'
    expect(messages(formToDraft(form))[spotKey('USDT', 'quantityDecimals')]).toBe(
      'Presisi desimal koin harus bilangan bulat.',
    )
  })

  it('tidak pernah mengembalikan NaN pada draf yang lolos', () => {
    const result = formToDraft(profileToForm(cryptoProfile))
    expect(result.ok).toBe(true)
    expect(JSON.stringify(result.ok ? result.draft : null)).not.toContain('null')
  })

  it('memangkas spasi pada nama dan menerima koma desimal', () => {
    const form = profileToForm(sahamProfile)
    form.fields.name = '  Broker B  '
    form.fields[sahamKey('feeBuyPct')] = '0,2'
    const result = formToDraft(form)
    expect(result.ok && result.draft.name).toBe('Broker B')
    expect(result.ok && result.draft.type === 'saham' && result.draft.spot.feeBuyPct).toBe(0.2)
  })
})

describe('describeProfile', () => {
  it('saham: menampilkan fee beli dan jual dengan format Indonesia', () => {
    expect(describeProfile(sahamProfile)).toBe('Fee beli 0,15% · Fee jual 0,25%')
  })

  it('crypto: menampilkan kuotasi dan futures', () => {
    expect(describeProfile(cryptoProfile)).toBe('Spot IDR, USDT · Futures')
    expect(describeProfile({ ...cryptoProfile, futures: undefined })).toBe('Spot IDR, USDT')
    expect(describeProfile({ ...cryptoProfile, spot: { USDT: cryptoProfile.spot.USDT } })).toBe('Spot USDT · Futures')
  })

  it('crypto tanpa konfigurasi apa pun', () => {
    expect(describeProfile({ ...cryptoProfile, spot: {}, futures: undefined })).toBe('Belum ada konfigurasi')
  })
})