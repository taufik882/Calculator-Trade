import type { Evaluation, RequiredField } from '@/composables/useAutoCalc'
import { checkRequiredFields } from '@/composables/useAutoCalc'
import { computeAverage } from '@/engine/average/average'
import type { AverageInput, AverageResult } from '@/engine/average/average'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { ValidationIssue } from '@/engine/shared/validation'
import { SAHAM_LOT_SIZE, cryptoUnitStep } from '@/engine/spot/execution'
import type { Quote } from '@/types/profile'
import { formatDecimal, formatMoney } from '@/utils/format'
import type { Currency } from '@/utils/format'
import { parseDecimalInput } from '@/utils/parse'
import { resolveProfileDefaults, tickIssue } from '@/utils/spotCepat'
import type { ProfileDefaults, SpotContext } from '@/utils/spotCepat'

/*
 * Logika form Average Posisi (PRD bagian 6) sebagai fungsi murni. Saham memakai lot (1 lot = 100
 * lembar), crypto memakai koin. Fee dan aturan exchange kosong berarti mengikuti profil aktif.
 */

export type AddMode = 'funds' | 'units'

/** Presisi desimal koin bawaan bila profil tidak menyediakannya (PRD bagian 5.1). */
const DEFAULT_QUANTITY_DECIMALS = 6
const MIN_PRICE_DECIMALS = 2
const MAX_PRICE_DECIMALS = 8

export interface AverageForm {
  quote: Quote
  /** Posisi lama: lot pada saham, koin pada crypto. */
  oldUnits: string
  /** Harga rata-rata beli lama, belum termasuk fee. */
  oldPrice: string
  addPrice: string
  addMode: AddMode
  addFunds: string
  addUnits: string
  feeBuy: string
  feeSell: string
  quantityDecimals: string
  minOrder: string
}

export function createAverageForm(): AverageForm {
  return {
    quote: 'IDR',
    oldUnits: '',
    oldPrice: '',
    addPrice: '',
    addMode: 'funds',
    addFunds: '',
    addUnits: '',
    feeBuy: '',
    feeSell: '',
    quantityDecimals: '',
    minOrder: '',
  }
}

export interface AverageAnalysis {
  currency: Currency
  defaults: ProfileDefaults
  required: RequiredField[]
  /** Galat dan peringatan per kolom, termasuk peringatan hasil (minimal lot atau minimal order). */
  issues: ValidationIssue[]
  inputs: AverageInput | null
  result: AverageResult | null
  unitLabel: 'Lot' | 'Koin'
  /** Jumlah desimal untuk menampilkan unit (0 untuk lot, presisi koin untuk crypto). */
  unitDecimals: number
  priceDecimals: number
}

export interface AverageFormResult {
  input: AverageInput
  result: AverageResult
  currency: Currency
  unitLabel: 'Lot' | 'Koin'
  unitDecimals: number
  priceDecimals: number
  oldLots: Dec
}

export function analyzeAverageForm(form: AverageForm, context: SpotContext): AverageAnalysis {
  const isSaham = context.mode === 'saham'
  const quote: Quote = form.quote === 'USDT' ? 'USDT' : 'IDR'
  const currency: Currency = isSaham ? 'IDR' : quote
  const defaults = resolveProfileDefaults(context, quote)
  const unitName = isSaham ? 'lot' : 'koin'

  const issues: ValidationIssue[] = []
  const required: RequiredField[] = []
  const error = (field: string, message: string) => issues.push({ field, severity: 'error', message })
  const warn = (field: string, message: string) => issues.push({ field, severity: 'warning', message })

  // Presisi koin dan minimal order (crypto) menentukan satuan unit.
  let quantityDecimals: number | null = null
  let minOrderValue: Dec | null = null
  if (!isSaham) {
    const decimals = parseDecimalInput(form.quantityDecimals)
    if (decimals.status === 'empty') quantityDecimals = defaults.quantityDecimals ?? DEFAULT_QUANTITY_DECIMALS
    else if (decimals.status === 'ok') {
      if (!decimals.value.isInteger() || decimals.value.lt(0) || decimals.value.gt(18)) {
        error('quantityDecimals', 'Presisi desimal koin harus bilangan bulat 0 sampai 18.')
      } else quantityDecimals = decimals.value.toNumber()
    } else error('quantityDecimals', decimals.message)

    const minOrder = parseDecimalInput(form.minOrder)
    if (minOrder.status === 'empty') minOrderValue = defaults.minOrderValue
    else if (minOrder.status === 'ok') {
      if (minOrder.value.isNegative()) error('minOrder', 'Minimal order tidak boleh negatif.')
      else minOrderValue = minOrder.value
    } else error('minOrder', minOrder.message)
  }
  const unitStep = isSaham ? SAHAM_LOT_SIZE : cryptoUnitStep(quantityDecimals ?? DEFAULT_QUANTITY_DECIMALS)
  const unitLabel = isSaham ? 'Lot' : 'Koin'

  // Posisi lama.
  const oldUnitsLabel = `Posisi Lama (${unitName})`
  const oldUnitsParsed = parseDecimalInput(form.oldUnits)
  required.push({ label: oldUnitsLabel, parsed: oldUnitsParsed })
  const oldUnitsInput = oldUnitsParsed.status === 'ok' ? oldUnitsParsed.value : null
  if (oldUnitsInput && !oldUnitsInput.gt(0)) error('oldUnits', `${oldUnitsLabel} harus lebih besar dari 0.`)
  else if (oldUnitsInput && isSaham && !oldUnitsInput.isInteger()) error('oldUnits', `${oldUnitsLabel} harus bilangan bulat.`)

  const oldPriceParsed = parseDecimalInput(form.oldPrice)
  required.push({ label: 'Harga Rata-Rata Lama', parsed: oldPriceParsed })
  const oldPrice = oldPriceParsed.status === 'ok' ? oldPriceParsed.value : null
  if (oldPrice && !oldPrice.gt(0)) error('oldPrice', 'Harga Rata-Rata Lama harus lebih besar dari 0.')
  else if (oldPrice && isSaham && /^\d{1,3}[.,]\d{3}$/.test(form.oldPrice.trim())) {
    // Harga rata-rata boleh desimal, tetapi pola ribuan ("1.426") hampir pasti salah ketik.
    warn(
      'oldPrice',
      `Harga Rata-Rata Lama terbaca ${formatDecimal(oldPrice)}. Bila maksud Anda ${form.oldPrice.trim().replace(/[.,]/, '')}, tulis tanpa pemisah ribuan.`,
    )
  }

  // Entry tambahan.
  const addPriceParsed = parseDecimalInput(form.addPrice)
  required.push({ label: 'Harga Entry Tambahan', parsed: addPriceParsed })
  const addPriceRaw = addPriceParsed.status === 'ok' ? addPriceParsed.value : null
  if (addPriceRaw && !addPriceRaw.gt(0)) error('addPrice', 'Harga Entry Tambahan harus lebih besar dari 0.')
  let addPrice: Dec | null = addPriceRaw && addPriceRaw.gt(0) ? addPriceRaw : null
  if (isSaham && addPrice) {
    const tick = tickIssue('addPrice', 'Harga Entry Tambahan', form.addPrice, addPrice)
    if (tick) issues.push(tick)
    if (tick?.severity === 'error') addPrice = null
  }

  const addMode: AddMode = form.addMode === 'units' ? 'units' : 'funds'
  let addInput: AverageInput['add'] | null = null
  if (addMode === 'funds') {
    const parsed = parseDecimalInput(form.addFunds)
    required.push({ label: 'Dana Tambahan', parsed })
    if (parsed.status === 'ok') {
      if (!parsed.value.gt(0)) error('addFunds', 'Dana Tambahan harus lebih besar dari 0.')
      else addInput = { mode: 'funds', funds: parsed.value }
    }
  } else {
    const label = `Jumlah Tambahan (${unitName})`
    const parsed = parseDecimalInput(form.addUnits)
    required.push({ label, parsed })
    if (parsed.status === 'ok') {
      if (!parsed.value.gt(0)) error('addUnits', `${label} harus lebih besar dari 0.`)
      else if (isSaham && !parsed.value.isInteger()) error('addUnits', `${label} harus bilangan bulat.`)
      else if (!isSaham && !parsed.value.mod(unitStep).isZero()) {
        error('addUnits', `${label} melebihi presisi koin (${quantityDecimals ?? DEFAULT_QUANTITY_DECIMALS} desimal).`)
      } else addInput = { mode: 'units', units: isSaham ? parsed.value.times(SAHAM_LOT_SIZE) : parsed.value }
    }
  }

  // Fee: kosong berarti mengikuti profil; tanpa profil, wajib diisi.
  const feeField = (key: 'feeBuy' | 'feeSell', label: string, fallback: Dec | null, strict: boolean): Dec | null => {
    const parsed = parseDecimalInput(form[key])
    if (parsed.status === 'empty' && fallback) return fallback
    required.push({ label, parsed })
    if (parsed.status !== 'ok') return null
    if (parsed.value.isNegative()) error(key, `${label} tidak boleh negatif.`)
    else if (strict ? !parsed.value.lt(100) : parsed.value.gt(100)) {
      error(key, strict ? `${label} harus kurang dari 100.` : `${label} tidak boleh lebih dari 100.`)
    }
    return parsed.value
  }
  const feeBuyPct = feeField('feeBuy', 'Fee Beli', defaults.feeBuyPct, false)
  // Fee jual 100% membuat penyebut harga impas nol.
  const feeSellPct = feeField('feeSell', 'Fee Jual', defaults.feeSellPct, true)

  const priceDecimals = Math.min(
    MAX_PRICE_DECIMALS,
    Math.max(MIN_PRICE_DECIMALS, oldPrice?.decimalPlaces() ?? 0, addPriceRaw?.decimalPlaces() ?? 0),
  )

  let inputs: AverageInput | null = null
  let result: AverageResult | null = null
  const allRequiredOk = required.every((field) => field.parsed.status === 'ok')
  const hasError = issues.some((issue) => issue.severity === 'error')
  if (allRequiredOk && !hasError && oldUnitsInput && oldPrice && addPrice && addInput && feeBuyPct && feeSellPct) {
    inputs = {
      oldUnits: isSaham ? oldUnitsInput.times(SAHAM_LOT_SIZE) : oldUnitsInput,
      oldAveragePrice: oldPrice,
      addPrice,
      add: addInput,
      unitStep,
      feeBuyPct,
      feeSellPct,
    }
    result = computeAverage(inputs)

    // Peringatan hasil: dana tidak cukup untuk satu lot, atau nilai beli di bawah minimal order.
    const field = addMode === 'funds' ? 'addFunds' : 'addUnits'
    if (isSaham && addMode === 'funds' && result.addUnits.isZero()) {
      warn(field, 'Di Bawah Minimal Lot: dana tidak cukup untuk membeli satu lot pada harga ini.')
    } else if (!isSaham && minOrderValue && minOrderValue.gt(0) && result.addPurchaseValue.lt(minOrderValue)) {
      warn(
        field,
        `Di Bawah Minimal Order: nilai beli ${formatMoney(result.addPurchaseValue, currency)} kurang dari minimal order ${formatMoney(minOrderValue, currency)}.`,
      )
    }
  }

  return {
    currency,
    defaults,
    required,
    issues,
    inputs,
    result,
    unitLabel,
    unitDecimals: isSaham ? 0 : (quantityDecimals ?? DEFAULT_QUANTITY_DECIMALS),
    priceDecimals,
  }
}

/** Menentukan keadaan area hasil: kosong, belum lengkap, galat, atau hasil lengkap. */
export function evaluateAverageForm(analysis: AverageAnalysis): Evaluation<AverageFormResult> {
  const early = checkRequiredFields(analysis.required)
  if (early) return early

  const errors = analysis.issues.filter((issue) => issue.severity === 'error')
  if (errors.length > 0) return { status: 'invalid', issues: errors }
  if (!analysis.inputs || !analysis.result) return { status: 'empty' }

  return {
    status: 'complete',
    result: {
      input: analysis.inputs,
      result: analysis.result,
      currency: analysis.currency,
      unitLabel: analysis.unitLabel,
      unitDecimals: analysis.unitDecimals,
      priceDecimals: analysis.priceDecimals,
      oldLots: analysis.inputs.oldUnits.div(analysis.unitLabel === 'Lot' ? SAHAM_LOT_SIZE : new D(1)),
    },
    warnings: analysis.issues.filter((issue) => issue.severity === 'warning'),
  }
}