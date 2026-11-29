import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { CryptoProfile, SahamProfile } from '@/types/profile'
import { analyzeSpotForm, createSpotForm, evaluateSpotCepat, resolveProfileDefaults } from '../spotCepat'
import type { SpotContext, SpotForm } from '../spotCepat'

/*
 * Nilai harapan berasal dari PRD bagian 13 dan model referensi Python eksak (CP-11).
 * Form diisi seperti pengguna: teks mentah dengan koma atau titik desimal.
 */
const fx = (value: Dec | null, dp = 2) => value?.toFixed(dp, D.ROUND_HALF_UP) ?? null

const sahamProfile: SahamProfile = {
  id: 'p_s',
  name: 'Broker A',
  type: 'saham',
  spot: { feeBuyPct: 0.15, feeSellPct: 0.25 },
}

const cryptoProfile: CryptoProfile = {
  id: 'p_c',
  name: 'Exchange X',
  type: 'crypto',
  spot: { IDR: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 4, minOrderValue: 0 } },
}

const sahamContext: SpotContext = { mode: 'saham', profile: sahamProfile }
const cryptoContext: SpotContext = { mode: 'crypto', profile: cryptoProfile }

/** Kasus PRD 13.1: modal Rp100 juta, SL 900, empat level, satu TP di 1800. */
const caseA = (overrides: Partial<SpotForm> = {}): SpotForm => ({
  ...createSpotForm(),
  capital: '100000000',
  stopLoss: '900',
  entries: ['1480', '1390', '1120', '1020'],
  takeProfits: ['1800'],
  tpSplits: [''],
  ...overrides,
})

const run = (form: SpotForm, context: SpotContext = sahamContext) => evaluateSpotCepat(analyzeSpotForm(form, context))

function complete(form: SpotForm, context: SpotContext = sahamContext) {
  const evaluation = run(form, context)
  if (evaluation.status !== 'complete') throw new Error(`Status ${evaluation.status}: ${JSON.stringify(evaluation)}`)
  return evaluation
}

const lots = (form: SpotForm, context?: SpotContext) =>
  complete(form, context).result.plan.execution.fills.map((fill) => fill.multiples.toNumber())

describe('keadaan area hasil', () => {
  it('semua kolom wajib kosong: empty (fee dari profil tidak dihitung kolom wajib)', () => {
    expect(run(createSpotForm())).toEqual({ status: 'empty' })
  })

  it('sebagian terisi: incomplete dengan daftar kolom, berurutan sesuai form', () => {
    expect(run({ ...createSpotForm(), capital: '100000000' })).toEqual({
      status: 'incomplete',
      missing: ['Stop Loss', 'Harga Entry 1', 'Harga TP 1'],
    })
  })

  it('tanpa profil, fee beli dan fee jual menjadi kolom wajib', () => {
    const evaluation = run({ ...createSpotForm(), capital: '1' }, { mode: 'saham', profile: null })
    expect(evaluation).toEqual({
      status: 'incomplete',
      missing: ['Stop Loss', 'Fee Beli', 'Fee Jual', 'Harga Entry 1', 'Harga TP 1'],
    })
  })

  it('baris level yang kosong atau salah format dihitung belum lengkap', () => {
    const evaluation = run(caseA({ entries: ['1480', '', 'abc'], takeProfits: ['1800'] }))
    expect(evaluation).toEqual({ status: 'incomplete', missing: ['Harga Entry 2', 'Harga Entry 3'] })
  })

  it('belum lengkap didahulukan dari galat logika', () => {
    const evaluation = run(caseA({ stopLoss: '2000', takeProfits: [''] }))
    expect(evaluation).toEqual({ status: 'incomplete', missing: ['Harga TP 1'] })
  })
})

describe('kasus PRD 13.1: Spot Cepat saham', () => {
  it('Equal Risk (bawaan), fee dari profil', () => {
    const { result } = complete(caseA())
    const { execution, risk } = result.plan
    expect(result.inputs.method).toBe('equalRisk')
    expect(result.inputs.unitLabel).toBe('Lot')
    expect(execution.fills.map((fill) => fill.multiples.toNumber())).toEqual([90, 107, 239, 438])
    expect(fx(execution.totalCost)).toBe('99786455.50')
    expect(fx(execution.remainingCash)).toBe('213544.50')
    expect(fx(execution.averagePrice)).toBe('1140.01')
    expect(fx(risk.stopLossLoss)).toBe('21323105.50')
    expect(fx(risk.takeProfitProfit)).toBe('57140244.50')
    expect(fx(risk.riskReward)).toBe('2.68')
  })

  it('urutan input bebas: hasil identik dan level terurut menurun (CP-2)', () => {
    const shuffled = complete(caseA({ entries: ['1120', '1480', '1020', '1390'] }))
    expect(shuffled.result.inputs.entries.map(String)).toEqual(['1480', '1390', '1120', '1020'])
    expect(lots(caseA({ entries: ['1120', '1480', '1020', '1390'] }))).toEqual([90, 107, 239, 438])
  })

  it('metode Fix', () => {
    expect(lots(caseA({ method: 'fix' }))).toEqual([168, 179, 222, 244])
  })

  it('metode Pyramid dengan tiga TP berurutan acak dan pembagian manual (model referensi)', () => {
    const form = caseA({
      method: 'pyramid',
      takeProfits: ['1900', '1700', '1800'],
      tpSplits: ['50', '20', '30'],
    })
    const { result } = complete(form)
    expect(result.inputs.takeProfits.map(String)).toEqual(['1700', '1800', '1900'])
    expect(result.inputs.splits.map((split) => split.toString())).toEqual(['0.2', '0.3', '0.5'])
    expect(result.inputs.usedDefaultSplits).toBe(false)
    expect(result.plan.execution.fills.map((fill) => fill.multiples.toNumber())).toEqual([67, 143, 267, 391])
    expect(result.plan.risk.takeProfits.map((tp) => tp.units.toString())).toEqual(['17300', '26000', '43500'])
    expect(fx(result.plan.risk.totalTakeProfitNet)).toBe('158462850.00')
    expect(fx(result.plan.risk.riskReward)).toBe('2.69')
  })

  it('pembagian TP dikosongkan: bawaan 20/30/50 untuk tiga TP, ditandai bawaan', () => {
    const form = caseA({ method: 'pyramid', takeProfits: ['1700', '1800', '1900'], tpSplits: ['', '', ''] })
    const { result } = complete(form)
    expect(result.inputs.usedDefaultSplits).toBe(true)
    expect(result.inputs.splits.map(String)).toEqual(['0.2', '0.3', '0.5'])
    expect(fx(result.plan.risk.totalTakeProfitNet)).toBe('158462850.00')
  })

  it('pembagian TP terisi sebagian dengan total 100: kolom kosong dianggap 0', () => {
    const form = caseA({ takeProfits: ['1800', '2000'], tpSplits: ['100', ''] })
    const { result } = complete(form)
    expect(result.inputs.splits.map(String)).toEqual(['1', '0'])
    expect(result.plan.risk.takeProfits.map((tp) => tp.units.toString())).toEqual(['87400', '0'])
  })

  it('modal terlalu kecil: tetap lengkap, tanpa unit, harga rata-rata dan RR null', () => {
    const { result } = complete(caseA({ capital: '100000', method: 'fix' }))
    expect(result.plan.execution.totalUnits.isZero()).toBe(true)
    expect(result.plan.execution.fills.every((fill) => fill.warning === 'min-lot')).toBe(true)
    expect(result.plan.execution.averagePrice).toBeNull()
    expect(result.plan.risk.riskReward).toBeNull()
  })

  it('fee yang diketik mengalahkan fee profil', () => {
    const { result } = complete(caseA({ feeBuy: '0,2', feeSell: '0.3' }))
    expect(result.inputs.feeBuyPct.toString()).toBe('0.2')
    expect(result.inputs.feeSellPct.toString()).toBe('0.3')
  })

  it('tanpa profil, fee diketik manual dan hasil sama dengan profil yang setara', () => {
    const manual = complete(caseA({ feeBuy: '0,15', feeSell: '0,25' }), { mode: 'saham', profile: null })
    expect(fx(manual.result.plan.execution.totalCost)).toBe('99786455.50')
  })
})

describe('kasus PRD 13.2: Spot Crypto (Rupiah, presisi 4 desimal)', () => {
  it('fee, presisi, dan minimal order dari profil', () => {
    const { result } = complete(caseA(), cryptoContext)
    const { execution, risk } = result.plan
    expect(result.inputs.unitLabel).toBe('Koin')
    expect(result.inputs.currency).toBe('IDR')
    expect(result.inputs.quantityDecimals).toBe(4)
    expect(execution.fills.map((fill) => fill.units.toFixed(4))).toEqual([
      '9075.1995',
      '10742.0729',
      '23925.5261',
      '43863.4645',
    ])
    expect(fx(execution.totalCost)).toBe('99999999.71')
    expect(fx(execution.remainingCash)).toBe('0.29')
    expect(fx(risk.stopLossLoss)).toBe('21233208.65')
    expect(fx(risk.takeProfitProfit)).toBe('57533582.41')
    expect(fx(risk.riskReward)).toBe('2.71')
  })

  it('presisi yang diketik mengalahkan profil; kosong tanpa profil memakai bawaan 6', () => {
    expect(complete(caseA({ quantityDecimals: '2' }), cryptoContext).result.inputs.quantityDecimals).toBe(2)
    const noProfile = complete(caseA({ feeBuy: '0,1', feeSell: '0,1' }), { mode: 'crypto', profile: null })
    expect(noProfile.result.inputs.quantityDecimals).toBe(6)
  })

  it('harga crypto tidak diperiksa fraksi dan boleh desimal', () => {
    const form = caseA({ entries: ['60000.25', '58000,5'], stopLoss: '50000', takeProfits: ['70000'], capital: '1000000' })
    expect(run(form, cryptoContext).status).toBe('complete')
    const analysis = analyzeSpotForm(form, cryptoContext)
    expect(analysis.issues).toEqual([])
  })

  it('kuotasi USDT: mata uang USDT; profil tanpa kuotasi itu ditandai missingQuote', () => {
    const analysis = analyzeSpotForm(caseA({ quote: 'USDT' }), cryptoContext)
    expect(analysis.currency).toBe('USDT')
    expect(analysis.defaults.missingQuote).toBe(true)
    // Fee wajib diisi manual karena profil tidak punya konfigurasi USDT.
    expect(evaluateSpotCepat(analysis)).toEqual({ status: 'incomplete', missing: ['Fee Beli', 'Fee Jual'] })
    const manual = run(caseA({ quote: 'USDT', feeBuy: '0,1', feeSell: '0,1' }), cryptoContext)
    expect(manual.status).toBe('complete')
  })

  it('peringatan minimal order bila nilai beli di bawah minimal order', () => {
    const { result } = complete(
      caseA({ capital: '1000000', minOrder: '300000' }),
      cryptoContext,
    )
    expect(result.plan.execution.fills.map((fill) => fill.warning)).toEqual([
      'min-order',
      'min-order',
      'min-order',
      null,
    ])
  })
})

describe('validasi galat (menahan hasil)', () => {
  const errorsOf = (form: SpotForm, context: SpotContext = sahamContext) =>
    analyzeSpotForm(form, context).issues.filter((issue) => issue.severity === 'error')

  it('modal nol atau negatif', () => {
    expect(errorsOf(caseA({ capital: '0' }))).toEqual([
      { field: 'capital', severity: 'error', message: 'Modal Alokasi harus lebih besar dari 0.' },
    ])
    expect(errorsOf(caseA({ capital: '-5' }))[0]?.field).toBe('capital')
  })

  it('stop loss nol (CP-3)', () => {
    expect(errorsOf(caseA({ stopLoss: '0' }))[0]).toMatchObject({
      field: 'stopLoss',
      message: 'Stop Loss harus lebih besar dari 0.',
    })
  })

  it('entry sama dengan atau di bawah SL: galat pada kolom entry terkait, hasil ditahan', () => {
    const form = caseA({ entries: ['1480', '900', '800'] })
    expect(errorsOf(form).map((issue) => [issue.field, issue.message])).toEqual([
      ['entry.1', 'Harga Entry 2 harus lebih besar dari Stop Loss.'],
      ['entry.2', 'Harga Entry 3 harus lebih besar dari Stop Loss.'],
    ])
    const evaluation = run(form)
    expect(evaluation.status).toBe('invalid')
  })

  it('TP sama dengan atau di bawah entry tertinggi', () => {
    const form = caseA({ takeProfits: ['1480', '1400'], tpSplits: ['', ''] })
    expect(errorsOf(form).map((issue) => issue.field)).toEqual(['takeProfit.0', 'takeProfit.1'])
    expect(errorsOf(form)[0]?.message).toBe('Harga TP 1 harus lebih besar dari harga entry tertinggi.')
  })

  it('TP duplikat (CP-3)', () => {
    const form = caseA({ takeProfits: ['1800', '1800'], tpSplits: ['', ''] })
    expect(errorsOf(form)).toEqual([
      { field: 'takeProfit.1', severity: 'error', message: 'Harga TP 2 sama dengan Harga TP 1.' },
    ])
  })

  it('fee di luar rentang', () => {
    expect(errorsOf(caseA({ feeBuy: '-1' }))[0]?.message).toBe('Fee Beli tidak boleh negatif.')
    expect(errorsOf(caseA({ feeSell: '101' }))[0]?.message).toBe('Fee Jual tidak boleh lebih dari 100.')
  })

  it('crypto: presisi koin non-bulat atau di luar 0 sampai 18, dan minimal order negatif', () => {
    expect(errorsOf(caseA({ quantityDecimals: '2,5' }), cryptoContext)[0]?.field).toBe('quantityDecimals')
    expect(errorsOf(caseA({ quantityDecimals: '19' }), cryptoContext)[0]?.field).toBe('quantityDecimals')
    expect(errorsOf(caseA({ quantityDecimals: 'abc' }), cryptoContext)[0]?.field).toBe('quantityDecimals')
    expect(errorsOf(caseA({ minOrder: '-1' }), cryptoContext)[0]?.field).toBe('minOrder')
  })

  it('pembagian TP terisi dengan total bukan 100 menahan seluruh hasil (keputusan A4)', () => {
    const form = caseA({ takeProfits: ['1800', '1900'], tpSplits: ['50', '30'] })
    expect(errorsOf(form)).toEqual([
      { field: 'tpSplits', severity: 'error', message: 'Total pembagian jual harus 100% (saat ini 80%).' },
    ])
    expect(run(form).status).toBe('invalid')
  })

  it('pembagian TP negatif atau salah format', () => {
    expect(errorsOf(caseA({ takeProfits: ['1800', '1900'], tpSplits: ['120', '-20'] }))[0]?.field).toBe('tpSplit.1')
    expect(errorsOf(caseA({ takeProfits: ['1800', '1900'], tpSplits: ['50', 'x'] }))[0]?.field).toBe('tpSplit.1')
  })

  it('daftar pembagian TP lebih pendek dari daftar TP tidak merusak analisis', () => {
    const form = caseA({ takeProfits: ['1800', '1900'], tpSplits: ['100'] })
    expect(run(form).status).toBe('complete')
  })
})

describe('validasi harga saham (CP-1)', () => {
  const issuesOf = (form: SpotForm) => analyzeSpotForm(form, sahamContext).issues

  it('"1.480" terbaca 1,48: galat dengan saran menulis 1480', () => {
    const [issue] = issuesOf(caseA({ entries: ['1.480', '1390'] }))
    expect(issue).toMatchObject({ field: 'entry.0', severity: 'error' })
    expect(issue?.message).toBe(
      'Harga Entry 1 terbaca 1,48. Harga saham harus bilangan bulat. Apakah maksud Anda 1480? Tulis tanpa pemisah ribuan.',
    )
  })

  it('harga yang terbaca desimal tidak memicu pesan perbandingan yang menyesatkan', () => {
    // 1,48 jelas di bawah SL 900, tetapi pesan yang relevan hanya saran penulisan.
    const messages = issuesOf(caseA({ entries: ['1.480', '1390'] })).map((issue) => issue.field)
    expect(messages).toEqual(['entry.0'])
    // Stop Loss terbaca desimal: entry tidak dibandingkan dengannya.
    const slIssues = issuesOf(caseA({ stopLoss: '1.480' }))
    expect(slIssues.map((issue) => issue.field)).toEqual(['stopLoss'])
    // TP terbaca desimal: tidak dibandingkan dengan entry tertinggi.
    const tpIssues = issuesOf(caseA({ takeProfits: ['1.800'] }))
    expect(tpIssues.map((issue) => issue.field)).toEqual(['takeProfit.0'])
    expect(run(caseA({ entries: ['1.480', '1390'] })).status).toBe('invalid')
  })

  it('desimal biasa tanpa pola ribuan: galat tanpa saran', () => {
    const issue = issuesOf(caseA({ entries: ['1480.5'] }))[0]
    expect(issue?.severity).toBe('error')
    expect(issue?.message).toBe('Harga Entry 1 terbaca 1.480,5. Harga saham harus bilangan bulat.')
  })

  it('bilangan bulat yang bukan kelipatan fraksi: peringatan, hasil tetap dihitung', () => {
    const form = caseA({ entries: ['1482', '1390', '1120', '1020'] })
    expect(issuesOf(form)).toEqual([
      {
        field: 'entry.0',
        severity: 'warning',
        message: 'Harga Entry 1 bukan kelipatan fraksi BEI (Rp5 pada rentang harga ini).',
      },
    ])
    const evaluation = run(form)
    expect(evaluation.status).toBe('complete')
    expect(evaluation.status === 'complete' && evaluation.warnings).toHaveLength(1)
  })

  it('berlaku juga untuk Stop Loss dan TP', () => {
    const form = caseA({ stopLoss: '901', takeProfits: ['1803'] })
    expect(issuesOf(form).map((issue) => [issue.field, issue.severity])).toEqual([
      ['stopLoss', 'warning'],
      ['takeProfit.0', 'warning'],
    ])
  })

  it('harga yang sah tidak menghasilkan temuan', () => {
    expect(issuesOf(caseA())).toEqual([])
  })
})

describe('resolveProfileDefaults', () => {
  it('tanpa profil atau profil bertipe lain: kosong', () => {
    expect(resolveProfileDefaults({ mode: 'saham', profile: null }, 'IDR').profileName).toBeNull()
    expect(resolveProfileDefaults({ mode: 'saham', profile: cryptoProfile }, 'IDR').profileName).toBeNull()
  })

  it('saham: fee dari profil', () => {
    const defaults = resolveProfileDefaults(sahamContext, 'IDR')
    expect(defaults.profileName).toBe('Broker A')
    expect(defaults.feeBuyPct?.toString()).toBe('0.15')
    expect(defaults.feeSellPct?.toString()).toBe('0.25')
    expect(defaults.quantityDecimals).toBeNull()
  })

  it('crypto: konfigurasi sesuai kuotasi, atau missingQuote', () => {
    expect(resolveProfileDefaults(cryptoContext, 'IDR').quantityDecimals).toBe(4)
    expect(resolveProfileDefaults(cryptoContext, 'USDT').missingQuote).toBe(true)
  })
})