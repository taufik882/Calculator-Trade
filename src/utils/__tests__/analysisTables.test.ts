import { describe, expect, it } from 'vitest'
import type { ScenarioKey } from '@/engine/spot/analysis'
import type { CryptoProfile, SahamProfile } from '@/types/profile'
import { analyzeAnalysisForm, createAnalysisForm, evaluateAnalysisForm } from '../analysisForm'
import type { AnalysisForm, AnalysisFormResult } from '../analysisForm'
import { buildAuditTable, buildMatrixTable, scenarioLabel } from '../analysisTables'
import type { SpotContext } from '../spotCepat'

/*
 * Nilai harapan dari PRD 13.1 dan 13.2 (tabel audit dan Partial Fill Matrix) serta model referensi
 * Python eksak, bukan dari kode yang diuji (CP-11). Uang dan persentase dua desimal sesuai PRD.
 */
const sahamProfile: SahamProfile = { id: 'p_s', name: 'Broker A', type: 'saham', spot: { feeBuyPct: 0.15, feeSellPct: 0.25 } }
const cryptoProfile: CryptoProfile = {
  id: 'p_c',
  name: 'Exchange X',
  type: 'crypto',
  spot: { IDR: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 4, minOrderValue: 0 } },
}
const sahamContext: SpotContext = { mode: 'saham', profile: sahamProfile }
const cryptoContext: SpotContext = { mode: 'crypto', profile: cryptoProfile }

const caseA = (overrides: Partial<AnalysisForm> = {}): AnalysisForm => ({
  ...createAnalysisForm(),
  capital: '100000000',
  stopLoss: '900',
  entries: ['1480', '1390', '1120', '1020'],
  takeProfits: ['1800'],
  tpSplits: [''],
  convictions: ['', '', '', ''],
  customPercents: ['', '', '', ''],
  ...overrides,
})

function resultOf(form: AnalysisForm, context: SpotContext = sahamContext): AnalysisFormResult {
  const evaluation = evaluateAnalysisForm(analyzeAnalysisForm(form, context))
  if (evaluation.status !== 'complete') throw new Error(`Status ${evaluation.status}: ${JSON.stringify(evaluation)}`)
  return evaluation.result
}

const column = (rows: Record<string, string>[], key: string) => rows.map((row) => row[key])

describe('scenarioLabel', () => {
  it.each([
    ['equalRisk', 'Equal Risk'],
    ['fix', 'Fix'],
    ['pyramid', 'Pyramid'],
    ['custom', 'Custom'],
  ] as const)('%s menjadi %s', (key, label) => {
    expect(scenarioLabel(key)).toBe(label)
  })
})

describe('Bagian 2: audit harga dan bobot (PRD 13.1, Equal Risk)', () => {
  const table = buildAuditTable(resultOf(caseA()), 'equalRisk')

  it('kolom PoV 1 dan PoV 2 berdampingan, ditutup kolom catatan', () => {
    expect(table.hasPov2).toBe(true)
    expect(table.columns.map((item) => item.label)).toEqual([
      'Level',
      'Harga PoV 1',
      'Bobot PoV 1',
      'Lot PoV 1',
      'Nilai Beli PoV 1',
      'Harga PoV 2',
      'Bobot PoV 2',
      'Lot PoV 2',
      'Nilai Beli PoV 2',
      'Catatan',
    ])
  })

  it('PoV 1: harga entry, bobot 13,44% sampai 44,79%, lot, dan nilai beli', () => {
    expect(column(table.rows, 'level')).toEqual(['E1', 'E2', 'E3', 'E4'])
    expect(column(table.rows, 'price1')).toEqual(['Rp1.480', 'Rp1.390', 'Rp1.120', 'Rp1.020'])
    expect(column(table.rows, 'weight1')).toEqual(['13,44%', '14,95%', '26,82%', '44,79%'])
    expect(column(table.rows, 'units1')).toEqual(['90', '107', '239', '438'])
    expect(column(table.rows, 'value1')).toEqual(['Rp13.320.000,00', 'Rp14.873.000,00', 'Rp26.768.000,00', 'Rp44.676.000,00'])
  })

  it('PoV 2: harga grid dibulatkan ke fraksi Rp5, bobot netral, lot, dan nilai beli', () => {
    expect(column(table.rows, 'price2')).toEqual(['Rp1.480', 'Rp1.305', 'Rp1.155', 'Rp1.020'])
    expect(column(table.rows, 'weight2')).toEqual(['13,57%', '17,14%', '24,09%', '45,20%'])
    expect(column(table.rows, 'units2')).toEqual(['91', '131', '208', '442'])
    expect(column(table.rows, 'value2')).toEqual(['Rp13.468.000,00', 'Rp17.095.500,00', 'Rp24.024.000,00', 'Rp45.084.000,00'])
  })

  it('tanpa peringatan: catatan "-"', () => {
    expect(column(table.rows, 'note')).toEqual(['-', '-', '-', '-'])
  })
})

describe('Bagian 2: variasi', () => {
  it('Conviction memengaruhi bobot PoV 1 saja, bobot PoV 2 tetap netral', () => {
    const table = buildAuditTable(
      resultOf(caseA({ convictionOn: true, convictions: ['3', '2', '5', '1'], comparison: ['equalRisk'] })),
      'equalRisk',
    )
    expect(column(table.rows, 'weight1')).toEqual(['16,19%', '12,00%', '53,83%', '17,98%'])
    expect(column(table.rows, 'units1')).toEqual(['109', '86', '479', '175'])
    expect(column(table.rows, 'weight2')).toEqual(['13,57%', '17,14%', '24,09%', '45,20%'])
  })

  it('PoV 2 tidak aktif: kolom PoV 2 tidak ada', () => {
    const form = caseA({ entries: ['1480'], convictions: [''], customPercents: [''] })
    const table = buildAuditTable(resultOf(form), 'equalRisk')
    expect(table.hasPov2).toBe(false)
    expect(table.columns.map((item) => item.key)).toEqual(['level', 'price1', 'weight1', 'units1', 'value1', 'note'])
    expect(table.rows).toHaveLength(1)
    expect(table.rows[0]!.price2).toBeUndefined()
  })

  it('peringatan Di Bawah Minimal Lot pada level yang dananya tidak cukup, per PoV', () => {
    const table = buildAuditTable(resultOf(caseA({ capital: '1000000' })), 'equalRisk')
    expect(table.rows[0]!.note).toBe('PoV 1: Di Bawah Minimal Lot; PoV 2: Di Bawah Minimal Lot')
    expect(table.rows[0]!.units1).toBe('0')
  })

  it('skenario Custom dapat dirinci bila dipilih untuk Bagian 2 dan 3', () => {
    const result = resultOf(caseA({ customPercents: ['40', '30', '20', '10'], detail: ['custom'] }))
    const table = buildAuditTable(result, 'custom')
    expect(column(table.rows, 'weight1')).toEqual(['40,00%', '30,00%', '20,00%', '10,00%'])
    expect(column(table.rows, 'units1')).toEqual(['269', '215', '178', '97'])
    expect(column(table.rows, 'units2')).toEqual(['269', '229', '172', '97'])
  })

  it('crypto: satuan Koin dengan presisi koin (PRD 13.2)', () => {
    const form = caseA({ comparison: ['equalRisk'] })
    const table = buildAuditTable(resultOf(form, cryptoContext), 'equalRisk')
    expect(table.columns.map((item) => item.label)).toContain('Koin PoV 1')
    expect(column(table.rows, 'units1')).toEqual(['9.075,1995', '10.742,0729', '23.925,5261', '43.863,4645'])
    expect(column(table.rows, 'price2')).toEqual(['Rp1.480', 'Rp1.307', 'Rp1.155', 'Rp1.020'])
  })

  it('skenario yang tidak ada pada hasil analisis: kesalahan pemrograman', () => {
    const result = resultOf(caseA({ comparison: ['equalRisk'], detail: ['equalRisk'] }))
    expect(() => buildAuditTable(result, 'pyramid' as ScenarioKey)).toThrow(RangeError)
    expect(() => buildMatrixTable(result, 'pyramid' as ScenarioKey)).toThrow(RangeError)
  })
})

describe('Bagian 3: Partial Fill Matrix (PRD 13.1, Equal Risk)', () => {
  const table = buildMatrixTable(resultOf(caseA()), 'equalRisk')
  const pov = (name: string) => table.rows.filter((row) => row.pov === name)

  it('kolom, dengan Harga Pemicu E_k disorot', () => {
    expect(table.columns.map((item) => item.label)).toEqual([
      'PoV',
      'k',
      'Harga Pemicu E_k',
      'Lot',
      'Modal Aktif Bersih',
      'Harga Rata-Rata',
      'Rugi SL',
      'Profit TP',
      'RR',
    ])
    expect(table.columns.filter((item) => item.emphasis).map((item) => item.key)).toEqual(['trigger'])
  })

  it('delapan baris: PoV 1 lalu PoV 2, baris terakhir tiap PoV bertanda penuh', () => {
    expect(table.rows).toHaveLength(8)
    expect(column(pov('PoV 1'), 'k')).toEqual(['1', '2', '3', '4 (penuh)'])
    expect(column(pov('PoV 2'), 'k')).toEqual(['1', '2', '3', '4 (penuh)'])
  })

  it('PoV 1 sesuai PRD', () => {
    const rows = pov('PoV 1')
    expect(column(rows, 'trigger')).toEqual(['Rp1.480', 'Rp1.390', 'Rp1.120', 'Rp1.020'])
    expect(column(rows, 'units')).toEqual(['90', '197', '436', '874'])
    expect(column(rows, 'capital')).toEqual(['Rp13.339.980,00', 'Rp28.235.289,50', 'Rp55.043.441,50', 'Rp99.786.455,50'])
    expect(column(rows, 'average')).toEqual(['Rp1.480,00', 'Rp1.431,12', 'Rp1.260,57', 'Rp1.140,01'])
    expect(column(rows, 'loss')).toEqual(['-Rp5.260.230,00', '-Rp10.549.614,50', '-Rp15.901.541,50', '-Rp21.323.105,50'])
    expect(column(rows, 'profit')).toEqual(['+Rp2.819.520,00', '+Rp7.136.060,50', '+Rp23.240.358,50', '+Rp57.140.244,50'])
    expect(column(rows, 'rr')).toEqual(['0,54 : 1', '0,68 : 1', '1,46 : 1', '2,68 : 1'])
  })

  it('PoV 2 sesuai PRD', () => {
    const rows = pov('PoV 2')
    expect(column(rows, 'trigger')).toEqual(['Rp1.480', 'Rp1.305', 'Rp1.155', 'Rp1.020'])
    expect(column(rows, 'units')).toEqual(['91', '222', '430', '872'])
    expect(column(rows, 'capital')).toEqual(['Rp13.488.202,00', 'Rp30.609.345,25', 'Rp54.669.381,25', 'Rp99.821.007,25'])
    expect(column(rows, 'average')).toEqual(['Rp1.480,00', 'Rp1.376,73', 'Rp1.269,48', 'Rp1.143,02'])
    expect(column(rows, 'loss')).toEqual(['-Rp5.318.677,00', '-Rp10.679.295,25', '-Rp16.066.131,25', '-Rp21.537.207,25'])
    expect(column(rows, 'profit')).toEqual(['+Rp2.850.848,00', '+Rp9.250.754,75', '+Rp22.537.118,75', '+Rp56.746.592,75'])
    expect(column(rows, 'rr')).toEqual(['0,54 : 1', '0,87 : 1', '1,40 : 1', '2,63 : 1'])
  })

  it('selisih terisi penuh: Harga Rata-Rata -Rp3,01 dan RR +0,04', () => {
    expect(table.deltaText).toBe('Selisih terisi penuh (PoV 1 dikurangi PoV 2): Harga Rata-Rata -Rp3,01 dan RR +0,04.')
  })
})

describe('Bagian 3: variasi', () => {
  it('PoV 2 tidak aktif: hanya baris PoV 1 dan tanpa kalimat selisih', () => {
    const form = caseA({ entries: ['1480'], convictions: [''], customPercents: [''] })
    const table = buildMatrixTable(resultOf(form), 'equalRisk')
    expect(table.rows).toHaveLength(1)
    expect(table.rows[0]).toMatchObject({ pov: 'PoV 1', k: '1 (penuh)', units: '674' })
    expect(table.deltaText).toBeNull()
  })

  it('bobot tidak dinormalisasi ulang: modal aktif pada k = 1 jauh di bawah modal alokasi', () => {
    const table = buildMatrixTable(resultOf(caseA()), 'equalRisk')
    expect(table.rows[0]!.capital).toBe('Rp13.339.980,00')
  })

  it('crypto: unit per baris memakai presisi koin dan selisih dihitung dari nilai belum dibulatkan (model referensi)', () => {
    const table = buildMatrixTable(resultOf(caseA({ comparison: ['equalRisk'] }), cryptoContext), 'equalRisk')
    expect(column(table.rows.slice(0, 4), 'units')).toEqual(['9.075,1995', '19.817,2724', '43.742,7985', '87.606,2630'])
    expect(column(table.rows.slice(4), 'rr')).toEqual(['0,54 : 1', '0,87 : 1', '1,41 : 1', '2,66 : 1'])
    expect(table.deltaText).toBe('Selisih terisi penuh (PoV 1 dikurangi PoV 2): Harga Rata-Rata -Rp3,04 dan RR +0,05.')
  })

  it('tanpa unit terbeli pada k = 1: harga rata-rata dan RR berupa "-"', () => {
    const table = buildMatrixTable(resultOf(caseA({ capital: '1000000' })), 'equalRisk')
    expect(table.rows[0]).toMatchObject({ units: '0', average: '-', rr: '-', capital: 'Rp0,00' })
  })
})