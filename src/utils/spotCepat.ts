import type { Evaluation, RequiredField } from '@/composables/useAutoCalc'
import { checkRequiredFields } from '@/composables/useAutoCalc'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { ValidationIssue } from '@/engine/shared/validation'
import { SAHAM_LOT_SIZE, cryptoUnitStep } from '@/engine/spot/execution'
import type { WarningRule } from '@/engine/spot/execution'
import { getFraksi, isValidTick } from '@/engine/spot/fraksi'
import { defaultTakeProfitSplits } from '@/engine/spot/risk'
import { evaluatePlan } from '@/engine/spot/scenario'
import type { PlanResult } from '@/engine/spot/scenario'
import { equalRiskWeights, fixWeights, pyramidWeights } from '@/engine/spot/weights'
import type { Profile, ProfileType, Quote } from '@/types/profile'
import { formatDecimal } from '@/utils/format'
import type { Currency } from '@/utils/format'
import { parseDecimalInput } from '@/utils/parse'

/*
 * Logika form Spot Cepat (PRD bagian 5.1, 5.2, 5.4) sebagai fungsi murni: mengurai isian
 * mentah, menerapkan validasi, lalu memanggil engine spot. Komponen hanya menampilkan
 * hasilnya. Urutan input bebas; level entry diurutkan menurun dan TP menaik di dalam
 * fungsi ini, bukan pada isian (CP-2).
 */

export type SpotMethod = 'fix' | 'pyramid' | 'equalRisk'

export const SPOT_METHOD_OPTIONS: { value: SpotMethod; label: string }[] = [
  { value: 'equalRisk', label: 'Equal Risk' },
  { value: 'fix', label: 'Fix' },
  { value: 'pyramid', label: 'Pyramid' },
]

/** Batas jumlah baris level pada UI (bukan batas PRD). */
export const SPOT_MAX_LEVELS = 10

/** Presisi desimal koin bawaan awal bila profil tidak menyediakannya (PRD bagian 5.1). */
const DEFAULT_QUANTITY_DECIMALS = 6

export interface SpotForm {
  quote: Quote
  method: SpotMethod
  capital: string
  stopLoss: string
  /** Kosong berarti mengikuti profil aktif. */
  feeBuy: string
  feeSell: string
  quantityDecimals: string
  minOrder: string
  entries: string[]
  takeProfits: string[]
  /** Persentase jual per TP, sejajar dengan takeProfits. Kosong semua berarti bawaan. */
  tpSplits: string[]
}

export function createSpotForm(): SpotForm {
  return {
    quote: 'IDR',
    method: 'equalRisk',
    capital: '',
    stopLoss: '',
    feeBuy: '',
    feeSell: '',
    quantityDecimals: '',
    minOrder: '',
    entries: [''],
    takeProfits: [''],
    tpSplits: [''],
  }
}

export interface SpotContext {
  mode: ProfileType
  /** Profil aktif untuk mode ini, atau null bila tidak ada. */
  profile: Profile | null
}

export interface ProfileDefaults {
  profileName: string | null
  feeBuyPct: Dec | null
  feeSellPct: Dec | null
  quantityDecimals: number | null
  minOrderValue: Dec | null
  /** True bila profil crypto aktif tidak memiliki konfigurasi spot untuk kuotasi terpilih. */
  missingQuote: boolean
}

export function resolveProfileDefaults(context: SpotContext, quote: Quote): ProfileDefaults {
  const none: ProfileDefaults = {
    profileName: null,
    feeBuyPct: null,
    feeSellPct: null,
    quantityDecimals: null,
    minOrderValue: null,
    missingQuote: false,
  }
  const profile = context.profile
  if (!profile || profile.type !== context.mode) return none

  if (profile.type === 'saham') {
    return {
      ...none,
      profileName: profile.name,
      feeBuyPct: new D(profile.spot.feeBuyPct),
      feeSellPct: new D(profile.spot.feeSellPct),
    }
  }
  const config = profile.spot[quote]
  if (!config) return { ...none, profileName: profile.name, missingQuote: true }
  return {
    profileName: profile.name,
    feeBuyPct: new D(config.feeBuyPct),
    feeSellPct: new D(config.feeSellPct),
    quantityDecimals: config.quantityDecimals,
    minOrderValue: new D(config.minOrderValue),
    missingQuote: false,
  }
}

export interface SpotInputs {
  mode: ProfileType
  currency: Currency
  unitLabel: 'Lot' | 'Koin'
  method: SpotMethod
  capital: Dec
  stopLoss: Dec
  feeBuyPct: Dec
  feeSellPct: Dec
  /** Presisi desimal koin yang dipakai; null pada saham. */
  quantityDecimals: number | null
  minOrderValue: Dec | null
  /** Terurut menurun: indeks 0 adalah E_1 (tertinggi). */
  entries: Dec[]
  /** Terurut menaik, beserta pecahan jualnya. */
  takeProfits: Dec[]
  splits: Dec[]
  usedDefaultSplits: boolean
}

export interface SpotAnalysis {
  currency: Currency
  defaults: ProfileDefaults
  /** Kolom wajib untuk menentukan keadaan kosong atau belum lengkap. */
  required: RequiredField[]
  /** Galat dan peringatan per kolom. `field` memakai kunci seperti "entry.0". */
  issues: ValidationIssue[]
  /** Terisi bila semua kolom wajib valid dan tidak ada galat. */
  inputs: SpotInputs | null
  /** True bila pembagian jual TP dikosongkan sehingga memakai bawaan. */
  splitsAreDefault: boolean
}

export interface SpotCepatResult {
  inputs: SpotInputs
  plan: PlanResult
}

export function tickIssue(field: string, label: string, text: string, value: Dec): ValidationIssue | null {
  if (!value.gt(0)) return null // sudah ditangani aturan "lebih besar dari 0"
  if (!value.isInteger()) {
    const trimmed = text.trim()
    const suggestion = /^\d{1,3}[.,]\d{3}$/.test(trimmed)
      ? ` Apakah maksud Anda ${trimmed.replace(/[.,]/, '')}? Tulis tanpa pemisah ribuan.`
      : ''
    return {
      field,
      severity: 'error',
      message: `${label} terbaca ${formatDecimal(value)}. Harga saham harus bilangan bulat.${suggestion}`,
    }
  }
  if (!isValidTick(value)) {
    return {
      field,
      severity: 'warning',
      message: `${label} bukan kelipatan fraksi BEI (Rp${getFraksi(value).toString()} pada rentang harga ini).`,
    }
  }
  return null
}

export function analyzeSpotForm(form: SpotForm, context: SpotContext): SpotAnalysis {
  const isSaham = context.mode === 'saham'
  const quote: Quote = form.quote === 'USDT' ? 'USDT' : 'IDR'
  const method: SpotMethod = SPOT_METHOD_OPTIONS.find((option) => option.value === form.method)?.value ?? 'equalRisk'
  const currency: Currency = isSaham ? 'IDR' : quote
  const defaults = resolveProfileDefaults(context, quote)

  const issues: ValidationIssue[] = []
  const required: RequiredField[] = []
  const error = (field: string, message: string) => issues.push({ field, severity: 'error', message })
  const addIssue = (issue: ValidationIssue | null) => {
    if (issue) issues.push(issue)
  }

  // Modal dan stop loss.
  const capital = parseDecimalInput(form.capital)
  required.push({ label: 'Modal Alokasi', parsed: capital })
  if (capital.status === 'ok' && !capital.value.gt(0)) {
    error('capital', 'Modal Alokasi harus lebih besar dari 0.')
  }

  const stopLoss = parseDecimalInput(form.stopLoss)
  required.push({ label: 'Stop Loss', parsed: stopLoss })
  const slValue = stopLoss.status === 'ok' ? stopLoss.value : null
  if (slValue && !slValue.gt(0)) error('stopLoss', 'Stop Loss harus lebih besar dari 0.')
  if (isSaham && slValue) addIssue(tickIssue('stopLoss', 'Stop Loss', form.stopLoss, slValue))
  // Harga saham yang terbaca desimal (mis. "900.5") kemungkinan salah ketik, sehingga tidak
  // dipakai sebagai pembanding agar pesan saran tidak tertutup pesan perbandingan yang menyesatkan.
  const slReliable = !(isSaham && slValue && slValue.gt(0) && !slValue.isInteger())

  // Fee: kosong berarti mengikuti profil aktif; tanpa profil, wajib diisi.
  const feeField = (key: 'feeBuy' | 'feeSell', label: string, fallback: Dec | null): Dec | null => {
    const parsed = parseDecimalInput(form[key])
    if (parsed.status === 'empty' && fallback) return fallback
    required.push({ label, parsed })
    if (parsed.status !== 'ok') return null
    if (parsed.value.isNegative()) error(key, `${label} tidak boleh negatif.`)
    else if (parsed.value.gt(100)) error(key, `${label} tidak boleh lebih dari 100.`)
    return parsed.value
  }
  const feeBuyPct = feeField('feeBuy', 'Fee Beli', defaults.feeBuyPct)
  const feeSellPct = feeField('feeSell', 'Fee Jual', defaults.feeSellPct)

  // Presisi koin dan minimal order (crypto).
  let quantityDecimals: number | null = null
  let minOrderValue: Dec | null = null
  if (!isSaham) {
    const decimals = parseDecimalInput(form.quantityDecimals)
    if (decimals.status === 'empty') {
      quantityDecimals = defaults.quantityDecimals ?? DEFAULT_QUANTITY_DECIMALS
    } else if (decimals.status === 'ok') {
      if (!decimals.value.isInteger() || decimals.value.lt(0) || decimals.value.gt(18)) {
        error('quantityDecimals', 'Presisi desimal koin harus bilangan bulat 0 sampai 18.')
      } else {
        quantityDecimals = decimals.value.toNumber()
      }
    } else {
      error('quantityDecimals', decimals.message)
    }

    const minOrder = parseDecimalInput(form.minOrder)
    if (minOrder.status === 'empty') minOrderValue = defaults.minOrderValue
    else if (minOrder.status === 'ok') {
      if (minOrder.value.isNegative()) error('minOrder', 'Minimal order tidak boleh negatif.')
      else minOrderValue = minOrder.value
    } else error('minOrder', minOrder.message)
  }

  // Level entry.
  const entryParsed = form.entries.map((text) => parseDecimalInput(text))
  const entryValues: Dec[] = []
  entryParsed.forEach((parsed, index) => {
    const label = `Harga Entry ${index + 1}`
    required.push({ label, parsed })
    if (parsed.status !== 'ok') return
    if (isSaham) addIssue(tickIssue(`entry.${index}`, label, form.entries[index] ?? '', parsed.value))
    if (isSaham && parsed.value.gt(0) && !parsed.value.isInteger()) return
    entryValues.push(parsed.value)
    if (!parsed.value.gt(0)) error(`entry.${index}`, `${label} harus lebih besar dari 0.`)
    else if (slReliable && slValue && slValue.gt(0) && !parsed.value.gt(slValue)) {
      error(`entry.${index}`, `${label} harus lebih besar dari Stop Loss.`)
    }
  })
  const highestEntry = entryValues.reduce<Dec | null>((max, value) => (max === null || value.gt(max) ? value : max), null)

  // Level TP.
  const tpParsed = form.takeProfits.map((text) => parseDecimalInput(text))
  const tpValues: (Dec | null)[] = []
  tpParsed.forEach((parsed, index) => {
    const label = `Harga TP ${index + 1}`
    required.push({ label, parsed })
    if (parsed.status !== 'ok') {
      tpValues.push(null)
      return
    }
    if (isSaham) addIssue(tickIssue(`takeProfit.${index}`, label, form.takeProfits[index] ?? '', parsed.value))
    if (isSaham && parsed.value.gt(0) && !parsed.value.isInteger()) {
      tpValues.push(null)
      return
    }
    tpValues.push(parsed.value)
    if (!parsed.value.gt(0)) error(`takeProfit.${index}`, `${label} harus lebih besar dari 0.`)
    else if (highestEntry && !parsed.value.gt(highestEntry)) {
      error(`takeProfit.${index}`, `${label} harus lebih besar dari harga entry tertinggi.`)
    }
    const earlier = tpValues.slice(0, index).findIndex((other) => other?.equals(parsed.value))
    if (earlier >= 0) error(`takeProfit.${index}`, `${label} sama dengan Harga TP ${earlier + 1}.`)
  })

  // Pembagian jual TP: kosong semua berarti bawaan; bila ada yang diisi, total harus tepat 100.
  const splitParsed = form.takeProfits.map((_, index) => parseDecimalInput(form.tpSplits[index] ?? ''))
  const anySplitFilled = splitParsed.some((parsed) => parsed.status !== 'empty')
  let customSplits: Dec[] | null = null
  if (anySplitFilled) {
    let total = new D(0)
    let usable = true
    splitParsed.forEach((parsed, index) => {
      if (parsed.status === 'invalid') {
        usable = false
        error(`tpSplit.${index}`, `Pembagian jual TP ${index + 1}: ${parsed.message}`)
      } else if (parsed.status === 'ok') {
        if (parsed.value.isNegative()) {
          usable = false
          error(`tpSplit.${index}`, `Pembagian jual TP ${index + 1} tidak boleh negatif.`)
        } else total = total.plus(parsed.value)
      }
    })
    if (usable) {
      if (total.equals(100)) {
        customSplits = splitParsed.map((parsed) => (parsed.status === 'ok' ? parsed.value.div(100) : new D(0)))
      } else {
        error('tpSplits', `Total pembagian jual harus 100% (saat ini ${formatDecimal(total)}%).`)
      }
    }
  }

  // Susun masukan bila semua kolom wajib valid dan tidak ada galat.
  let inputs: SpotInputs | null = null
  const allRequiredOk = required.every((field) => field.parsed.status === 'ok')
  const hasError = issues.some((issue) => issue.severity === 'error')
  if (allRequiredOk && !hasError && slValue && feeBuyPct && feeSellPct && capital.status === 'ok') {
    const pairs = tpValues.map((price, index) => ({
      price: price as Dec,
      split: customSplits ? customSplits[index]! : null,
    }))
    pairs.sort((a, b) => a.price.cmp(b.price))
    const defaultSplits = defaultTakeProfitSplits(pairs.length)
    inputs = {
      mode: context.mode,
      currency,
      unitLabel: isSaham ? 'Lot' : 'Koin',
      method,
      capital: capital.value,
      stopLoss: slValue,
      feeBuyPct,
      feeSellPct,
      quantityDecimals,
      minOrderValue,
      entries: [...entryValues].sort((a, b) => b.cmp(a)),
      takeProfits: pairs.map((pair) => pair.price),
      splits: pairs.map((pair, index) => pair.split ?? defaultSplits[index]!),
      usedDefaultSplits: customSplits === null,
    }
  }

  return { currency, defaults, required, issues, inputs, splitsAreDefault: !anySplitFilled }
}

function buildWeights(inputs: SpotInputs): Dec[] {
  switch (inputs.method) {
    case 'fix':
      return fixWeights(inputs.entries.length)
    case 'pyramid':
      return pyramidWeights(inputs.entries.length)
    case 'equalRisk':
      // Spot Cepat tidak memakai Conviction, sehingga C_i = 1 pada semua level.
      return equalRiskWeights(inputs.entries, inputs.stopLoss)
  }
}

/**
 * Menentukan keadaan area hasil dari analisis. Kolom wajib yang belum lengkap didahulukan
 * ("Lengkapi N kolom"), lalu galat logika, lalu hasil lengkap. Hasil parsial tidak pernah
 * dikembalikan.
 */
export function evaluateSpotCepat(analysis: SpotAnalysis): Evaluation<SpotCepatResult> {
  const early = checkRequiredFields(analysis.required)
  if (early) return early

  const errors = analysis.issues.filter((issue) => issue.severity === 'error')
  if (errors.length > 0) return { status: 'invalid', issues: errors }

  const inputs = analysis.inputs
  if (!inputs) return { status: 'empty' }

  const warning: WarningRule =
    inputs.mode === 'saham' ? { kind: 'saham' } : { kind: 'crypto', minOrderValue: inputs.minOrderValue }

  const plan = evaluatePlan({
    capital: inputs.capital,
    prices: inputs.entries,
    weights: buildWeights(inputs),
    unitStep: inputs.mode === 'saham' ? SAHAM_LOT_SIZE : cryptoUnitStep(inputs.quantityDecimals ?? DEFAULT_QUANTITY_DECIMALS),
    feeBuyPct: inputs.feeBuyPct,
    warning,
    stopLoss: inputs.stopLoss,
    feeSellPct: inputs.feeSellPct,
    takeProfits: inputs.takeProfits,
    splits: inputs.splits,
  })

  return {
    status: 'complete',
    result: { inputs, plan },
    warnings: analysis.issues.filter((issue) => issue.severity === 'warning'),
  }
}