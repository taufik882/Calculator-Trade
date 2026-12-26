import type { Evaluation, RequiredField } from '@/composables/useAutoCalc'
import { checkRequiredFields } from '@/composables/useAutoCalc'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { ValidationIssue } from '@/engine/shared/validation'
import { analyzeSpot } from '@/engine/spot/analysis'
import type { AnalysisInput, AnalysisResult, ScenarioKey } from '@/engine/spot/analysis'
import { SAHAM_LOT_SIZE, cryptoUnitStep } from '@/engine/spot/execution'
import type { GridMethod, GridRounding } from '@/engine/spot/grid'
import { sortLevelsDescending } from '@/engine/spot/levels'
import type { Quote } from '@/types/profile'
import { formatDecimal } from '@/utils/format'
import { parseDecimalInput } from '@/utils/parse'
import { analyzeSpotForm } from '@/utils/spotCepat'
import type { SpotContext, SpotAnalysis, SpotForm, SpotInputs } from '@/utils/spotCepat'

/*
 * Logika form Spot Analisis (PRD bagian 5.1, 5.2, 5.5) sebagai fungsi murni. Validasi dasar
 * (modal, SL, fee, level entry dan TP) memakai ulang `analyzeSpotForm` agar identik dengan Spot
 * Cepat. Di atasnya ditambahkan Conviction, bobot Custom, pengaturan grid PoV 2, dan pilihan
 * skenario. Level diurutkan menurun di sini, bersama pasangan Conviction dan Custom-nya.
 */

export const SCENARIO_OPTIONS: { value: ScenarioKey; label: string }[] = [
  { value: 'equalRisk', label: 'Equal Risk' },
  { value: 'fix', label: 'Fix' },
  { value: 'pyramid', label: 'Pyramid' },
  { value: 'custom', label: 'Custom' },
]

export const GRID_METHOD_OPTIONS: { value: GridMethod; label: string }[] = [
  { value: 'geometric', label: 'Geometrik' },
  { value: 'arithmetic', label: 'Aritmetika' },
]

export interface AnalysisForm {
  quote: Quote
  capital: string
  stopLoss: string
  /** Kosong berarti mengikuti profil aktif. */
  feeBuy: string
  feeSell: string
  quantityDecimals: string
  minOrder: string
  entries: string[]
  takeProfits: string[]
  tpSplits: string[]
  /** Skor Conviction 1 sampai 10 per level, sejajar dengan entries. Dipakai bila convictionOn. */
  convictionOn: boolean
  convictions: string[]
  /** Persentase bobot Custom per level, sejajar dengan entries. Kosong semua berarti Custom tidak dipakai. */
  customPercents: string[]
  gridMethod: GridMethod
  /** Saham: bulatkan titik tengah grid ke fraksi BEI. */
  bei: boolean
  /** Crypto: presisi desimal harga grid. Kosong berarti otomatis dari harga entry (CP-4). */
  pricePrecision: string
  /** Skenario untuk Bagian 1 (perbandingan) dan Bagian 2 dan 3 (rincian). */
  comparison: ScenarioKey[]
  detail: ScenarioKey[]
}

export function createAnalysisForm(): AnalysisForm {
  return {
    quote: 'IDR',
    capital: '',
    stopLoss: '',
    feeBuy: '',
    feeSell: '',
    quantityDecimals: '',
    minOrder: '',
    entries: [''],
    takeProfits: [''],
    tpSplits: [''],
    convictionOn: false,
    convictions: [''],
    customPercents: [''],
    gridMethod: 'geometric',
    bei: true,
    pricePrecision: '',
    comparison: ['equalRisk', 'fix', 'pyramid', 'custom'],
    detail: ['equalRisk'],
  }
}

/**
 * Menyalin input bersama dari form Spot Cepat (modal, SL, fee, aturan exchange, level entry dan TP).
 * Skor Conviction dan bobot Custom dikosongkan karena barisnya mungkin berbeda; pengaturan analisis
 * lainnya dibiarkan.
 */
export function copyFromSpotForm(target: AnalysisForm, source: SpotForm): void {
  target.quote = source.quote
  target.capital = source.capital
  target.stopLoss = source.stopLoss
  target.feeBuy = source.feeBuy
  target.feeSell = source.feeSell
  target.quantityDecimals = source.quantityDecimals
  target.minOrder = source.minOrder
  target.entries = [...source.entries]
  target.takeProfits = [...source.takeProfits]
  target.tpSplits = source.takeProfits.map((_, index) => source.tpSplits[index] ?? '')
  target.convictions = source.entries.map(() => '')
  target.customPercents = source.entries.map(() => '')
}

function toSpotForm(form: AnalysisForm): SpotForm {
  return {
    quote: form.quote,
    method: 'equalRisk',
    capital: form.capital,
    stopLoss: form.stopLoss,
    feeBuy: form.feeBuy,
    feeSell: form.feeSell,
    quantityDecimals: form.quantityDecimals,
    minOrder: form.minOrder,
    entries: form.entries,
    takeProfits: form.takeProfits,
    tpSplits: form.tpSplits,
  }
}

/** Status skenario Custom: tidak dipakai (kosong), siap, atau tidak valid (hanya Custom yang disembunyikan). */
export interface CustomStatus {
  state: 'unused' | 'valid' | 'invalid'
  total: Dec | null
  /** Pesan total, bila tidak valid. */
  message: string | null
  /** Pesan per kolom, kunci `custom.<indeks>`. */
  fieldMessages: Record<string, string>
}

export interface AnalysisFormAnalysis {
  base: SpotAnalysis
  required: RequiredField[]
  /** Galat dan peringatan yang menahan atau menyertai hasil. Custom tidak termasuk (lihat `custom`). */
  issues: ValidationIssue[]
  custom: CustomStatus
  grid: { method: GridMethod; rounding: GridRounding; autoDecimals: number | null }
  /** Skenario yang benar-benar dipakai setelah Custom yang tidak siap disaring. */
  comparison: ScenarioKey[]
  detail: ScenarioKey[]
  /** True bila Custom dipilih tetapi disembunyikan karena persentasenya tidak valid. */
  hiddenCustom: boolean
  inputs: { base: SpotInputs; engine: AnalysisInput; comparison: ScenarioKey[]; detail: ScenarioKey[] } | null
}

export interface AnalysisFormResult {
  inputs: SpotInputs
  engine: AnalysisResult
  comparison: ScenarioKey[]
  detail: ScenarioKey[]
  custom: CustomStatus
  hiddenCustom: boolean
  convictionUsed: boolean
  grid: {
    method: GridMethod
    rounding: GridRounding
    /** Alasan PoV 2 tidak tersedia, atau null bila grid aktif. */
    pov2Reason: string | null
  }
}

export function analyzeAnalysisForm(form: AnalysisForm, context: SpotContext): AnalysisFormAnalysis {
  const isSaham = context.mode === 'saham'
  const base = analyzeSpotForm(toSpotForm(form), context)
  const issues: ValidationIssue[] = [...base.issues]
  const required: RequiredField[] = [...base.required]
  const error = (field: string, message: string) => issues.push({ field, severity: 'error', message })

  const entryParsed = form.entries.map((text) => parseDecimalInput(text))

  // Conviction: bila aktif, setiap level wajib bilangan bulat 1 sampai 10.
  const convictionValues: (Dec | null)[] = []
  if (form.convictionOn) {
    form.entries.forEach((_, index) => {
      const parsed = parseDecimalInput(form.convictions[index] ?? '')
      required.push({ label: `Skor Conviction ${index + 1}`, parsed })
      if (parsed.status !== 'ok') {
        convictionValues.push(null)
        return
      }
      if (!parsed.value.isInteger() || parsed.value.lt(1) || parsed.value.gt(10)) {
        error(`conviction.${index}`, `Skor Conviction ${index + 1} harus bilangan bulat 1 sampai 10.`)
        convictionValues.push(null)
      } else convictionValues.push(parsed.value)
    })
  }

  // Custom: kosong semua = tidak dipakai (netral); terisi tetapi tidak valid hanya menyembunyikan Custom.
  const customParsed = form.entries.map((_, index) => parseDecimalInput(form.customPercents[index] ?? ''))
  const customValues: Dec[] = []
  const custom: CustomStatus = { state: 'unused', total: null, message: null, fieldMessages: {} }
  if (customParsed.some((parsed) => parsed.status !== 'empty')) {
    let total = new D(0)
    let usable = true
    customParsed.forEach((parsed, index) => {
      if (parsed.status === 'invalid') {
        usable = false
        custom.fieldMessages[`custom.${index}`] = `Bobot Custom ${index + 1}: ${parsed.message}`
        customValues.push(new D(0))
      } else if (parsed.status === 'ok') {
        if (parsed.value.isNegative()) {
          usable = false
          custom.fieldMessages[`custom.${index}`] = `Bobot Custom ${index + 1} tidak boleh negatif.`
          customValues.push(new D(0))
        } else {
          total = total.plus(parsed.value)
          customValues.push(parsed.value)
        }
      } else customValues.push(new D(0))
    })
    custom.total = total
    if (usable && total.equals(100)) custom.state = 'valid'
    else {
      custom.state = 'invalid'
      if (usable) custom.message = `Total bobot Custom harus 100% (saat ini ${formatDecimal(total)}%).`
    }
  }

  // Grid PoV 2: metode, dan pembulatan (fraksi BEI untuk saham, presisi harga untuk crypto, CP-4).
  const method: GridMethod = form.gridMethod === 'arithmetic' ? 'arithmetic' : 'geometric'
  let rounding: GridRounding
  let autoDecimals: number | null = null
  if (isSaham) {
    rounding = form.bei === false ? { kind: 'none' } : { kind: 'bei' }
  } else {
    const precision = parseDecimalInput(form.pricePrecision)
    if (precision.status === 'empty') {
      const typed = entryParsed.flatMap((parsed) => (parsed.status === 'ok' ? [parsed.value.decimalPlaces()] : []))
      autoDecimals = Math.min(18, Math.max(0, ...typed))
      rounding = { kind: 'decimals', decimals: autoDecimals }
    } else if (precision.status === 'ok' && precision.value.isInteger() && precision.value.gte(0) && precision.value.lte(18)) {
      rounding = { kind: 'decimals', decimals: precision.value.toNumber() }
    } else {
      error('pricePrecision', 'Presisi harga harus bilangan bulat 0 sampai 18.')
      rounding = { kind: 'none' }
    }
  }

  // Skenario: Custom yang belum siap disaring.
  const available = (key: ScenarioKey) => key !== 'custom' || custom.state === 'valid'
  const pick = (selected: readonly ScenarioKey[]) =>
    SCENARIO_OPTIONS.map((option) => option.value).filter((key) => selected.includes(key) && available(key))
  const comparison = pick(form.comparison)
  const detail = pick(form.detail)
  if (comparison.length === 0) error('scenarios', 'Pilih minimal satu skenario untuk perbandingan.')
  const hiddenCustom =
    custom.state === 'invalid' && (form.comparison.includes('custom') || form.detail.includes('custom'))

  // Susun masukan engine bila semua kolom wajib valid dan tidak ada galat.
  let inputs: AnalysisFormAnalysis['inputs'] = null
  const allRequiredOk = required.every((field) => field.parsed.status === 'ok')
  const hasError = issues.some((issue) => issue.severity === 'error')
  if (base.inputs && allRequiredOk && !hasError && entryParsed.every((parsed) => parsed.status === 'ok')) {
    const spot = base.inputs
    const pairs = sortLevelsDescending(
      entryParsed.map((parsed, index) => ({ price: (parsed as { value: Dec }).value, index })),
    )
    const scenarios = SCENARIO_OPTIONS.map((option) => option.value).filter(
      (key) => comparison.includes(key) || detail.includes(key),
    )
    inputs = {
      base: spot,
      comparison,
      detail,
      engine: {
        capital: spot.capital,
        stopLoss: spot.stopLoss,
        feeBuyPct: spot.feeBuyPct,
        feeSellPct: spot.feeSellPct,
        unitStep: isSaham ? SAHAM_LOT_SIZE : cryptoUnitStep(spot.quantityDecimals ?? 6),
        warning: isSaham ? { kind: 'saham' } : { kind: 'crypto', minOrderValue: spot.minOrderValue },
        entries: pairs.map((pair) => pair.price),
        convictions: form.convictionOn ? pairs.map((pair) => convictionValues[pair.index]!) : null,
        customPercents: custom.state === 'valid' ? pairs.map((pair) => customValues[pair.index]!) : null,
        takeProfits: spot.takeProfits,
        splits: spot.splits,
        scenarios,
        grid: { method, rounding },
      },
    }
  }

  return { base, required, issues, custom, grid: { method, rounding, autoDecimals }, comparison, detail, hiddenCustom, inputs }
}

/** Alasan PoV 2 tidak tersedia, berdasarkan hasil engine (CP-4). */
function pov2Reason(entries: readonly Dec[], engine: AnalysisResult): string | null {
  if (entries.length < 2) return 'PoV 2 memerlukan minimal dua level entry.'
  if (engine.grid === null) return 'PoV 2 tidak aktif karena harga entry tertinggi sama dengan terendah.'
  if (engine.grid.collapsed) {
    return 'Grid PoV 2 runtuh: pembulatan membuat dua level berdekatan bernilai sama. Perlebar jarak antara entry tertinggi dan terendah, kurangi jumlah level, atau perhalus pembulatan harga.'
  }
  return null
}

/**
 * Menentukan keadaan area hasil: kolom wajib yang belum lengkap didahulukan, lalu galat, lalu hasil
 * lengkap. Grid yang runtuh dan Custom yang tidak valid tidak menahan PoV 1 maupun skenario lain.
 */
export function evaluateAnalysisForm(analysis: AnalysisFormAnalysis): Evaluation<AnalysisFormResult> {
  const early = checkRequiredFields(analysis.required)
  if (early) return early

  const errors = analysis.issues.filter((issue) => issue.severity === 'error')
  if (errors.length > 0) return { status: 'invalid', issues: errors }

  if (!analysis.inputs) return { status: 'empty' }
  const { base, engine: engineInput, comparison, detail } = analysis.inputs
  const engine = analyzeSpot(engineInput)

  return {
    status: 'complete',
    result: {
      inputs: base,
      engine,
      comparison,
      detail,
      custom: analysis.custom,
      hiddenCustom: analysis.hiddenCustom,
      convictionUsed: engineInput.convictions !== null,
      grid: { method: analysis.grid.method, rounding: analysis.grid.rounding, pov2Reason: pov2Reason(engineInput.entries, engine) },
    },
    warnings: analysis.issues.filter((issue) => issue.severity === 'warning'),
  }
}