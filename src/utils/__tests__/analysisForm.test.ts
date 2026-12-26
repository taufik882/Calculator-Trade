import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { PovResult, ScenarioKey } from '@/engine/spot/analysis'
import type { CryptoProfile, SahamProfile } from '@/types/profile'
import { analyzeAnalysisForm, copyFromSpotForm, createAnalysisForm, evaluateAnalysisForm } from '../analysisForm'
import type { AnalysisForm, AnalysisFormResult } from '../analysisForm'
import { createSpotForm } from '../spotCepat'
import type { SpotContext } from '../spotCepat'

/*
 * Nilai harapan dari PRD 13.1 dan 13.2 serta model referensi Python eksak (CP-11). Validasi dasar
 * (modal, SL, fee, level entry dan TP) sudah diuji pada Spot Cepat; di sini yang diuji adalah
 * lapisan Analisis: urutan level beserta pasangannya, Conviction, Custom, grid, dan skenario.
 */
const fx = (value: Dec | null, dp = 2) => value?.toFixed(dp, D.ROUND_HALF_UP) ?? null

const sahamProfile: SahamProfile = { id: 'p_s', name: 'Broker A', type: 'saham', spot: { feeBuyPct: 0.15, feeSellPct: 0.25 } }
const cryptoProfile: CryptoProfile = {
  id: 'p_c',
  name: 'Exchange X',
  type: 'crypto',
  spot: { IDR: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 4, minOrderValue: 10000 } },
}
const sahamContext: SpotContext = { mode: 'saham', profile: sahamProfile }
const cryptoContext: SpotContext = { mode: 'crypto', profile: cryptoProfile }

/** Kasus A PRD 13.1 dalam bentuk isian form. */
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

const analyze = (form: AnalysisForm, context: SpotContext = sahamContext) => analyzeAnalysisForm(form, context)
const run = (form: AnalysisForm, context: SpotContext = sahamContext) => evaluateAnalysisForm(analyze(form, context))

function complete(form: AnalysisForm, context: SpotContext = sahamContext) {
  const evaluation = run(form, context)
  if (evaluation.status !== 'complete') throw new Error(`Status ${evaluation.status}: ${JSON.stringify(evaluation)}`)
  return evaluation
}

const scenario = (result: AnalysisFormResult, key: ScenarioKey) => {
  const found = result.engine.scenarios.find((item) => item.key === key)
  if (!found) throw new Error(`Skenario tidak ditemukan: ${key}`)
  return found
}
const lots = (pov: PovResult) => pov.plan.execution.fills.map((fill) => fill.multiples.toString())
const errorsOf = (form: AnalysisForm, context: SpotContext = sahamContext) =>
  analyze(form, context).issues.filter((issue) => issue.severity === 'error')

describe('keadaan area hasil', () => {
  it('semua kolom kosong: empty', () => {
    expect(run(createAnalysisForm())).toEqual({ status: 'empty' })
  })

  it('sebagian terisi: incomplete', () => {
    const evaluation = run({ ...createAnalysisForm(), capital: '100000000' })
    expect(evaluation.status).toBe('incomplete')
    expect(evaluation.status === 'incomplete' && evaluation.missing).toContain('Stop Loss')
  })

  it('Conviction aktif tanpa skor: setiap level menjadi kolom wajib', () => {
    expect(run(caseA({ convictionOn: true }))).toEqual({
      status: 'incomplete',
      missing: ['Skor Conviction 1', 'Skor Conviction 2', 'Skor Conviction 3', 'Skor Conviction 4'],
    })
  })

  it('galat dasar dari Spot Cepat diteruskan (SL di atas entry)', () => {
    expect(run(caseA({ stopLoss: '1500' })).status).toBe('invalid')
  })
})

describe('kasus PRD 13.1 melalui form (saham, fee dari profil)', () => {
  const { result, warnings } = complete(caseA())

  it('skenario bawaan: Custom kosong tidak muncul dan tidak ada pemberitahuan', () => {
    expect(result.comparison).toEqual(['equalRisk', 'fix', 'pyramid'])
    expect(result.detail).toEqual(['equalRisk'])
    expect(result.custom.state).toBe('unused')
    expect(result.hiddenCustom).toBe(false)
    expect(result.convictionUsed).toBe(false)
    expect(warnings).toEqual([])
  })

  it('PoV 1 dan PoV 2 sesuai PRD', () => {
    expect(lots(scenario(result, 'equalRisk').pov1)).toEqual(['90', '107', '239', '438'])
    expect(lots(scenario(result, 'equalRisk').pov2!)).toEqual(['91', '131', '208', '442'])
    expect(lots(scenario(result, 'fix').pov1)).toEqual(['168', '179', '222', '244'])
    expect(result.engine.grid?.prices.map((price) => price.toString())).toEqual(['1480', '1305', '1155', '1020'])
    expect(result.grid.pov2Reason).toBeNull()
    expect(result.grid.method).toBe('geometric')
    expect(result.grid.rounding).toEqual({ kind: 'bei' })
  })

  it('skenario Bagian 2 dan 3 yang tidak ada di Bagian 1 tetap dihitung (gabungan)', () => {
    const merged = complete(caseA({ comparison: ['fix'], detail: ['equalRisk'] })).result
    expect(merged.engine.scenarios.map((item) => item.key)).toEqual(['equalRisk', 'fix'])
    expect(merged.comparison).toEqual(['fix'])
    expect(merged.detail).toEqual(['equalRisk'])
  })

  it('Bagian 2 dan 3 boleh kosong, Bagian 1 wajib minimal satu skenario', () => {
    expect(complete(caseA({ detail: [] })).result.detail).toEqual([])
    const none = errorsOf(caseA({ comparison: [] }))
    expect(none.map((issue) => [issue.field, issue.message])).toEqual([['scenarios', 'Pilih minimal satu skenario untuk perbandingan.']])
    expect(run(caseA({ comparison: [] })).status).toBe('invalid')
  })
})

describe('urutan level beserta pasangannya', () => {
  it('level yang diketik tidak berurutan diurutkan menurun bersama Conviction (model referensi)', () => {
    const form = caseA({
      entries: ['1120', '1480', '1020', '1390'],
      convictionOn: true,
      convictions: ['5', '3', '1', '2'],
      comparison: ['equalRisk'],
    })
    const { result } = complete(form)
    const equalRisk = scenario(result, 'equalRisk')
    expect(equalRisk.pov1.prices.map((price) => price.toString())).toEqual(['1480', '1390', '1120', '1020'])
    expect(result.convictionUsed).toBe(true)
    expect(lots(equalRisk.pov1)).toEqual(['109', '86', '479', '175'])
    expect(fx(equalRisk.pov1.plan.risk.riskReward, 4)).toBe('2.2414')
    // PoV 2 selalu netral (Opsi B), sama dengan hasil tanpa Conviction.
    expect(lots(equalRisk.pov2!)).toEqual(['91', '131', '208', '442'])
  })

  it('bobot Custom ikut berpindah bersama levelnya', () => {
    const form = caseA({
      entries: ['1120', '1480', '1020', '1390'],
      customPercents: ['20', '40', '10', '30'],
      comparison: ['custom'],
      detail: ['custom'],
    })
    const { result } = complete(form)
    expect(result.custom.state).toBe('valid')
    const custom = scenario(result, 'custom')
    expect(lots(custom.pov1)).toEqual(['269', '215', '178', '97'])
    expect(lots(custom.pov2!)).toEqual(['269', '229', '172', '97'])
  })
})

describe('Conviction tidak sah', () => {
  const messageOf = (score: string) => errorsOf(caseA({ convictionOn: true, convictions: [score, '1', '1', '1'] }))[0]?.message

  it.each(['0', '11', '2,5', '-1'])('skor %s ditolak', (score) => {
    expect(messageOf(score)).toBe('Skor Conviction 1 harus bilangan bulat 1 sampai 10.')
  })

  it('batas 1 dan 10 diterima, dan toggle nonaktif mengabaikan isian skor', () => {
    expect(errorsOf(caseA({ convictionOn: true, convictions: ['1', '10', '5', '7'] }))).toEqual([])
    expect(complete(caseA({ convictionOn: false, convictions: ['99', 'x', '', ''] })).result.convictionUsed).toBe(false)
  })
})

describe('skenario Custom (keputusan A4)', () => {
  it('terisi dan berjumlah 100: ikut dihitung', () => {
    const { result } = complete(caseA({ customPercents: ['40', '30', '20', '10'] }))
    expect(result.custom.state).toBe('valid')
    expect(result.comparison).toEqual(['equalRisk', 'fix', 'pyramid', 'custom'])
    expect(fx(scenario(result, 'custom').pov1.plan.risk.riskReward, 4)).toBe('1.1606')
  })

  it('terisi tetapi tidak 100: hanya Custom yang disembunyikan, skenario lain tetap dihitung', () => {
    const evaluation = complete(caseA({ customPercents: ['40', '30', '20', '5'] }))
    const { result } = evaluation
    expect(result.custom.state).toBe('invalid')
    expect(result.custom.message).toBe('Total bobot Custom harus 100% (saat ini 95%).')
    expect(result.hiddenCustom).toBe(true)
    expect(result.comparison).toEqual(['equalRisk', 'fix', 'pyramid'])
    expect(result.engine.scenarios.map((item) => item.key)).toEqual(['equalRisk', 'fix', 'pyramid'])
    expect(analyze(caseA({ customPercents: ['40', '30', '20', '5'] })).issues.filter((issue) => issue.severity === 'error')).toEqual([])
  })

  it('persentase tidak terbaca atau negatif: pesan per kolom, tanpa pesan total', () => {
    const bad = analyze(caseA({ customPercents: ['abc', '30', '20', '10'] })).custom
    expect(bad.state).toBe('invalid')
    expect(bad.message).toBeNull()
    expect(Object.keys(bad.fieldMessages)).toEqual(['custom.0'])
    expect(bad.fieldMessages['custom.0']).toContain('Bobot Custom 1:')
    const negative = analyze(caseA({ customPercents: ['-10', '50', '30', '30'] })).custom
    expect(negative.fieldMessages['custom.0']).toBe('Bobot Custom 1 tidak boleh negatif.')
  })

  it('sebagian kolom terisi, sisanya dianggap 0', () => {
    const { result } = complete(caseA({ customPercents: ['100', '', '', ''] }))
    expect(result.custom.state).toBe('valid')
    expect(lots(scenario(result, 'custom').pov1)).toEqual(['674', '0', '0', '0'])
  })

  it('kosong semua: netral, tidak ada pemberitahuan walau Custom tercentang', () => {
    const analysis = analyze(caseA())
    expect(analysis.custom.state).toBe('unused')
    expect(analysis.hiddenCustom).toBe(false)
  })
})

describe('pengaturan grid PoV 2', () => {
  it('aritmetika', () => {
    const { result } = complete(caseA({ gridMethod: 'arithmetic' }))
    expect(result.engine.grid?.prices.map((price) => price.toString())).toEqual(['1480', '1325', '1175', '1020'])
    expect(lots(scenario(result, 'equalRisk').pov2!)).toEqual(['93', '127', '196', '451'])
  })

  it('saham tanpa pembulatan fraksi BEI', () => {
    const { result } = complete(caseA({ bei: false }))
    expect(result.grid.rounding).toEqual({ kind: 'none' })
    expect(result.engine.grid?.prices[1]!.toFixed(4)).toBe('1307.2978')
  })

  it('metode tidak dikenal diperlakukan sebagai geometrik', () => {
    expect(analyze(caseA({ gridMethod: 'lain' as never })).grid.method).toBe('geometric')
  })

  describe('crypto (CP-4)', () => {
    const cryptoCase = (overrides: Partial<AnalysisForm> = {}) => caseA({ comparison: ['equalRisk'], ...overrides })

    it('presisi harga otomatis mengikuti desimal terbanyak pada harga entry (PRD 13.2)', () => {
      const analysis = analyze(cryptoCase(), cryptoContext)
      expect(analysis.grid.autoDecimals).toBe(0)
      const { result } = complete(cryptoCase(), cryptoContext)
      expect(result.grid.rounding).toEqual({ kind: 'decimals', decimals: 0 })
      expect(result.engine.grid?.prices.map((price) => price.toString())).toEqual(['1480', '1307', '1155', '1020'])
      const equalRisk = scenario(result, 'equalRisk')
      expect(fx(equalRisk.pov1.plan.execution.totalUnits, 4)).toBe('87606.2630')
      expect(fx(equalRisk.pov2!.plan.execution.totalUnits, 4)).toBe('87373.5626')
    })

    it('presisi otomatis naik bila harga entry berdesimal', () => {
      const analysis = analyze(cryptoCase({ entries: ['1480,25', '1390', '1120', '1020,125'] }), cryptoContext)
      expect(analysis.grid.autoDecimals).toBe(3)
    })

    it('presisi manual 2 desimal memberi titik tengah 1.307,30 dan 1.154,75', () => {
      const { result } = complete(cryptoCase({ pricePrecision: '2' }), cryptoContext)
      expect(result.engine.grid?.prices.map((price) => price.toFixed(2))).toEqual(['1480.00', '1307.30', '1154.75', '1020.00'])
      expect(analyze(cryptoCase({ pricePrecision: '2' }), cryptoContext).grid.autoDecimals).toBeNull()
    })

    it.each(['abc', '2,5', '-1', '19'])('presisi harga %s ditolak', (value) => {
      const issues = errorsOf(cryptoCase({ pricePrecision: value }), cryptoContext)
      expect(issues.some((issue) => issue.field === 'pricePrecision')).toBe(true)
    })
  })
})

describe('PoV 2 tidak tersedia', () => {
  it('satu level entry', () => {
    const form = caseA({ entries: ['1480'], convictions: [''], customPercents: [''] })
    const { result } = complete(form)
    expect(result.engine.grid).toBeNull()
    expect(result.grid.pov2Reason).toBe('PoV 2 memerlukan minimal dua level entry.')
    expect(scenario(result, 'equalRisk').pov2).toBeNull()
  })

  it('harga entry tertinggi sama dengan terendah', () => {
    const form = caseA({ entries: ['1480', '1480'], convictions: ['', ''], customPercents: ['', ''], comparison: ['fix'] })
    expect(complete(form).result.grid.pov2Reason).toBe('PoV 2 tidak aktif karena harga entry tertinggi sama dengan terendah.')
  })

  it('grid runtuh akibat pembulatan: PoV 1 tetap tampil dan alasan dijelaskan (CP-4)', () => {
    const form = caseA({
      entries: ['103', '102', '102', '101', '101', '100'],
      convictions: ['', '', '', '', '', ''],
      customPercents: ['', '', '', '', '', ''],
      stopLoss: '50',
      takeProfits: ['200'],
      gridMethod: 'arithmetic',
      comparison: ['fix'],
    })
    const { result } = complete(form)
    expect(result.engine.grid?.collapsed).toBe(true)
    expect(result.grid.pov2Reason).toContain('Grid PoV 2 runtuh')
    const fix = scenario(result, 'fix')
    expect(fix.pov2).toBeNull()
    expect(fix.pov1.prices).toHaveLength(6)
  })
})

describe('peringatan dari validasi dasar tetap diteruskan', () => {
  it('harga entry bukan kelipatan fraksi: peringatan non-blokir', () => {
    const evaluation = complete(caseA({ entries: ['1482', '1390', '1120', '1020'] }))
    expect(evaluation.warnings.map((issue) => issue.severity)).toEqual(['warning'])
  })
})

describe('copyFromSpotForm', () => {
  const source = () => {
    const form = createSpotForm()
    form.quote = 'USDT'
    form.capital = '5000'
    form.stopLoss = '90'
    form.feeBuy = '0,1'
    form.feeSell = '0,2'
    form.quantityDecimals = '4'
    form.minOrder = '5'
    form.entries = ['150', '140', '120']
    form.takeProfits = ['200', '220']
    form.tpSplits = ['60', '40']
    return form
  }

  it('menyalin input bersama dan mengosongkan Conviction dan Custom sepanjang level baru', () => {
    const target = caseA({ convictionOn: true, convictions: ['1', '2', '3', '4'], customPercents: ['10', '20', '30', '40'], gridMethod: 'arithmetic' })
    copyFromSpotForm(target, source())
    expect(target).toMatchObject({
      quote: 'USDT',
      capital: '5000',
      stopLoss: '90',
      feeBuy: '0,1',
      feeSell: '0,2',
      quantityDecimals: '4',
      minOrder: '5',
      entries: ['150', '140', '120'],
      takeProfits: ['200', '220'],
      tpSplits: ['60', '40'],
      convictions: ['', '', ''],
      customPercents: ['', '', ''],
    })
    // Pengaturan analisis tidak berubah.
    expect(target.convictionOn).toBe(true)
    expect(target.gridMethod).toBe('arithmetic')
  })

  it('salinan independen: mengubah target tidak mengubah sumber', () => {
    const from = source()
    const target = createAnalysisForm()
    copyFromSpotForm(target, from)
    target.entries[0] = '999'
    target.takeProfits.push('300')
    expect(from.entries[0]).toBe('150')
    expect(from.takeProfits).toEqual(['200', '220'])
  })

  it('pembagian TP yang lebih pendek dari TP dilengkapi kosong', () => {
    const from = source()
    from.tpSplits = ['100']
    const target = createAnalysisForm()
    copyFromSpotForm(target, from)
    expect(target.tpSplits).toEqual(['100', ''])
  })
})