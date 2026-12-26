import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { PovResult, ScenarioKey } from '@/engine/spot/analysis'
import type { EntryWarning } from '@/engine/spot/execution'
import type { TableColumn } from '@/types/table'
import { SCENARIO_OPTIONS } from '@/utils/analysisForm'
import type { AnalysisFormResult } from '@/utils/analysisForm'
import { formatDecimal, formatMoney, formatPercent, formatPrice } from '@/utils/format'

/*
 * Pembentuk tabel Bagian 2 (audit harga dan bobot PoV 1 berdampingan dengan PoV 2) dan Bagian 3
 * (Partial Fill Matrix) pada Spot Analisis (PRD bagian 5.5). Fungsi murni: seluruh angka sudah berupa
 * teks terformat, sehingga komponen hanya menampilkannya.
 */

const WARNING_TEXT: Record<EntryWarning, string> = {
  'min-lot': 'Di Bawah Minimal Lot',
  'min-order': 'Di Bawah Minimal Order',
}

export interface AuditTable {
  columns: TableColumn[]
  rows: Record<string, string>[]
  /** True bila PoV 2 aktif sehingga kolom PoV 2 ikut tampil. */
  hasPov2: boolean
}

export interface MatrixTable {
  columns: TableColumn[]
  rows: Record<string, string>[]
  /** Kalimat selisih terisi penuh (PoV 1 dikurangi PoV 2), atau null bila PoV 2 tidak tersedia. */
  deltaText: string | null
}

export function scenarioLabel(key: ScenarioKey): string {
  return SCENARIO_OPTIONS.find((option) => option.value === key)!.label
}

function formatters(result: AnalysisFormResult) {
  const { inputs } = result
  const currency = inputs.currency
  const isSaham = inputs.mode === 'saham'
  const unitDivisor = isSaham ? new D(100) : new D(1)
  const unitDecimals = isSaham ? 0 : (inputs.quantityDecimals ?? 6)
  return {
    currency,
    unitLabel: inputs.unitLabel,
    units: (value: Dec) => formatDecimal(value.div(unitDivisor), { decimals: unitDecimals }),
    money: (value: Dec, showPlus = false) => formatMoney(value, currency, { showPlus }),
    price: (value: Dec) => formatPrice(value, currency),
  }
}

function scenarioOf(result: AnalysisFormResult, key: ScenarioKey) {
  const found = result.engine.scenarios.find((item) => item.key === key)
  if (!found) throw new RangeError(`Skenario ${key} tidak ada pada hasil analisis.`)
  return found
}

/** Bagian 2: satu baris per level, kolom PoV 1 dan PoV 2 berdampingan. */
export function buildAuditTable(result: AnalysisFormResult, key: ScenarioKey): AuditTable {
  const { unitLabel, units, money, price } = formatters(result)
  const { pov1, pov2 } = scenarioOf(result, key)

  const columns: TableColumn[] = [
    { key: 'level', label: 'Level' },
    { key: 'price1', label: 'Harga PoV 1', align: 'right' },
    { key: 'weight1', label: 'Bobot PoV 1', align: 'right' },
    { key: 'units1', label: `${unitLabel} PoV 1`, align: 'right' },
    { key: 'value1', label: 'Nilai Beli PoV 1', align: 'right' },
  ]
  if (pov2) {
    columns.push(
      { key: 'price2', label: 'Harga PoV 2', align: 'right' },
      { key: 'weight2', label: 'Bobot PoV 2', align: 'right' },
      { key: 'units2', label: `${unitLabel} PoV 2`, align: 'right' },
      { key: 'value2', label: 'Nilai Beli PoV 2', align: 'right' },
    )
  }
  columns.push({ key: 'note', label: 'Catatan' })

  const rows = pov1.prices.map((_, index) => {
    const fill1 = pov1.plan.execution.fills[index]!
    const row: Record<string, string> = {
      level: `E${index + 1}`,
      price1: price(fill1.price),
      weight1: formatPercent(fill1.weight.times(100)),
      units1: units(fill1.units),
      value1: money(fill1.purchaseValue),
    }
    const notes: string[] = []
    if (fill1.warning) notes.push(`PoV 1: ${WARNING_TEXT[fill1.warning]}`)
    if (pov2) {
      const fill2 = pov2.plan.execution.fills[index]!
      row.price2 = price(fill2.price)
      row.weight2 = formatPercent(fill2.weight.times(100))
      row.units2 = units(fill2.units)
      row.value2 = money(fill2.purchaseValue)
      if (fill2.warning) notes.push(`PoV 2: ${WARNING_TEXT[fill2.warning]}`)
    }
    row.note = notes.length > 0 ? notes.join('; ') : '-'
    return row
  })

  return { columns, rows, hasPov2: pov2 !== null }
}

/** Bagian 3: Partial Fill Matrix PoV 1 lalu PoV 2, dengan Harga Pemicu E_k disorot. */
export function buildMatrixTable(result: AnalysisFormResult, key: ScenarioKey): MatrixTable {
  const { unitLabel, units, money, price } = formatters(result)
  const { pov1, pov2, fullFillDelta } = scenarioOf(result, key)

  const columns: TableColumn[] = [
    { key: 'pov', label: 'PoV' },
    { key: 'k', label: 'k', align: 'right' },
    { key: 'trigger', label: 'Harga Pemicu E_k', align: 'right', emphasis: true },
    { key: 'units', label: unitLabel, align: 'right' },
    { key: 'capital', label: 'Modal Aktif Bersih', align: 'right' },
    { key: 'average', label: 'Harga Rata-Rata', align: 'right' },
    { key: 'loss', label: 'Rugi SL', align: 'right' },
    { key: 'profit', label: 'Profit TP', align: 'right' },
    { key: 'rr', label: 'RR', align: 'right' },
  ]

  const rowsOf = (name: string, pov: PovResult) =>
    pov.matrix.map((row) => ({
      pov: name,
      k: row.k === pov.matrix.length ? `${row.k} (penuh)` : String(row.k),
      trigger: price(row.triggerPrice),
      units: units(row.totalUnits),
      capital: money(row.activeNetCapital),
      average: row.averagePrice ? money(row.averagePrice) : '-',
      loss: money(row.stopLossLoss.negated(), true),
      profit: money(row.takeProfitProfit, true),
      rr: row.riskReward ? `${formatDecimal(row.riskReward, { decimals: 2 })} : 1` : '-',
    }))
  const rows = [...rowsOf('PoV 1', pov1), ...(pov2 ? rowsOf('PoV 2', pov2) : [])]

  let deltaText: string | null = null
  if (pov2 && fullFillDelta) {
    const average = fullFillDelta.averagePrice ? money(fullFillDelta.averagePrice, true) : '-'
    const riskReward = fullFillDelta.riskReward ? formatDecimal(fullFillDelta.riskReward, { decimals: 2, showPlus: true }) : '-'
    deltaText = `Selisih terisi penuh (PoV 1 dikurangi PoV 2): Harga Rata-Rata ${average} dan RR ${riskReward}.`
  }
  return { columns, rows, deltaText }
}