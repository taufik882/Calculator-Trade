import { z } from 'zod'

/*
 * Skema profil (PRD bagian 12). Skema Zod menjadi sumber kebenaran, tipe TypeScript
 * diturunkan darinya. Validasi dijalankan saat memuat dari localStorage dan saat
 * menyimpan dari form Pengaturan, karena tipe tidak ada saat aplikasi berjalan.
 *
 * Batas tambahan di luar PRD (PRD hanya mensyaratkan nilai 0 atau lebih dan nama
 * tidak kosong): persentase maksimum 100, presisi koin bulat 0 sampai 18,
 * stepSize dan fundingIntervalHours lebih dari 0 (nilai 0 menyebabkan pembagian
 * dengan nol pada mesin), serta nama maksimum 60 karakter.
 */

const number = (label: string) => z.number({ error: `${label} harus berupa angka.` })

const percent = (label: string) =>
  number(label)
    .min(0, `${label} tidak boleh negatif.`)
    .max(100, `${label} tidak boleh lebih dari 100.`)

const nonNegative = (label: string) => number(label).min(0, `${label} tidak boleh negatif.`)

const positive = (label: string) => number(label).gt(0, `${label} harus lebih dari 0.`)

export const QuoteSchema = z.enum(['IDR', 'USDT'])
export type Quote = z.infer<typeof QuoteSchema>

/** Fee spot dalam satuan persen: 0,15 berarti 0,15%. Satu fee jual untuk TP dan SL. */
export const SpotFeesSchema = z.object({
  feeBuyPct: percent('Fee beli'),
  feeSellPct: percent('Fee jual'),
})
export type SpotFees = z.infer<typeof SpotFeesSchema>

export const CryptoSpotConfigSchema = SpotFeesSchema.extend({
  quantityDecimals: number('Presisi desimal koin')
    .int('Presisi desimal koin harus bilangan bulat.')
    .min(0, 'Presisi desimal koin tidak boleh negatif.')
    .max(18, 'Presisi desimal koin maksimum 18.'),
  minOrderValue: nonNegative('Minimal order'),
})
export type CryptoSpotConfig = z.infer<typeof CryptoSpotConfigSchema>

/** Konfigurasi futures, selalu USDT. */
export const FuturesConfigSchema = z.object({
  makerFeePct: percent('Fee maker'),
  takerFeePct: percent('Fee taker'),
  mmrPct: percent('MMR'),
  stepSize: positive('Step size'),
  fundingIntervalHours: positive('Interval funding'),
  /** Minimal notional (nilai kontrak) exchange dalam USDT. Opsional: kosong berarti tidak diperiksa. */
  minNotional: nonNegative('Minimal notional').optional(),
})
export type FuturesConfig = z.infer<typeof FuturesConfigSchema>

const idSchema = z.string({ error: 'ID profil tidak valid.' }).min(1, 'ID profil tidak valid.')

const nameSchema = z
  .string({ error: 'Nama profil harus berupa teks.' })
  .trim()
  .min(1, 'Nama profil tidak boleh kosong.')
  .max(60, 'Nama profil maksimum 60 karakter.')

export const SahamProfileSchema = z.object({
  id: idSchema,
  name: nameSchema,
  type: z.literal('saham'),
  spot: SpotFeesSchema,
})
export type SahamProfile = z.infer<typeof SahamProfileSchema>

export const CryptoProfileSchema = z.object({
  id: idSchema,
  name: nameSchema,
  type: z.literal('crypto'),
  /** Hanya kuotasi yang didukung exchange; satu exchange dapat memiliki IDR dan USDT sekaligus. */
  spot: z.object({
    IDR: CryptoSpotConfigSchema.optional(),
    USDT: CryptoSpotConfigSchema.optional(),
  }),
  futures: FuturesConfigSchema.optional(),
})
export type CryptoProfile = z.infer<typeof CryptoProfileSchema>

export const ProfileSchema = z.discriminatedUnion('type', [SahamProfileSchema, CryptoProfileSchema])
export type Profile = SahamProfile | CryptoProfile
export type ProfileType = Profile['type']

/** Isian profil baru atau hasil ubah: profil tanpa id (id dibuat oleh store). */
export type ProfileDraft = Omit<SahamProfile, 'id'> | Omit<CryptoProfile, 'id'>

export interface ActiveProfileIds {
  saham: string | null
  crypto: string | null
}

export const CURRENT_SCHEMA_VERSION = 1 as const

export interface StoredData {
  schemaVersion: typeof CURRENT_SCHEMA_VERSION
  activeProfileIds: ActiveProfileIds
  profiles: Profile[]
}

/** Temuan validasi profil. `path` berupa jalur kolom bertitik, mis. "spot.IDR.feeBuyPct". */
export interface ProfileIssue {
  path: string
  message: string
}