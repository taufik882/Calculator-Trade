import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import { evaluateFutures } from '../evaluate'
import { caseB, caseC, fx, futuresInput } from './helpers'

/*
 * Nilai harapan dari PRD bagian 13.3 dan model referensi Python eksak (Fraction), bukan dari
 * kode yang diuji (CP-11). Uang dibulatkan dua desimal sesuai PRD.
 */
function solve(input = futuresInput()) {
  const outcome = evaluateFutures(input)
  if (!outcome.result) throw new Error(`Tidak ada hasil: ${JSON.stringify(outcome.issues)}`)
  return { result: outcome.result, issues: outcome.issues }
}

describe('kasus PRD 13.3 A: Long, Manual, margin 500', () => {
  const { result, issues } = solve()

  it('kartu ringkasan', () => {
    expect(result.quantity.toString()).toBe('0.083')
    expect(fx(result.notional)).toBe('4980.00')
    expect(fx(result.initialMargin)).toBe('498.00')
    expect(fx(result.freeBalance)).toBe('1502.00')
    expect(fx(result.effectiveLeverage)).toBe('2.49')
    expect(result.exchangeLeverage.toString()).toBe('10')
    expect(result.riskPerUnit).toBeNull()
    expect(issues).toEqual([])
  })

  it('PnL berlapis sisi TP', () => {
    expect(fx(result.tp.gross)).toBe('298.80')
    expect(fx(result.tp.totalFee)).toBe('2.05')
    expect(fx(result.tp.netBeforeFunding)).toBe('296.75')
    expect(fx(result.tp.funding)).toBe('-1.49')
    expect(fx(result.tp.net)).toBe('295.25')
    expect(fx(result.tp.roe)).toBe('59.29')
  })

  it('PnL berlapis sisi SL', () => {
    expect(fx(result.sl.gross)).toBe('-99.60')
    expect(fx(result.sl.totalFee)).toBe('3.44')
    expect(fx(result.sl.netBeforeFunding)).toBe('-103.04')
    expect(fx(result.sl.funding)).toBe('-1.49')
    expect(fx(result.sl.net)).toBe('-104.53')
    expect(fx(result.sl.roe)).toBe('-20.99')
  })

  it('RR, harga impas, funding, dan likuidasi', () => {
    expect(fx(result.riskReward)).toBe('2.82')
    expect(fx(result.breakEven)).toBe('60060.03')
    expect(result.fundingIntervals.toString()).toBe('3')
    expect(fx(result.liquidation.cross.price)).toBe('36132.34')
    expect(fx(result.liquidation.cross.distancePct, 4)).toBe('39.7794')
    expect(fx(result.liquidation.isolated.price)).toBe('54328.81')
    expect(fx(result.liquidation.isolated.distancePct, 4)).toBe('9.4520')
    expect(result.liquidation.cross.status).toBe('safe')
    expect(result.liquidation.isolated.status).toBe('safe')
    expect(result.liquidation.guard).toMatchObject({ danger: false, violated: [] })
    expect(fx(result.liquidation.guard.nearestPrice)).toBe('54328.81')
  })
})

describe('kasus PRD 13.3 B: Long, Manajemen Risiko, batas rugi 40 USDT', () => {
  const { result } = solve(caseB())

  it('ukuran posisi dan kartu ringkasan', () => {
    expect(fx(result.riskPerUnit)).toBe('1259.40')
    expect(result.quantity.toString()).toBe('0.031')
    expect(fx(result.notional)).toBe('1860.00')
    expect(fx(result.initialMargin)).toBe('186.00')
    expect(fx(result.effectiveLeverage)).toBe('0.93')
  })

  it('net akhir TP dan SL, SL di bawah batas rugi 40', () => {
    expect(fx(result.tp.net)).toBe('110.28')
    expect(fx(result.sl.net)).toBe('-39.04')
    expect(result.sl.net.abs().lt(40)).toBe(true)
    expect(fx(result.riskReward)).toBe('2.82')
  })

  it('likuidasi Cross: tidak terlikuidasi (harga kurang dari atau sama dengan 0)', () => {
    expect(result.liquidation.cross).toEqual({ mode: 'cross', price: null, distancePct: null, status: 'never' })
    expect(fx(result.liquidation.isolated.price)).toBe('54328.81')
    expect(fx(result.liquidation.guard.nearestPrice)).toBe('54328.81')
    expect(result.liquidation.guard.danger).toBe(false)
  })
})

describe('kasus PRD 13.3 C: Short, Manual, margin 500', () => {
  const { result } = solve(caseC())

  it('kartu ringkasan', () => {
    expect(result.quantity.toString()).toBe('0.083')
    expect(fx(result.notional)).toBe('4980.00')
    expect(fx(result.effectiveLeverage)).toBe('2.49')
  })

  it('PnL berlapis: funding berupa pendapatan', () => {
    expect(fx(result.tp.gross)).toBe('298.80')
    expect(fx(result.tp.totalFee)).toBe('1.93')
    expect(fx(result.tp.netBeforeFunding)).toBe('296.87')
    expect(fx(result.tp.funding)).toBe('1.49')
    expect(fx(result.tp.net)).toBe('298.36')
    expect(fx(result.tp.roe)).toBe('59.91')
    expect(fx(result.sl.gross)).toBe('-99.60')
    expect(fx(result.sl.totalFee)).toBe('3.54')
    expect(fx(result.sl.netBeforeFunding)).toBe('-103.14')
    expect(fx(result.sl.net)).toBe('-101.64')
    expect(fx(result.sl.roe)).toBe('-20.41')
  })

  it('RR, harga impas, dan likuidasi', () => {
    expect(fx(result.riskReward)).toBe('2.94')
    expect(fx(result.breakEven)).toBe('59976.01')
    expect(fx(result.liquidation.cross.price)).toBe('83624.45')
    expect(fx(result.liquidation.cross.distancePct, 4)).toBe('39.3741')
    expect(fx(result.liquidation.isolated.price)).toBe('65627.05')
    expect(fx(result.liquidation.isolated.distancePct, 4)).toBe('9.3784')
    expect(fx(result.liquidation.guard.nearestPrice)).toBe('65627.05') // Short: yang terendah
    expect(result.liquidation.guard.danger).toBe(false)
  })
})

describe('Manajemen Risiko dengan funding sadar-tanda (keputusan A2)', () => {
  const risk = (overrides: Parameters<typeof futuresInput>[0]) =>
    futuresInput({ sizing: { mode: 'risk', maxLoss: new D(40) }, ...overrides })
  const short = { direction: 'short', stopLoss: new D(61200), takeProfit: new D(56400) } as const

  it('Short dengan FR positif (funding pendapatan): Q 0,032 dan net SL -39,19', () => {
    const { result } = solve(risk(short))
    expect(result.quantity.toString()).toBe('0.032')
    expect(fx(result.notional)).toBe('1920.00')
    expect(fx(result.tp.net)).toBe('115.03')
    expect(fx(result.sl.net)).toBe('-39.19')
    expect(fx(result.riskReward)).toBe('2.94')
    expect(fx(result.breakEven)).toBe('59976.01')
    expect(fx(result.liquidation.cross.price)).toBe('121818.00')
    expect(fx(result.liquidation.isolated.price)).toBe('65627.05')
  })

  it('Short dengan FR negatif (funding beban): Q 0,031', () => {
    const { result } = solve(risk({ ...short, fundingRatePct: new D('-0.01') }))
    expect(result.quantity.toString()).toBe('0.031')
    expect(fx(result.tp.net)).toBe('110.32')
    expect(fx(result.sl.net)).toBe('-39.08')
    expect(fx(result.breakEven)).toBe('59940.03')
    expect(fx(result.liquidation.cross.price)).toBe('123805.20')
    expect(fx(result.liquidation.isolated.price)).toBe('65609.15')
  })

  it('Long dengan FR negatif (funding pendapatan): Q 0,032', () => {
    const { result } = solve(risk({ fundingRatePct: new D('-0.01') }))
    expect(result.quantity.toString()).toBe('0.032')
    expect(fx(result.tp.net)).toBe('114.98')
    expect(fx(result.sl.net)).toBe('-39.15')
    expect(fx(result.breakEven)).toBe('60024.01')
    expect(result.liquidation.cross.status).toBe('never')
    expect(fx(result.liquidation.isolated.price)).toBe('54310.71')
  })
})

describe('variasi funding pada mode Manual (model referensi)', () => {
  it('tanpa interval (k = 0): tidak ada funding', () => {
    const { result } = solve(futuresInput({ fundingIntervals: new D(0) }))
    expect(fx(result.fundingNominal)).toBe('0.00')
    expect(fx(result.tp.net)).toBe('296.75')
    expect(fx(result.sl.net)).toBe('-103.04')
    expect(fx(result.riskReward)).toBe('2.88')
    expect(fx(result.breakEven)).toBe('60042.02')
    expect(fx(result.liquidation.cross.price)).toBe('36114.24')
    expect(fx(result.liquidation.isolated.price)).toBe('54310.71')
  })

  it('Short dengan FR 0', () => {
    const { result } = solve({ ...caseC(), fundingRatePct: new D(0) })
    expect(fx(result.tp.net)).toBe('296.87')
    expect(fx(result.sl.net)).toBe('-103.14')
    expect(fx(result.breakEven)).toBe('59958.02')
    expect(fx(result.liquidation.cross.price)).toBe('83624.45')
  })

  it('Long dengan FR negatif: pendapatan tidak menambah jaminan likuidasi', () => {
    const { result } = solve(futuresInput({ fundingRatePct: new D('-0.01') }))
    expect(fx(result.fundingNominal)).toBe('1.49')
    expect(fx(result.tp.net)).toBe('298.24')
    expect(fx(result.sl.net)).toBe('-101.54')
    expect(fx(result.breakEven)).toBe('60024.01')
    expect(fx(result.liquidation.cross.price)).toBe('36114.24')
    expect(fx(result.liquidation.isolated.price)).toBe('54310.71')
  })

  it('Short dengan FR negatif: beban funding', () => {
    const { result } = solve({ ...caseC(), fundingRatePct: new D('-0.01') })
    expect(fx(result.fundingNominal)).toBe('-1.49')
    expect(fx(result.tp.net)).toBe('295.37')
    expect(fx(result.sl.net)).toBe('-104.63')
    expect(fx(result.breakEven)).toBe('59940.03')
    expect(fx(result.liquidation.cross.price)).toBe('83606.55')
    expect(fx(result.liquidation.isolated.price)).toBe('65609.15')
  })
})

describe('Liquidation Guard memakai harga terdekat entry (keputusan A1)', () => {
  it('Long leverage 50x: hanya Isolated terlanggar, SL berada di bawah likuidasi Isolated', () => {
    const { result } = solve(futuresInput({ leverage: new D(50), sizing: { mode: 'manual', margin: new D(100) } }))
    expect(fx(result.initialMargin)).toBe('99.60')
    expect(fx(result.liquidation.cross.price)).toBe('36132.34')
    expect(fx(result.liquidation.isolated.price)).toBe('59155.35')
    expect(fx(result.liquidation.isolated.distancePct, 4)).toBe('1.4077')
    expect(result.liquidation.cross.status).toBe('safe')
    expect(result.liquidation.isolated.status).toBe('danger')
    expect(result.liquidation.guard.danger).toBe(true)
    expect(result.liquidation.guard.violated).toEqual(['isolated'])
    expect(fx(result.liquidation.guard.nearestPrice)).toBe('59155.35')
  })

  it('Short leverage 50x: hanya Isolated terlanggar; harga terdekat adalah yang terendah', () => {
    const { result } = solve({ ...caseC(), leverage: new D(50), sizing: { mode: 'manual', margin: new D(100) } })
    expect(fx(result.liquidation.cross.price)).toBe('83624.45')
    expect(fx(result.liquidation.isolated.price)).toBe('60853.31')
    expect(result.liquidation.guard.violated).toEqual(['isolated'])
    expect(fx(result.liquidation.guard.nearestPrice)).toBe('60853.31')
  })

  it('Long dengan saldo 100: kedua mode terlanggar, harga terdekat adalah yang tertinggi', () => {
    const { result } = solve(
      futuresInput({ balance: new D(100), leverage: new D(50), sizing: { mode: 'manual', margin: new D(100) } }),
    )
    expect(fx(result.liquidation.cross.price)).toBe('59150.51')
    expect(fx(result.liquidation.isolated.price)).toBe('59155.35')
    expect(result.liquidation.guard.violated).toEqual(['cross', 'isolated'])
    expect(fx(result.liquidation.guard.nearestPrice)).toBe('59155.35')
  })

  it('Short dengan saldo 100: kedua mode terlanggar, harga terdekat adalah yang terendah', () => {
    const { result } = solve({
      ...caseC(),
      balance: new D(100),
      leverage: new D(50),
      sizing: { mode: 'manual', margin: new D(100) },
    })
    expect(fx(result.liquidation.cross.price)).toBe('60858.10')
    expect(fx(result.liquidation.isolated.price)).toBe('60853.31')
    expect(result.liquidation.guard.violated).toEqual(['cross', 'isolated'])
    expect(fx(result.liquidation.guard.nearestPrice)).toBe('60853.31')
  })

  it('leverage 1x: Cross tidak terlikuidasi, Isolated sangat jauh', () => {
    const { result } = solve(futuresInput({ leverage: new D(1), sizing: { mode: 'manual', margin: new D(1000) } }))
    expect(result.quantity.toString()).toBe('0.016')
    expect(fx(result.notional)).toBe('960.00')
    expect(result.liquidation.cross.status).toBe('never')
    expect(fx(result.liquidation.isolated.price)).toBe('30.17')
    expect(fx(result.liquidation.isolated.distancePct, 4)).toBe('99.9497')
    expect(result.liquidation.guard.danger).toBe(false)
  })
})

describe('guard yang menahan hasil', () => {
  it('leverage di bawah 1', () => {
    const outcome = evaluateFutures(futuresInput({ leverage: new D('0.5') }))
    expect(outcome.result).toBeNull()
    expect(outcome.issues).toEqual([{ field: 'leverage', severity: 'error', message: 'Leverage minimal 1x.' }])
  })

  it('Manual: margin melebihi saldo disarankan dikurangi, bukan menaikkan leverage', () => {
    const outcome = evaluateFutures(futuresInput({ sizing: { mode: 'manual', margin: new D(2500) } }))
    expect(outcome.result).toBeNull()
    expect(outcome.issues).toEqual([
      {
        field: 'margin',
        severity: 'error',
        message: 'Margin Awal melebihi Saldo Tersedia. Kurangi margin hingga maksimum 2.000 USDT.',
      },
    ])
  })

  it('Manual: margin tepat sama dengan saldo diperbolehkan', () => {
    const outcome = evaluateFutures(futuresInput({ sizing: { mode: 'manual', margin: new D(2000) } }))
    expect(outcome.result?.quantity.toString()).toBe('0.333')
  })

  it('Manual: ukuran posisi 0 bila margin terlalu kecil', () => {
    const outcome = evaluateFutures(futuresInput({ sizing: { mode: 'manual', margin: new D(1) } }))
    expect(outcome.result).toBeNull()
    expect(outcome.issues[0]).toMatchObject({ field: 'margin', severity: 'error' })
    expect(outcome.issues[0]?.message).toContain('Step Size')
  })

  it('Manajemen Risiko: ukuran posisi 0 bila batas rugi terlalu kecil', () => {
    const outcome = evaluateFutures(futuresInput({ sizing: { mode: 'risk', maxLoss: new D(1) } }))
    expect(outcome.result).toBeNull()
    expect(outcome.issues[0]).toMatchObject({ field: 'maxLoss', severity: 'error' })
    expect(outcome.issues[0]?.message).toContain('dekatkan SL')
  })
})

describe('peringatan non-blokir', () => {
  it('Manajemen Risiko: margin kurang dari kebutuhan memberi saran leverage minimal', () => {
    const outcome = evaluateFutures(futuresInput({ sizing: { mode: 'risk', maxLoss: new D(1000) } }))
    expect(outcome.result?.quantity.toString()).toBe('0.794')
    expect(fx(outcome.result?.initialMargin ?? null)).toBe('4764.00')
    expect(outcome.issues).toEqual([
      {
        field: 'leverage',
        severity: 'warning',
        message:
          'Margin yang dibutuhkan 4.764 USDT melebihi Saldo Tersedia 2.000 USDT. Leverage minimal yang disarankan: 24x.',
      },
    ])
  })

  it('nilai kontrak di bawah minimal notional', () => {
    const outcome = evaluateFutures(futuresInput({ minNotional: new D(5000) }))
    expect(outcome.result).not.toBeNull()
    expect(outcome.issues).toEqual([
      {
        field: 'minNotional',
        severity: 'warning',
        message: 'Nilai kontrak 4.980 USDT di bawah minimal notional 5.000 USDT.',
      },
    ])
    expect(evaluateFutures(futuresInput({ minNotional: new D(4980) })).issues).toEqual([])
  })
})

describe('posisi lain (versi ringan)', () => {
  it('total risiko gabungan dan saldo dompet total', () => {
    const { result } = solve(futuresInput({ otherPositions: { margin: new D(300), lossIfStopped: new D(50) } }))
    expect(fx(result.otherPositions?.walletBalanceTotal ?? null)).toBe('2300.00')
    expect(fx(result.otherPositions?.totalRisk ?? null, 4)).toBe('154.5302')
    expect(fx(result.otherPositions?.totalRiskPct ?? null, 4)).toBe('6.7187')
  })

  it('tanpa posisi lain, hasilnya null', () => {
    expect(solve().result.otherPositions).toBeNull()
  })
})

describe('argumen tidak sah (kesalahan pemrograman)', () => {
  it.each([
    ['Long dengan SL di atas entry', { stopLoss: new D(61000) }],
    ['Long dengan TP di bawah entry', { takeProfit: new D(59000) }],
    ['saldo nol', { balance: new D(0) }],
    ['step size nol', { stepSize: new D(0) }],
    ['interval funding pecahan', { fundingIntervals: new D('2.5') }],
    ['interval funding negatif', { fundingIntervals: new D(-1) }],
  ])('%s melempar RangeError', (_label, overrides) => {
    expect(() => evaluateFutures(futuresInput(overrides))).toThrow(RangeError)
  })

  it('Short dengan SL di bawah entry', () => {
    expect(() => evaluateFutures({ ...caseC(), stopLoss: new D(59000) })).toThrow(RangeError)
  })

  it('MMR dan fee SL yang membuat penyebut likuidasi tidak positif', () => {
    expect(() => evaluateFutures(futuresInput({ mmrPct: new D(60), stopLossFeePct: new D(45) }))).toThrow(RangeError)
  })
})