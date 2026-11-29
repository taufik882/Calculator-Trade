import { describe, expect, it } from 'vitest'
import { CryptoProfileSchema, ProfileSchema, SahamProfileSchema } from '../profile'

/** Contoh dari PRD bagian 12. */
const sahamExample = {
  id: 'p_01',
  name: 'Broker A',
  type: 'saham',
  spot: { feeBuyPct: 0.15, feeSellPct: 0.25 },
}

const cryptoExample = {
  id: 'p_02',
  name: 'Exchange X',
  type: 'crypto',
  spot: {
    USDT: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 6, minOrderValue: 5 },
    IDR: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 6, minOrderValue: 10000 },
  },
  futures: { makerFeePct: 0.02, takerFeePct: 0.05, mmrPct: 0.5, stepSize: 0.001, fundingIntervalHours: 8 },
}

const messagesOf = (input: unknown) => {
  const result = ProfileSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
}

describe('ProfileSchema: data valid', () => {
  it('menerima contoh profil saham dan crypto dari PRD', () => {
    expect(ProfileSchema.safeParse(sahamExample).success).toBe(true)
    expect(ProfileSchema.safeParse(cryptoExample).success).toBe(true)
  })

  it('menerima profil crypto tanpa futures dan dengan satu kuotasi saja', () => {
    const { futures: _futures, ...withoutFutures } = cryptoExample
    expect(ProfileSchema.safeParse(withoutFutures).success).toBe(true)
    expect(
      ProfileSchema.safeParse({ ...withoutFutures, spot: { USDT: cryptoExample.spot.USDT } }).success,
    ).toBe(true)
  })

  it('minimal notional futures opsional: boleh tidak ada, 0, atau positif', () => {
    const withMin = (minNotional: number) => ({ ...cryptoExample, futures: { ...cryptoExample.futures, minNotional } })
    expect(ProfileSchema.safeParse(cryptoExample).success).toBe(true)
    expect(ProfileSchema.safeParse(withMin(0)).success).toBe(true)
    expect(ProfileSchema.safeParse(withMin(5)).success).toBe(true)
  })

  it('menerima profil crypto tanpa konfigurasi spot (hanya futures)', () => {
    expect(ProfileSchema.safeParse({ ...cryptoExample, spot: {} }).success).toBe(true)
  })

  it('menerima nilai batas 0 untuk fee dan minimal order', () => {
    const zero = { ...sahamExample, spot: { feeBuyPct: 0, feeSellPct: 0 } }
    expect(SahamProfileSchema.safeParse(zero).success).toBe(true)
  })

  it('memangkas spasi di sekitar nama', () => {
    const result = ProfileSchema.safeParse({ ...sahamExample, name: '  Broker A  ' })
    expect(result.success && result.data.name).toBe('Broker A')
  })

  it('membuang kunci yang tidak dikenal', () => {
    const result = ProfileSchema.safeParse({ ...sahamExample, rahasia: 'x' })
    expect(result.success && 'rahasia' in result.data).toBe(false)
  })
})

describe('ProfileSchema: data tidak valid', () => {
  it('menolak nama kosong atau hanya spasi', () => {
    expect(messagesOf({ ...sahamExample, name: '' })).toContain('name: Nama profil tidak boleh kosong.')
    expect(messagesOf({ ...sahamExample, name: '   ' })).toContain('name: Nama profil tidak boleh kosong.')
  })

  it('menolak nama lebih dari 60 karakter', () => {
    expect(messagesOf({ ...sahamExample, name: 'a'.repeat(61) })).toContain(
      'name: Nama profil maksimum 60 karakter.',
    )
  })

  it('menolak fee negatif dengan pesan berbahasa Indonesia', () => {
    const bad = { ...sahamExample, spot: { feeBuyPct: -0.1, feeSellPct: 0.25 } }
    expect(messagesOf(bad)).toContain('spot.feeBuyPct: Fee beli tidak boleh negatif.')
  })

  it('menolak persentase di atas 100', () => {
    const bad = { ...sahamExample, spot: { feeBuyPct: 150, feeSellPct: 0.25 } }
    expect(messagesOf(bad)).toContain('spot.feeBuyPct: Fee beli tidak boleh lebih dari 100.')
  })

  it('menolak nilai bukan angka, NaN, dan Infinity', () => {
    const make = (value: unknown) => ({ ...sahamExample, spot: { feeBuyPct: value, feeSellPct: 0.25 } })
    expect(messagesOf(make('0.15'))).toContain('spot.feeBuyPct: Fee beli harus berupa angka.')
    expect(ProfileSchema.safeParse(make(Number.NaN)).success).toBe(false)
    expect(ProfileSchema.safeParse(make(Number.POSITIVE_INFINITY)).success).toBe(false)
  })

  it('menolak step size dan interval funding bernilai 0 (pembagian dengan nol)', () => {
    const make = (futures: object) => ({ ...cryptoExample, futures: { ...cryptoExample.futures, ...futures } })
    expect(messagesOf(make({ stepSize: 0 }))).toContain('futures.stepSize: Step size harus lebih dari 0.')
    expect(messagesOf(make({ fundingIntervalHours: 0 }))).toContain(
      'futures.fundingIntervalHours: Interval funding harus lebih dari 0.',
    )
  })

  it('menolak presisi koin non-bulat, negatif, atau di atas 18', () => {
    const make = (quantityDecimals: number) => ({
      ...cryptoExample,
      spot: { USDT: { ...cryptoExample.spot.USDT, quantityDecimals } },
    })
    expect(ProfileSchema.safeParse(make(2.5)).success).toBe(false)
    expect(ProfileSchema.safeParse(make(-1)).success).toBe(false)
    expect(ProfileSchema.safeParse(make(19)).success).toBe(false)
    expect(ProfileSchema.safeParse(make(0)).success).toBe(true)
    expect(ProfileSchema.safeParse(make(18)).success).toBe(true)
  })

  it('menolak minimal notional negatif', () => {
    const bad = { ...cryptoExample, futures: { ...cryptoExample.futures, minNotional: -1 } }
    expect(messagesOf(bad)).toContain('futures.minNotional: Minimal notional tidak boleh negatif.')
  })

  it('menolak minimal order negatif', () => {
    const bad = {
      ...cryptoExample,
      spot: { USDT: { ...cryptoExample.spot.USDT, minOrderValue: -1 } },
    }
    expect(messagesOf(bad)).toContain('spot.USDT.minOrderValue: Minimal order tidak boleh negatif.')
  })

  it('menolak tipe profil tidak dikenal dan kuotasi tidak dikenal diabaikan', () => {
    expect(ProfileSchema.safeParse({ ...sahamExample, type: 'forex' }).success).toBe(false)
    const result = CryptoProfileSchema.safeParse({
      ...cryptoExample,
      spot: { EUR: cryptoExample.spot.USDT },
    })
    expect(result.success && Object.keys(result.data.spot)).toEqual([])
  })

  it('menolak ID kosong atau bukan teks', () => {
    expect(ProfileSchema.safeParse({ ...sahamExample, id: '' }).success).toBe(false)
    expect(ProfileSchema.safeParse({ ...sahamExample, id: 5 }).success).toBe(false)
  })
})