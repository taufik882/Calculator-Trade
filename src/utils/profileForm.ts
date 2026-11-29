import { D } from '@/engine/shared/decimal'
import { CryptoProfileSchema, ProfileSchema, SahamProfileSchema } from '@/types/profile'
import type { CryptoProfile, Profile, ProfileDraft, ProfileIssue, ProfileType, Quote } from '@/types/profile'
import { formatDecimal } from '@/utils/format'
import { parseDecimalInput } from '@/utils/parse'

/*
 * Konversi antara profil tersimpan (angka) dan isian form (teks mentah). Kunci isian
 * sama dengan jalur galat Zod ("spot.IDR.feeBuyPct"), sehingga galat dari skema dapat
 * ditempelkan ke kolom yang tepat tanpa pemetaan tambahan.
 */

export const QUOTES: readonly Quote[] = ['IDR', 'USDT']

export const SPOT_FIELD_NAMES = ['feeBuyPct', 'feeSellPct', 'quantityDecimals', 'minOrderValue'] as const
export const FUTURES_FIELD_NAMES = [
  'makerFeePct',
  'takerFeePct',
  'mmrPct',
  'stepSize',
  'fundingIntervalHours',
  'minNotional',
] as const

export type SpotFieldName = (typeof SPOT_FIELD_NAMES)[number]
export type FuturesFieldName = (typeof FUTURES_FIELD_NAMES)[number]

/** Kunci isian saham: fee spot tanpa kuotasi. */
export const sahamKey = (name: 'feeBuyPct' | 'feeSellPct') => `spot.${name}`
export const spotKey = (quote: Quote, name: SpotFieldName) => `spot.${quote}.${name}`
export const futuresKey = (name: FuturesFieldName) => `futures.${name}`

/** Nilai bawaan dari PRD bagian 12: presisi koin 6 dan interval funding 8 jam. */
const DEFAULT_QUANTITY_DECIMALS = '6'
const DEFAULT_FUNDING_INTERVAL = '8'

export type ConfigSection = Quote | 'futures'

export interface ProfileForm {
  type: ProfileType
  /** Seluruh isian teks, termasuk "name". */
  fields: Record<string, string>
  /** Bagian crypto yang diaktifkan. Bagian nonaktif tidak divalidasi dan tidak disimpan. */
  enabled: Record<ConfigSection, boolean>
}

export function createForm(type: ProfileType): ProfileForm {
  const fields: Record<string, string> = { name: '' }
  if (type === 'saham') {
    fields[sahamKey('feeBuyPct')] = ''
    fields[sahamKey('feeSellPct')] = ''
  } else {
    for (const quote of QUOTES) {
      for (const name of SPOT_FIELD_NAMES) {
        fields[spotKey(quote, name)] = name === 'quantityDecimals' ? DEFAULT_QUANTITY_DECIMALS : ''
      }
    }
    for (const name of FUTURES_FIELD_NAMES) {
      fields[futuresKey(name)] = name === 'fundingIntervalHours' ? DEFAULT_FUNDING_INTERVAL : ''
    }
  }
  return { type, fields, enabled: { IDR: false, USDT: false, futures: false } }
}

/** Angka menjadi teks tanpa notasi eksponen (1e-7 menjadi "0.0000001"). */
const toText = (value: number) => new D(value).toString()

export function profileToForm(profile: Profile): ProfileForm {
  const form = createForm(profile.type)
  form.fields.name = profile.name

  if (profile.type === 'saham') {
    form.fields[sahamKey('feeBuyPct')] = toText(profile.spot.feeBuyPct)
    form.fields[sahamKey('feeSellPct')] = toText(profile.spot.feeSellPct)
    return form
  }

  for (const quote of QUOTES) {
    const config = profile.spot[quote]
    if (!config) continue
    form.enabled[quote] = true
    for (const name of SPOT_FIELD_NAMES) form.fields[spotKey(quote, name)] = toText(config[name])
  }
  if (profile.futures) {
    form.enabled.futures = true
    for (const name of FUTURES_FIELD_NAMES) {
      const value = profile.futures[name]
      if (value !== undefined) form.fields[futuresKey(name)] = toText(value)
    }
  }
  return form
}

export type FormResult = { ok: true; draft: ProfileDraft } | { ok: false; issues: ProfileIssue[] }

/**
 * Mengubah isian form menjadi profil siap simpan. Seluruh galat dikumpulkan sekaligus:
 * galat penguraian angka (kosong atau format salah) digabung dengan galat rentang dari
 * skema, sehingga pengguna tidak perlu mengirim berulang kali untuk melihat semuanya.
 */
export function formToDraft(form: ProfileForm): FormResult {
  const parseIssues: ProfileIssue[] = []

  const read = (key: string): number => {
    const parsed = parseDecimalInput(form.fields[key] ?? '')
    if (parsed.status === 'ok') return parsed.value.toNumber()
    parseIssues.push({
      path: key,
      message: parsed.status === 'empty' ? 'Kolom ini wajib diisi.' : parsed.message,
    })
    return Number.NaN
  }

  const name = form.fields.name ?? ''
  let draft: ProfileDraft

  if (form.type === 'saham') {
    draft = {
      name,
      type: 'saham',
      spot: { feeBuyPct: read(sahamKey('feeBuyPct')), feeSellPct: read(sahamKey('feeSellPct')) },
    }
  } else {
    const spot: CryptoProfile['spot'] = {}
    for (const quote of QUOTES) {
      if (!form.enabled[quote]) continue
      spot[quote] = {
        feeBuyPct: read(spotKey(quote, 'feeBuyPct')),
        feeSellPct: read(spotKey(quote, 'feeSellPct')),
        quantityDecimals: read(spotKey(quote, 'quantityDecimals')),
        minOrderValue: read(spotKey(quote, 'minOrderValue')),
      }
    }
    draft = { name, type: 'crypto', spot }
    if (form.enabled.futures) {
      draft.futures = {
        makerFeePct: read(futuresKey('makerFeePct')),
        takerFeePct: read(futuresKey('takerFeePct')),
        mmrPct: read(futuresKey('mmrPct')),
        stepSize: read(futuresKey('stepSize')),
        fundingIntervalHours: read(futuresKey('fundingIntervalHours')),
      }
      // Minimal notional bersifat opsional: kolom kosong berarti tidak disimpan.
      if ((form.fields[futuresKey('minNotional')] ?? '').trim() !== '') {
        draft.futures.minNotional = read(futuresKey('minNotional'))
      }
    }
  }

  // Galat rentang dari skema. Kolom yang sudah gagal diurai dilewati agar tidak ganda.
  const failed = new Set(parseIssues.map((issue) => issue.path))
  const schemaIssues: ProfileIssue[] = []
  const check = ProfileSchema.safeParse({ ...draft, id: 'form' })
  if (!check.success) {
    for (const issue of check.error.issues) {
      const path = issue.path.map(String).join('.')
      if (!failed.has(path)) schemaIssues.push({ path, message: issue.message })
    }
  }

  const issues = [...parseIssues, ...schemaIssues]
  if (issues.length > 0) return { ok: false, issues }

  // Nama sudah dipangkas dan divalidasi skema; ambil hasilnya agar konsisten.
  const nameResult = (form.type === 'saham' ? SahamProfileSchema : CryptoProfileSchema).shape.name.parse(name)
  return { ok: true, draft: { ...draft, name: nameResult } }
}

/** Ringkasan satu baris untuk daftar profil. */
export function describeProfile(profile: Profile): string {
  if (profile.type === 'saham') {
    return `Fee beli ${formatDecimal(new D(profile.spot.feeBuyPct))}% · Fee jual ${formatDecimal(new D(profile.spot.feeSellPct))}%`
  }
  const quotes = QUOTES.filter((quote) => profile.spot[quote])
  const parts: string[] = []
  if (quotes.length > 0) parts.push(`Spot ${quotes.join(', ')}`)
  if (profile.futures) parts.push('Futures')
  return parts.length > 0 ? parts.join(' · ') : 'Belum ada konfigurasi'
}