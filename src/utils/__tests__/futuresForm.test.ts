import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import type { CryptoProfile } from '@/types/profile'
import { analyzeFuturesForm, createFuturesForm, evaluateFuturesForm, resolveFuturesDefaults } from '../futuresForm'
import type { FuturesForm } from '../futuresForm'

/*
 * Nilai harapan berasal dari PRD bagian 13.3 dan model referensi Python eksak (CP-11).
 * Form diisi seperti pengguna: teks mentah dengan koma atau titik desimal.
 */
const fx = (value: Dec | null, dp = 2) => value?.toFixed(dp, D.ROUND_HALF_UP) ?? null

const profile: CryptoProfile = {
  id: 'p_c',
  name: 'Exchange X',
  type: 'crypto',
  spot: {},
  futures: { makerFeePct: 0.02, takerFeePct: 0.05, mmrPct: 0.5, stepSize: 0.001, fundingIntervalHours: 8 },
}

/** Kasus A: Long, Manual, margin 500, dengan funding +0,01% selama 24 jam (3 interval). */
const caseA = (overrides: Partial<FuturesForm> = {}): FuturesForm => ({
  ...createFuturesForm(),
  balance: '2000',
  leverage: '10',
  margin: '500',
  entry: '60000',
  stopLoss: '58800',
  takeProfit: '63600',
  fundingRate: '0,01',
  holdHours: '24',
  ...overrides,
})

const caseC = (overrides: Partial<FuturesForm> = {}) =>
  caseA({ direction: 'short', stopLoss: '61200', takeProfit: '56400', ...overrides })

const analyze = (form: FuturesForm, withProfile: CryptoProfile | null = profile) => analyzeFuturesForm(form, withProfile)
const run = (form: FuturesForm, withProfile: CryptoProfile | null = profile) => evaluateFuturesForm(analyze(form, withProfile))

function complete(form: FuturesForm, withProfile: CryptoProfile | null = profile) {
  const evaluation = run(form, withProfile)
  if (evaluation.status !== 'complete') throw new Error(`Status ${evaluation.status}: ${JSON.stringify(evaluation)}`)
  return evaluation
}

const errorsOf = (form: FuturesForm, withProfile: CryptoProfile | null = profile) =>
  analyze(form, withProfile).issues.filter((issue) => issue.severity === 'error')

describe('keadaan area hasil', () => {
  it('semua kolom wajib kosong: empty (parameter dari profil tidak dihitung kolom wajib)', () => {
    expect(run(createFuturesForm())).toEqual({ status: 'empty' })
  })

  it('sebagian terisi: incomplete berurutan sesuai form', () => {
    expect(run({ ...createFuturesForm(), balance: '2000' })).toEqual({
      status: 'incomplete',
      missing: ['Leverage', 'Margin Awal', 'Harga Entry', 'Stop Loss', 'Take Profit'],
    })
  })

  it('mode Manajemen Risiko meminta Batas Rugi, bukan Margin Awal', () => {
    const evaluation = run({ ...createFuturesForm(), sizingMode: 'risk', balance: '2000' })
    expect(evaluation).toEqual({
      status: 'incomplete',
      missing: ['Leverage', 'Batas Rugi', 'Harga Entry', 'Stop Loss', 'Take Profit'],
    })
  })

  it('tanpa profil, fee, MMR, dan step size menjadi kolom wajib', () => {
    expect(run({ ...createFuturesForm(), balance: '2000' }, null)).toEqual({
      status: 'incomplete',
      missing: ['Leverage', 'Margin Awal', 'Harga Entry', 'Stop Loss', 'Take Profit', 'Fee Maker', 'Fee Taker', 'MMR', 'Step Size'],
    })
  })

  it('belum lengkap didahulukan dari galat logika', () => {
    expect(run(caseA({ stopLoss: '61000', takeProfit: '' }))).toEqual({ status: 'incomplete', missing: ['Take Profit'] })
  })
})

describe('kasus PRD 13.3 A: Long, Manual, margin 500 (parameter dari profil)', () => {
  const { result } = complete(caseA())

  it('ukuran, PnL berlapis, RR, harga impas, dan likuidasi', () => {
    expect(result.result.quantity.toString()).toBe('0.083')
    expect(fx(result.result.notional)).toBe('4980.00')
    expect(fx(result.result.tp.net)).toBe('295.25')
    expect(fx(result.result.sl.net)).toBe('-104.53')
    expect(fx(result.result.tp.roe)).toBe('59.29')
    expect(fx(result.result.riskReward)).toBe('2.82')
    expect(fx(result.result.breakEven)).toBe('60060.03')
    expect(fx(result.result.liquidation.cross.price)).toBe('36132.34')
    expect(fx(result.result.liquidation.isolated.price)).toBe('54328.81')
    expect(result.fundingActive).toBe(true)
  })

  it('ringkasan panel lanjutan memuat funding rate dan jumlah interval', () => {
    expect(analyze(caseA()).advancedSummary).toBe('Funding 0,01% x 3')
  })

  it('nilai yang diketik mengalahkan profil dan hasilnya sama dengan profil yang setara', () => {
    const typed = complete(caseA({ feeMaker: '0,02', feeTaker: '0,05', mmr: '0,5', stepSize: '0,001' }), null)
    expect(fx(typed.result.result.tp.net)).toBe('295.25')
  })
})

describe('kasus PRD 13.3 B dan C', () => {
  it('B: Manajemen Risiko dengan batas rugi 2% saldo', () => {
    const { result } = complete(caseA({ sizingMode: 'risk', maxLossUnit: 'pct', maxLoss: '2', margin: '' }))
    expect(result.maxLoss).toMatchObject({ baseIsTotal: false })
    expect(fx(result.maxLoss?.usdt ?? null)).toBe('40.00')
    expect(result.result.quantity.toString()).toBe('0.031')
    expect(fx(result.result.tp.net)).toBe('110.28')
    expect(fx(result.result.sl.net)).toBe('-39.04')
    expect(result.result.liquidation.cross.status).toBe('never')
  })

  it('B dengan batas rugi langsung dalam USDT memberi hasil yang sama', () => {
    const { result } = complete(caseA({ sizingMode: 'risk', maxLossUnit: 'usdt', maxLoss: '40' }))
    expect(result.result.quantity.toString()).toBe('0.031')
    expect(fx(result.maxLoss?.usdt ?? null)).toBe('40.00')
  })

  it('C: Short, Manual', () => {
    const { result } = complete(caseC())
    expect(fx(result.result.tp.net)).toBe('298.36')
    expect(fx(result.result.sl.net)).toBe('-101.64')
    expect(fx(result.result.riskReward)).toBe('2.94')
    expect(fx(result.result.breakEven)).toBe('59976.01')
    expect(fx(result.result.liquidation.isolated.price)).toBe('65627.05')
  })
})

describe('panel lanjutan dan jenis order', () => {
  it('panel kosong: funding tidak dihitung dan ringkasan "Tidak dihitung" (CP-6)', () => {
    const analysis = analyze(caseA({ fundingRate: '', holdHours: '' }))
    expect(analysis.fundingActive).toBe(false)
    expect(analysis.advancedSummary).toBe('Tidak dihitung')
    const { result } = complete(caseA({ fundingRate: '', holdHours: '' }))
    expect(fx(result.result.fundingNominal)).toBe('0.00')
    expect(fx(result.result.tp.net)).toBe('296.75')
    expect(fx(result.result.sl.net)).toBe('-103.04')
  })

  it('hanya funding rate atau hanya durasi terisi: belum lengkap dan funding tidak dihitung', () => {
    expect(analyze(caseA({ holdHours: '' })).advancedSummary).toBe('Belum lengkap: isi funding rate dan durasi tahan')
    expect(analyze(caseA({ fundingRate: '' })).advancedSummary).toBe('Belum lengkap: isi funding rate dan durasi tahan')
    expect(complete(caseA({ holdHours: '' })).result.fundingActive).toBe(false)
  })

  it('durasi di bawah satu interval: funding aktif tetapi nol interval', () => {
    const analysis = analyze(caseA({ holdHours: '5' }))
    expect(analysis.fundingActive).toBe(true)
    expect(analysis.advancedSummary).toBe('Funding 0,01% x 0')
    expect(fx(complete(caseA({ holdHours: '5' })).result.result.fundingNominal)).toBe('0.00')
  })

  it('interval funding dari profil dipakai: 24 jam dibagi 4 jam menjadi 6 interval', () => {
    const fourHour: CryptoProfile = { ...profile, futures: { ...profile.futures!, fundingIntervalHours: 4 } }
    expect(analyze(caseA(), fourHour).advancedSummary).toBe('Funding 0,01% x 6')
    expect(analyze(caseA({ fundingInterval: '12' }), fourHour).advancedSummary).toBe('Funding 0,01% x 2')
  })

  it('tanpa profil dan tanpa isian, interval bawaan 8 jam', () => {
    const noProfile = analyze(caseA({ feeMaker: '0,02', feeTaker: '0,05', mmr: '0,5', stepSize: '0,001' }), null)
    expect(noProfile.advancedSummary).toBe('Funding 0,01% x 3')
  })

  it('Entry dan TP Taker (model referensi)', () => {
    const { result } = complete(caseA({ entryOrder: 'taker', takeProfitOrder: 'taker' }))
    expect(fx(result.result.tp.totalFee)).toBe('5.13')
    expect(fx(result.result.sl.totalFee)).toBe('4.93')
    expect(fx(result.result.tp.net)).toBe('292.18')
    expect(fx(result.result.sl.net)).toBe('-106.02')
    expect(fx(result.result.riskReward)).toBe('2.76')
    expect(fx(result.result.breakEven)).toBe('60078.04')
    expect(fx(result.result.liquidation.cross.price)).toBe('36150.44')
    expect(fx(result.result.liquidation.isolated.price)).toBe('54346.91')
  })
})

describe('basis persen batas rugi dan posisi lain (CP-7)', () => {
  const withOther = () => caseA({ sizingMode: 'risk', maxLoss: '2', otherMargin: '300', otherLoss: '50' })

  it('persen mengacu pada Saldo Dompet Total bila panel posisi lain terisi', () => {
    const { result } = complete(withOther())
    expect(result.maxLoss).toMatchObject({ baseIsTotal: true })
    expect(fx(result.maxLoss?.base ?? null)).toBe('2300.00')
    expect(fx(result.maxLoss?.usdt ?? null)).toBe('46.00')
    expect(result.result.quantity.toString()).toBe('0.036')
    expect(fx(result.result.notional)).toBe('2160.00')
    expect(fx(result.result.tp.net)).toBe('128.06')
    expect(fx(result.result.sl.net, 4)).toBe('-45.3384')
  })

  it('total risiko gabungan dari rugi SL dan rugi posisi lain', () => {
    const { result } = complete(withOther())
    expect(fx(result.result.otherPositions?.walletBalanceTotal ?? null)).toBe('2300.00')
    expect(fx(result.result.otherPositions?.totalRisk ?? null, 4)).toBe('95.3384')
    expect(fx(result.result.otherPositions?.totalRiskPct ?? null, 4)).toBe('4.1451')
  })

  it('tanpa posisi lain, basis adalah Saldo Tersedia dan Q 0,031', () => {
    const { result } = complete(caseA({ sizingMode: 'risk', maxLoss: '2' }))
    expect(result.maxLoss?.baseIsTotal).toBe(false)
    expect(result.result.quantity.toString()).toBe('0.031')
    expect(result.result.otherPositions).toBeNull()
  })

  it('ringkasan posisi lain, dan salah satu kolom kosong dianggap 0', () => {
    expect(analyze(withOther()).otherSummary).toBe('Margin 300 USDT, rugi 50 USDT')
    expect(analyze(caseA({ otherMargin: '300' })).otherSummary).toBe('Margin 300 USDT, rugi 0 USDT')
    expect(analyze(caseA()).otherSummary).toBe('Kosong')
  })

  it('untuk mode Manual, posisi lain hanya menambah ringkasan risiko', () => {
    const { result } = complete(caseA({ otherMargin: '300', otherLoss: '50' }))
    expect(result.result.quantity.toString()).toBe('0.083')
    expect(fx(result.result.otherPositions?.totalRisk ?? null, 4)).toBe('154.5302')
    expect(fx(result.result.otherPositions?.totalRiskPct ?? null, 4)).toBe('6.7187')
  })
})

describe('validasi galat (menahan hasil)', () => {
  const messageOf = (form: FuturesForm, field: string) => errorsOf(form).find((issue) => issue.field === field)?.message

  it('Long: SL harus di bawah entry dan TP di atas entry', () => {
    expect(messageOf(caseA({ stopLoss: '61000' }), 'stopLoss')).toBe(
      'Stop Loss harus lebih rendah dari harga entry untuk posisi Long.',
    )
    expect(messageOf(caseA({ takeProfit: '59000' }), 'takeProfit')).toBe(
      'Take Profit harus lebih tinggi dari harga entry untuk posisi Long.',
    )
    expect(messageOf(caseA({ stopLoss: '60000' }), 'stopLoss')).toContain('lebih rendah')
  })

  it('Short: SL harus di atas entry dan TP di bawah entry', () => {
    expect(messageOf(caseC({ stopLoss: '59000' }), 'stopLoss')).toBe(
      'Stop Loss harus lebih tinggi dari harga entry untuk posisi Short.',
    )
    expect(messageOf(caseC({ takeProfit: '61000' }), 'takeProfit')).toBe(
      'Take Profit harus lebih rendah dari harga entry untuk posisi Short.',
    )
  })

  it('menahan hasil saat ada galat urutan harga', () => {
    expect(run(caseA({ stopLoss: '61000' })).status).toBe('invalid')
  })

  it('saldo, leverage, margin, dan harga tidak positif', () => {
    expect(messageOf(caseA({ balance: '0' }), 'balance')).toBe('Saldo Tersedia harus lebih besar dari 0.')
    expect(messageOf(caseA({ leverage: '0' }), 'leverage')).toBe('Leverage harus lebih besar dari 0.')
    expect(messageOf(caseA({ leverage: '0,5' }), 'leverage')).toBe('Leverage minimal 1x.')
    expect(messageOf(caseA({ margin: '0' }), 'margin')).toBe('Margin Awal harus lebih besar dari 0.')
    expect(messageOf(caseA({ entry: '-1' }), 'entry')).toBe('Harga Entry harus lebih besar dari 0.')
  })

  it('margin Manual melebihi saldo: disarankan mengurangi margin (keputusan A3)', () => {
    expect(messageOf(caseA({ margin: '2500' }), 'margin')).toBe(
      'Margin Awal melebihi Saldo Tersedia. Kurangi margin hingga maksimum 2.000 USDT.',
    )
    expect(run(caseA({ margin: '2500' })).status).toBe('invalid')
    expect(run(caseA({ margin: '2000' })).status).toBe('complete')
  })

  it('batas rugi: persen tidak boleh lebih dari 100, nol atau negatif ditolak', () => {
    const risk = (maxLoss: string, maxLossUnit: 'pct' | 'usdt' = 'pct') => caseA({ sizingMode: 'risk', maxLoss, maxLossUnit })
    expect(messageOf(risk('101'), 'maxLoss')).toBe('Batas Rugi tidak boleh lebih dari 100% saldo.')
    expect(messageOf(risk('0'), 'maxLoss')).toBe('Batas Rugi harus lebih besar dari 0.')
    expect(messageOf(risk('-1', 'usdt'), 'maxLoss')).toBe('Batas Rugi harus lebih besar dari 0.')
    expect(errorsOf(risk('5000', 'usdt'))).toEqual([])
  })

  it('fee, MMR, dan step size di luar rentang', () => {
    expect(messageOf(caseA({ feeMaker: '-1' }), 'feeMaker')).toBe('Fee Maker tidak boleh negatif.')
    expect(messageOf(caseA({ feeTaker: '101' }), 'feeTaker')).toBe('Fee Taker tidak boleh lebih dari 100.')
    expect(messageOf(caseA({ mmr: '120' }), 'mmr')).toBe('MMR tidak boleh lebih dari 100.')
    expect(messageOf(caseA({ stepSize: '0' }), 'stepSize')).toBe('Step Size harus lebih besar dari 0.')
  })

  it('MMR ditambah Fee Taker harus kurang dari 100 (CP-20)', () => {
    // 60 + 39 = 99 lolos; tepat 100 dan di atasnya ditolak karena penyebut likuidasi tidak positif.
    expect(messageOf(caseA({ mmr: '60', feeTaker: '39' }), 'mmr')).toBeUndefined()
    expect(messageOf(caseA({ mmr: '60', feeTaker: '40' }), 'mmr')).toBe('MMR ditambah Fee Taker harus kurang dari 100%.')
    expect(messageOf(caseA({ mmr: '60', feeTaker: '45' }), 'mmr')).toBe('MMR ditambah Fee Taker harus kurang dari 100%.')
    expect(run(caseA({ mmr: '60', feeTaker: '40' })).status).toBe('invalid')
  })

  it('funding rate, durasi, interval, minimal notional, dan posisi lain tidak sah', () => {
    expect(messageOf(caseA({ fundingRate: '101' }), 'fundingRate')).toBe('Funding Rate harus di antara -100% dan 100%.')
    expect(messageOf(caseA({ fundingRate: '-0,01' }), 'fundingRate')).toBeUndefined()
    expect(messageOf(caseA({ holdHours: '-1' }), 'holdHours')).toBe('Durasi tahan tidak boleh negatif.')
    expect(messageOf(caseA({ fundingInterval: '0' }), 'fundingInterval')).toBe('Interval funding harus lebih besar dari 0.')
    expect(messageOf(caseA({ minNotional: '-5' }), 'minNotional')).toBe('Minimal notional tidak boleh negatif.')
    expect(messageOf(caseA({ otherMargin: '-1' }), 'otherMargin')).toBe('Margin posisi lain tidak boleh negatif.')
    expect(messageOf(caseA({ otherLoss: 'abc' }), 'otherLoss')).toContain('Rugi posisi lain:')
  })
})

describe('galat dan peringatan dari engine', () => {
  it('ukuran posisi 0 (margin terlalu kecil) tampil sebagai galat pada kolom margin', () => {
    const evaluation = run(caseA({ margin: '1' }))
    expect(evaluation.status).toBe('invalid')
    const issue = analyze(caseA({ margin: '1' })).issues.find((item) => item.field === 'margin')
    expect(issue?.message).toContain('Step Size')
  })

  it('Manajemen Risiko dengan batas rugi terlalu kecil', () => {
    const issues = analyze(caseA({ sizingMode: 'risk', maxLossUnit: 'usdt', maxLoss: '1' })).issues
    expect(issues.find((item) => item.field === 'maxLoss')?.message).toContain('dekatkan SL')
  })

  it('kekurangan margin pada Manajemen Risiko: peringatan dengan saran leverage, hasil tetap tampil', () => {
    const evaluation = complete(caseA({ sizingMode: 'risk', maxLossUnit: 'usdt', maxLoss: '1000' }))
    expect(evaluation.warnings.map((item) => item.field)).toEqual(['leverage'])
    expect(evaluation.warnings[0]?.message).toContain('Leverage minimal yang disarankan: 24x.')
  })

  it('minimal notional dari isian atau profil memberi peringatan', () => {
    expect(complete(caseA({ minNotional: '5000' })).warnings.map((item) => item.field)).toEqual(['minNotional'])
    const withMin: CryptoProfile = { ...profile, futures: { ...profile.futures!, minNotional: 5000 } }
    expect(complete(caseA(), withMin).warnings.map((item) => item.field)).toEqual(['minNotional'])
    expect(complete(caseA({ minNotional: '1' }), withMin).warnings).toEqual([])
  })

  it('Liquidation Guard: leverage 50x pada Long menandai Isolated terlanggar', () => {
    const { result } = complete(caseA({ leverage: '50', margin: '100' }))
    expect(result.result.liquidation.guard.danger).toBe(true)
    expect(result.result.liquidation.guard.violated).toEqual(['isolated'])
    expect(fx(result.result.liquidation.guard.nearestPrice)).toBe('59155.35')
  })

  it('isu yang sama dari analisis dan engine tidak digandakan', () => {
    const issues = analyze(caseA({ margin: '2500' })).issues.filter((item) => item.field === 'margin')
    expect(issues).toHaveLength(1)
  })
})

describe('resolveFuturesDefaults', () => {
  it('tanpa profil: kosong', () => {
    expect(resolveFuturesDefaults(null)).toMatchObject({ profileName: null, missingFutures: false, stepSize: null })
  })

  it('profil crypto tanpa konfigurasi futures: missingFutures dan parameter menjadi wajib', () => {
    const noFutures: CryptoProfile = { ...profile, futures: undefined }
    expect(resolveFuturesDefaults(noFutures)).toMatchObject({ profileName: 'Exchange X', missingFutures: true })
    expect(run(caseA(), noFutures)).toEqual({ status: 'incomplete', missing: ['Fee Maker', 'Fee Taker', 'MMR', 'Step Size'] })
  })

  it('profil dengan futures: seluruh parameter terisi', () => {
    const defaults = resolveFuturesDefaults(profile)
    expect(defaults.feeMakerPct?.toString()).toBe('0.02')
    expect(defaults.feeTakerPct?.toString()).toBe('0.05')
    expect(defaults.mmrPct?.toString()).toBe('0.5')
    expect(defaults.stepSize?.toString()).toBe('0.001')
    expect(defaults.fundingIntervalHours?.toString()).toBe('8')
    expect(defaults.minNotional).toBeNull()
  })
})