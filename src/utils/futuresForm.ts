import type { Evaluation, RequiredField } from '@/composables/useAutoCalc'
import { checkRequiredFields } from '@/composables/useAutoCalc'
import { evaluateFutures } from '@/engine/futures/evaluate'
import { fundingIntervals } from '@/engine/futures/sizing'
import type { Direction, FuturesInput, FuturesOutcome, FuturesResult, OtherPositions } from '@/engine/futures/types'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { ValidationIssue } from '@/engine/shared/validation'
import type { CryptoProfile } from '@/types/profile'
import { formatDecimal } from '@/utils/format'
import { parseDecimalInput } from '@/utils/parse'

/*
 * Logika form Futures (PRD bagian 7.1 sampai 7.4) sebagai fungsi murni: mengurai isian mentah,
 * menerapkan validasi, memanggil engine, lalu menentukan keadaan area hasil. Komponen hanya
 * menampilkan hasilnya.
 */

export type OrderType = 'maker' | 'taker'
export type SizingMode = 'manual' | 'risk'
export type RiskUnit = 'pct' | 'usdt'

/** Interval funding bawaan bila kolom dan profil kosong (PRD bagian 7.3 Tahap 1). */
const DEFAULT_FUNDING_INTERVAL_HOURS = 8

export interface FuturesForm {
  direction: Direction
  sizingMode: SizingMode
  balance: string
  leverage: string
  /** Mode Manual. */
  margin: string
  /** Mode Manajemen Risiko: nilai batas rugi dan satuannya. */
  maxLoss: string
  maxLossUnit: RiskUnit
  entry: string
  stopLoss: string
  takeProfit: string
  /** Jenis order Entry dan TP. SL selalu Taker. */
  entryOrder: OrderType
  takeProfitOrder: OrderType
  /** Parameter exchange. Kosong berarti mengikuti profil aktif. */
  feeMaker: string
  feeTaker: string
  mmr: string
  stepSize: string
  fundingInterval: string
  minNotional: string
  /** Panel lanjutan: kosong berarti funding tidak dihitung. */
  fundingRate: string
  holdHours: string
  /** Panel posisi lain. */
  otherMargin: string
  otherLoss: string
}

export function createFuturesForm(): FuturesForm {
  return {
    direction: 'long',
    sizingMode: 'manual',
    balance: '',
    leverage: '',
    margin: '',
    maxLoss: '',
    maxLossUnit: 'pct',
    entry: '',
    stopLoss: '',
    takeProfit: '',
    entryOrder: 'maker',
    takeProfitOrder: 'maker',
    feeMaker: '',
    feeTaker: '',
    mmr: '',
    stepSize: '',
    fundingInterval: '',
    minNotional: '',
    fundingRate: '',
    holdHours: '',
    otherMargin: '',
    otherLoss: '',
  }
}

export interface FuturesDefaults {
  profileName: string | null
  feeMakerPct: Dec | null
  feeTakerPct: Dec | null
  mmrPct: Dec | null
  stepSize: Dec | null
  fundingIntervalHours: Dec | null
  minNotional: Dec | null
  /** True bila profil crypto aktif tidak memiliki konfigurasi futures. */
  missingFutures: boolean
}

export function resolveFuturesDefaults(profile: CryptoProfile | null): FuturesDefaults {
  const none: FuturesDefaults = {
    profileName: null,
    feeMakerPct: null,
    feeTakerPct: null,
    mmrPct: null,
    stepSize: null,
    fundingIntervalHours: null,
    minNotional: null,
    missingFutures: false,
  }
  if (!profile) return none
  const config = profile.futures
  if (!config) return { ...none, profileName: profile.name, missingFutures: true }
  return {
    profileName: profile.name,
    feeMakerPct: new D(config.makerFeePct),
    feeTakerPct: new D(config.takerFeePct),
    mmrPct: new D(config.mmrPct),
    stepSize: new D(config.stepSize),
    fundingIntervalHours: new D(config.fundingIntervalHours),
    minNotional: config.minNotional === undefined ? null : new D(config.minNotional),
    missingFutures: false,
  }
}

export interface MaxLossInfo {
  usdt: Dec
  /** Dasar persentase: Saldo Tersedia, atau Saldo Dompet Total bila panel posisi lain terisi (CP-7). */
  base: Dec
  baseIsTotal: boolean
}

export interface FuturesAnalysis {
  defaults: FuturesDefaults
  required: RequiredField[]
  /** Galat dan peringatan per kolom, termasuk yang berasal dari engine. */
  issues: ValidationIssue[]
  inputs: FuturesInput | null
  outcome: FuturesOutcome | null
  /** True bila funding rate dan durasi tahan sama-sama terisi. */
  fundingActive: boolean
  /** Ringkasan untuk header panel lanjutan, tetap tampil saat panel dilipat (CP-6). */
  advancedSummary: string
  otherSummary: string
  maxLoss: MaxLossInfo | null
}

export interface FuturesFormResult {
  input: FuturesInput
  result: FuturesResult
  fundingActive: boolean
  maxLoss: MaxLossInfo | null
}

export function analyzeFuturesForm(form: FuturesForm, profile: CryptoProfile | null): FuturesAnalysis {
  const defaults = resolveFuturesDefaults(profile)
  const direction: Direction = form.direction === 'short' ? 'short' : 'long'
  const sizingMode: SizingMode = form.sizingMode === 'risk' ? 'risk' : 'manual'
  const long = direction === 'long'

  const issues: ValidationIssue[] = []
  const required: RequiredField[] = []
  const error = (field: string, message: string) => issues.push({ field, severity: 'error', message })
  const okValue = (parsed: ReturnType<typeof parseDecimalInput>): Dec | null => (parsed.status === 'ok' ? parsed.value : null)

  // Saldo dan leverage.
  const balanceParsed = parseDecimalInput(form.balance)
  required.push({ label: 'Saldo Tersedia', parsed: balanceParsed })
  const balance = okValue(balanceParsed)
  if (balance && !balance.gt(0)) error('balance', 'Saldo Tersedia harus lebih besar dari 0.')

  const leverageParsed = parseDecimalInput(form.leverage)
  required.push({ label: 'Leverage', parsed: leverageParsed })
  const leverage = okValue(leverageParsed)
  if (leverage && !leverage.gt(0)) error('leverage', 'Leverage harus lebih besar dari 0.')
  else if (leverage && leverage.lt(1)) error('leverage', 'Leverage minimal 1x.')

  // Panel posisi lain: aktif bila salah satu kolom terisi, kolom kosong dianggap 0.
  const otherMarginParsed = parseDecimalInput(form.otherMargin)
  const otherLossParsed = parseDecimalInput(form.otherLoss)
  const otherActive = otherMarginParsed.status !== 'empty' || otherLossParsed.status !== 'empty'
  let otherPositions: OtherPositions | null = null
  if (otherActive) {
    const read = (field: string, label: string, parsed: ReturnType<typeof parseDecimalInput>): Dec | null => {
      if (parsed.status === 'empty') return new D(0)
      if (parsed.status === 'invalid') {
        error(field, `${label}: ${parsed.message}`)
        return null
      }
      if (parsed.value.isNegative()) {
        error(field, `${label} tidak boleh negatif.`)
        return null
      }
      return parsed.value
    }
    const margin = read('otherMargin', 'Margin posisi lain', otherMarginParsed)
    const loss = read('otherLoss', 'Rugi posisi lain', otherLossParsed)
    if (margin && loss) otherPositions = { margin, lossIfStopped: loss }
  }

  // Ukuran: Manual atau Manajemen Risiko.
  let marginValue: Dec | null = null
  let maxLossUsdt: Dec | null = null
  let maxLossInfo: MaxLossInfo | null = null
  if (sizingMode === 'manual') {
    const parsed = parseDecimalInput(form.margin)
    required.push({ label: 'Margin Awal', parsed })
    marginValue = okValue(parsed)
    if (marginValue && !marginValue.gt(0)) error('margin', 'Margin Awal harus lebih besar dari 0.')
    else if (marginValue && balance && balance.gt(0) && marginValue.gt(balance)) {
      error(
        'margin',
        `Margin Awal melebihi Saldo Tersedia. Kurangi margin hingga maksimum ${formatDecimal(balance)} USDT.`,
      )
    }
  } else {
    const parsed = parseDecimalInput(form.maxLoss)
    required.push({ label: 'Batas Rugi', parsed })
    const value = okValue(parsed)
    if (value) {
      const unit: RiskUnit = form.maxLossUnit === 'usdt' ? 'usdt' : 'pct'
      if (!value.gt(0)) error('maxLoss', 'Batas Rugi harus lebih besar dari 0.')
      else if (unit === 'pct' && value.gt(100)) error('maxLoss', 'Batas Rugi tidak boleh lebih dari 100% saldo.')
      else if (unit === 'usdt') maxLossUsdt = value
      else if (balance && balance.gt(0)) {
        // CP-7: persen mengacu pada Saldo Dompet Total bila panel posisi lain terisi.
        const base = otherPositions ? balance.plus(otherPositions.margin) : balance
        maxLossUsdt = base.times(value).div(100)
        maxLossInfo = { usdt: maxLossUsdt, base, baseIsTotal: otherPositions !== null }
      }
      if (unit === 'usdt' && maxLossUsdt) {
        maxLossInfo = { usdt: maxLossUsdt, base: balance ?? new D(0), baseIsTotal: false }
      }
    }
  }

  // Harga dan urutannya sesuai arah.
  const priceField = (field: 'entry' | 'stopLoss' | 'takeProfit', label: string) => {
    const parsed = parseDecimalInput(form[field])
    required.push({ label, parsed })
    const value = okValue(parsed)
    if (value && !value.gt(0)) error(field, `${label} harus lebih besar dari 0.`)
    return value && value.gt(0) ? value : null
  }
  const entry = priceField('entry', 'Harga Entry')
  const stopLoss = priceField('stopLoss', 'Stop Loss')
  const takeProfit = priceField('takeProfit', 'Take Profit')
  const side = long ? 'Long' : 'Short'
  if (entry && stopLoss && (long ? !stopLoss.lt(entry) : !stopLoss.gt(entry))) {
    error('stopLoss', `Stop Loss harus lebih ${long ? 'rendah' : 'tinggi'} dari harga entry untuk posisi ${side}.`)
  }
  if (entry && takeProfit && (long ? !takeProfit.gt(entry) : !takeProfit.lt(entry))) {
    error('takeProfit', `Take Profit harus lebih ${long ? 'tinggi' : 'rendah'} dari harga entry untuk posisi ${side}.`)
  }

  // Parameter exchange: kosong berarti mengikuti profil; tanpa profil, wajib diisi.
  const param = (
    field: 'feeMaker' | 'feeTaker' | 'mmr' | 'stepSize',
    label: string,
    fallback: Dec | null,
    check: (value: Dec) => string | null,
  ): Dec | null => {
    const parsed = parseDecimalInput(form[field])
    if (parsed.status === 'empty' && fallback) return fallback
    required.push({ label, parsed })
    const value = okValue(parsed)
    if (value) {
      const problem = check(value)
      if (problem) error(field, problem)
    }
    return value
  }
  const percent = (label: string) => (value: Dec) =>
    value.isNegative() ? `${label} tidak boleh negatif.` : value.gt(100) ? `${label} tidak boleh lebih dari 100.` : null
  const feeMaker = param('feeMaker', 'Fee Maker', defaults.feeMakerPct, percent('Fee Maker'))
  const feeTaker = param('feeTaker', 'Fee Taker', defaults.feeTakerPct, percent('Fee Taker'))
  const mmr = param('mmr', 'MMR', defaults.mmrPct, percent('MMR'))
  const stepSize = param('stepSize', 'Step Size', defaults.stepSize, (value) =>
    value.gt(0) ? null : 'Step Size harus lebih besar dari 0.',
  )
  // CP-20: penyebut rumus likuidasi harus positif.
  if (mmr && feeTaker && !mmr.plus(feeTaker).lt(100)) {
    error('mmr', 'MMR ditambah Fee Taker harus kurang dari 100%.')
  }

  // Interval funding dan minimal notional bersifat opsional.
  let intervalHours = defaults.fundingIntervalHours ?? new D(DEFAULT_FUNDING_INTERVAL_HOURS)
  const intervalParsed = parseDecimalInput(form.fundingInterval)
  if (intervalParsed.status === 'invalid') error('fundingInterval', intervalParsed.message)
  else if (intervalParsed.status === 'ok') {
    if (intervalParsed.value.gt(0)) intervalHours = intervalParsed.value
    else error('fundingInterval', 'Interval funding harus lebih besar dari 0.')
  }

  let minNotional = defaults.minNotional
  const minNotionalParsed = parseDecimalInput(form.minNotional)
  if (minNotionalParsed.status === 'invalid') error('minNotional', minNotionalParsed.message)
  else if (minNotionalParsed.status === 'ok') {
    if (minNotionalParsed.value.isNegative()) error('minNotional', 'Minimal notional tidak boleh negatif.')
    else minNotional = minNotionalParsed.value
  }

  // Panel lanjutan: funding rate dan durasi tahan. Kosong berarti funding tidak dihitung.
  const rateParsed = parseDecimalInput(form.fundingRate)
  const hoursParsed = parseDecimalInput(form.holdHours)
  let fundingRate: Dec | null = null
  if (rateParsed.status === 'invalid') error('fundingRate', rateParsed.message)
  else if (rateParsed.status === 'ok') {
    if (rateParsed.value.abs().gt(100)) error('fundingRate', 'Funding Rate harus di antara -100% dan 100%.')
    else fundingRate = rateParsed.value
  }
  let holdHours: Dec | null = null
  if (hoursParsed.status === 'invalid') error('holdHours', hoursParsed.message)
  else if (hoursParsed.status === 'ok') {
    if (hoursParsed.value.isNegative()) error('holdHours', 'Durasi tahan tidak boleh negatif.')
    else holdHours = hoursParsed.value
  }
  const fundingActive = fundingRate !== null && holdHours !== null
  const intervals = fundingActive ? fundingIntervals(holdHours!, intervalHours) : new D(0)

  let advancedSummary = 'Tidak dihitung'
  if (fundingActive) advancedSummary = `Funding ${formatDecimal(fundingRate!)}% x ${intervals.toString()}`
  else if (rateParsed.status !== 'empty' || hoursParsed.status !== 'empty') {
    advancedSummary = 'Belum lengkap: isi funding rate dan durasi tahan'
  }
  const otherSummary = otherPositions
    ? `Margin ${formatDecimal(otherPositions.margin)} USDT, rugi ${formatDecimal(otherPositions.lossIfStopped)} USDT`
    : 'Kosong'

  // Susun masukan engine bila semua kolom wajib valid dan tidak ada galat.
  let inputs: FuturesInput | null = null
  let outcome: FuturesOutcome | null = null
  const allRequiredOk = required.every((field) => field.parsed.status === 'ok')
  const hasError = issues.some((issue) => issue.severity === 'error')
  if (allRequiredOk && !hasError && balance && leverage && entry && stopLoss && takeProfit && feeMaker && feeTaker && mmr && stepSize) {
    const rate = (type: OrderType) => (type === 'maker' ? feeMaker : feeTaker)
    const sizing =
      sizingMode === 'manual' ? (marginValue ? ({ mode: 'manual', margin: marginValue } as const) : null) : maxLossUsdt ? ({ mode: 'risk', maxLoss: maxLossUsdt } as const) : null
    if (sizing) {
      inputs = {
        direction,
        balance,
        leverage,
        sizing,
        entry,
        stopLoss,
        takeProfit,
        entryFeePct: rate(form.entryOrder === 'taker' ? 'taker' : 'maker'),
        takeProfitFeePct: rate(form.takeProfitOrder === 'taker' ? 'taker' : 'maker'),
        stopLossFeePct: feeTaker,
        mmrPct: mmr,
        stepSize,
        fundingRatePct: fundingRate ?? new D(0),
        fundingIntervals: intervals,
        minNotional,
        otherPositions,
      }
      outcome = evaluateFutures(inputs)
      for (const issue of outcome.issues) {
        if (!issues.some((existing) => existing.field === issue.field && existing.message === issue.message)) {
          issues.push(issue)
        }
      }
    }
  }

  return { defaults, required, issues, inputs, outcome, fundingActive, advancedSummary, otherSummary, maxLoss: maxLossInfo }
}

/**
 * Menentukan keadaan area hasil. Kolom wajib yang belum lengkap didahulukan, lalu galat
 * (termasuk galat dari engine), lalu hasil lengkap. Hasil parsial tidak pernah dikembalikan.
 */
export function evaluateFuturesForm(analysis: FuturesAnalysis): Evaluation<FuturesFormResult> {
  const early = checkRequiredFields(analysis.required)
  if (early) return early

  const errors = analysis.issues.filter((issue) => issue.severity === 'error')
  if (errors.length > 0) return { status: 'invalid', issues: errors }

  const result = analysis.outcome?.result
  if (!analysis.inputs || !result) return { status: 'empty' }

  return {
    status: 'complete',
    result: { input: analysis.inputs, result, fundingActive: analysis.fundingActive, maxLoss: analysis.maxLoss },
    warnings: analysis.issues.filter((issue) => issue.severity === 'warning'),
  }
}