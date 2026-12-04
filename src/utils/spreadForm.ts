import type { Evaluation, RequiredField } from '@/composables/useAutoCalc'
import { checkRequiredFields } from '@/composables/useAutoCalc'
import type { Dec } from '@/engine/shared/decimal'
import { D } from '@/engine/shared/decimal'
import type { ValidationIssue } from '@/engine/shared/validation'
import { computeSpread } from '@/engine/spread/spread'
import type { SpreadInput, SpreadResult } from '@/engine/spread/spread'
import type { CryptoProfile, Quote } from '@/types/profile'
import type { Currency } from '@/utils/format'
import { parseDecimalInput } from '@/utils/parse'

/**
 * Logika form Spread (PRD bagian 8) sebagai fungsi murni. Fee bawaan diambil dari konfigurasi
 * spot profil crypto aktif pada kuotasi yang dipilih (CP-5).
 */

/** Jumlah desimal minimum dan maksimum untuk menampilkan harga dan spread. */
const MIN_PRICE_DECIMALS = 4
const MAX_PRICE_DECIMALS = 12

export interface SpreadForm {
  quote: Quote
  bid: string
  ask: string
  /** Kosong berarti mengikuti profil aktif pada kuotasi terpilih. */
  feeBuy: string
  feeSell: string
}

export function createSpreadForm(): SpreadForm {
  return { quote: 'IDR', bid: '', ask: '', feeBuy: '', feeSell: '' }
}

export interface SpreadDefaults {
  profileName: string | null
  feeBuyPct: Dec | null
  feeSellPct: Dec | null
  /** True bila profil crypto aktif tidak memiliki konfigurasi spot untuk kuotasi terpilih. */
  missingQuote: boolean
}

export function resolveSpreadDefaults(profile: CryptoProfile | null, quote: Quote): SpreadDefaults {
  const none: SpreadDefaults = { profileName: null, feeBuyPct: null, feeSellPct: null, missingQuote: false }
  if (!profile) return none
  const config = profile.spot[quote]
  if (!config) return { ...none, profileName: profile.name, missingQuote: true }
  return {
    profileName: profile.name,
    feeBuyPct: new D(config.feeBuyPct),
    feeSellPct: new D(config.feeSellPct),
    missingQuote: false,
  }
}

export interface SpreadAnalysis {
  currency: Currency
  defaults: SpreadDefaults
  required: RequiredField[]
  issues: ValidationIssue[]
  inputs: SpreadInput | null
  /** Jumlah desimal untuk menampilkan harga dan spread: mengikuti desimal terbanyak yang diketik. */
  priceDecimals: number
}

export interface SpreadFormResult {
  input: SpreadInput
  result: SpreadResult
  currency: Currency
  priceDecimals: number
}

export function analyzeSpreadForm(form: SpreadForm, profile: CryptoProfile | null): SpreadAnalysis {
  const quote: Quote = form.quote === 'USDT' ? 'USDT' : 'IDR'
  const currency: Currency = quote
  const defaults = resolveSpreadDefaults(profile, quote)

  const issues: ValidationIssue[] = []
  const required: RequiredField[] = []
  const error = (field: string, message: string) => issues.push({ field, severity: 'error', message })

  const bidParsed = parseDecimalInput(form.bid)
  required.push({ label: 'Bid', parsed: bidParsed })
  const bidRaw = bidParsed.status === 'ok' ? bidParsed.value : null
  if (bidRaw && !bidRaw.gt(0)) error('bid', 'Bid harus lebih besar dari 0.')
  const bid = bidRaw && bidRaw.gt(0) ? bidRaw : null

  const askParsed = parseDecimalInput(form.ask)
  required.push({ label: 'Ask', parsed: askParsed })
  const askRaw = askParsed.status === 'ok' ? askParsed.value : null
  if (askRaw && !askRaw.gt(0)) error('ask', 'Ask harus lebih besar dari 0.')
  const ask = askRaw && askRaw.gt(0) ? askRaw : null
  if (bid && ask && ask.lt(bid)) error('ask', 'Data pasar terbalik: Ask lebih kecil dari Bid.')

  // Fee: kosong berarti mengikuti profil; tanpa profil atau konfigurasi kuotasi, wajib diisi.
  const feeField = (key: 'feeBuy' | 'feeSell', label: string, fallback: Dec | null, max: 'lte' | 'lt'): Dec | null => {
    const parsed = parseDecimalInput(form[key])
    if (parsed.status === 'empty' && fallback) return fallback
    required.push({ label, parsed })
    if (parsed.status !== 'ok') return null
    if (parsed.value.isNegative()) error(key, `${label} tidak boleh negatif.`)
    else if (max === 'lt' ? !parsed.value.lt(100) : parsed.value.gt(100)) {
      error(key, max === 'lt' ? `${label} harus kurang dari 100.` : `${label} tidak boleh lebih dari 100.`)
    }
    return parsed.value
  }
  const feeBuyPct = feeField('feeBuy', 'Fee Beli', defaults.feeBuyPct, 'lte')
  // Fee jual 100% membuat penyebut harga impas nol, sehingga harus kurang dari 100.
  const feeSellPct = feeField('feeSell', 'Fee Jual', defaults.feeSellPct, 'lt')

  const decimals = Math.min(
    MAX_PRICE_DECIMALS,
    Math.max(MIN_PRICE_DECIMALS, bidRaw?.decimalPlaces() ?? 0, askRaw?.decimalPlaces() ?? 0),
  )

  let inputs: SpreadInput | null = null
  const allRequiredOk = required.every((field) => field.parsed.status === 'ok')
  if (allRequiredOk && !issues.some((issue) => issue.severity === 'error') && bid && ask && feeBuyPct && feeSellPct) {
    inputs = { bid, ask, feeBuyPct, feeSellPct }
  }
  return { currency, defaults, required, issues, inputs, priceDecimals: decimals }
}

/** Menentukan keadaan area hasil: kosong, belum lengkap, galat, atau hasil lengkap. */
export function evaluateSpreadForm(analysis: SpreadAnalysis): Evaluation<SpreadFormResult> {
  const early = checkRequiredFields(analysis.required)
  if (early) return early

  const errors = analysis.issues.filter((issue) => issue.severity === 'error')
  if (errors.length > 0) return { status: 'invalid', issues: errors }
  if (!analysis.inputs) return { status: 'empty' }

  return {
    status: 'complete',
    result: {
      input: analysis.inputs,
      result: computeSpread(analysis.inputs),
      currency: analysis.currency,
      priceDecimals: analysis.priceDecimals,
    },
    warnings: analysis.issues.filter((issue) => issue.severity === 'warning'),
  }
}