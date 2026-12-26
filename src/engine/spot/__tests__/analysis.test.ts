import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import { analyzeSpot } from '../analysis'
import type { AnalysisInput, PovResult, ScenarioResult } from '../analysis'
import { SAHAM_LOT_SIZE } from '../execution'

/*
 * Nilai harapan dari PRD 13.1 dan 13.2 serta model referensi Python eksak (Fraction), bukan dari
 * kode yang diuji (CP-11). Uang dibulatkan dua desimal sesuai PRD.
 */
const fx = (value: Dec | null, dp = 2) => value?.toFixed(dp, D.ROUND_HALF_UP) ?? null
const nums = (values: number[]) => values.map((value) => new D(value))

/** Kasus A PRD 13.1: saham, modal Rp100 juta, SL 900, TP 1.800, fee 0,15% dan 0,25%, fraksi BEI aktif. */
function sahamInput(overrides: Partial<AnalysisInput> = {}): AnalysisInput {
  return {
    capital: new D(100_000_000),
    stopLoss: new D(900),
    feeBuyPct: new D('0.15'),
    feeSellPct: new D('0.25'),
    unitStep: SAHAM_LOT_SIZE,
    warning: { kind: 'saham' },
    entries: nums([1480, 1390, 1120, 1020]),
    convictions: null,
    customPercents: null,
    takeProfits: nums([1800]),
    splits: nums([1]),
    scenarios: ['equalRisk', 'fix', 'pyramid'],
    grid: { method: 'geometric', rounding: { kind: 'bei' } },
    ...overrides,
  }
}

function scenario(result: ReturnType<typeof analyzeSpot>, key: ScenarioResult['key']): ScenarioResult {
  const found = result.scenarios.find((item) => item.key === key)
  if (!found) throw new Error(`Skenario tidak ditemukan: ${key}`)
  return found
}

/** Lot per level pada rencana terisi penuh (kelipatan 100 lembar). */
const lots = (pov: PovResult) => pov.plan.execution.fills.map((fill) => fill.multiples.toString())
const summary = (pov: PovResult) => {
  const { execution, risk } = pov.plan
  return {
    units: execution.totalUnits.toString(),
    cost: fx(execution.totalCost),
    remaining: fx(execution.remainingCash),
    average: fx(execution.averagePrice),
    loss: fx(risk.stopLossLoss),
    profit: fx(risk.takeProfitProfit),
    rr: fx(risk.riskReward, 4),
  }
}

describe('kasus PRD 13.1: PoV 1 dan PoV 2', () => {
  const result = analyzeSpot(sahamInput())

  it('grid PoV 2 geometrik: titik tengah dibulatkan ke fraksi Rp5', () => {
    expect(result.grid?.raw.map((price) => fx(price))).toEqual(['1480.00', '1307.30', '1154.75', '1020.00'])
    expect(result.grid?.prices.map((price) => price.toString())).toEqual(['1480', '1305', '1155', '1020'])
  })

  it('PoV 1 Equal Risk: bobot, lot, dan metrik', () => {
    const pov = scenario(result, 'equalRisk').pov1
    expect(pov.weights.map((weight) => fx(weight.times(100)))).toEqual(['13.44', '14.95', '26.82', '44.79'])
    expect(lots(pov)).toEqual(['90', '107', '239', '438'])
    expect(summary(pov)).toEqual({
      units: '87400',
      cost: '99786455.50',
      remaining: '213544.50',
      average: '1140.01',
      loss: '21323105.50',
      profit: '57140244.50',
      rr: '2.6797',
    })
  })

  it('PoV 1 Fix', () => {
    const pov = scenario(result, 'fix').pov1
    expect(lots(pov)).toEqual(['168', '179', '222', '244'])
    expect(summary(pov)).toMatchObject({
      units: '81300',
      cost: '99646245.50',
      remaining: '353754.50',
      average: '1223.83',
      loss: '26659170.50',
      profit: '46327904.50',
      rr: '1.7378',
    })
  })

  it('PoV 2 Equal Risk (Opsi B, C = 1)', () => {
    const pov = scenario(result, 'equalRisk').pov2!
    expect(lots(pov)).toEqual(['91', '131', '208', '442'])
    expect(summary(pov)).toEqual({
      units: '87200',
      cost: '99821007.25',
      remaining: '178992.75',
      average: '1143.02',
      loss: '21537207.25',
      profit: '56746592.75',
      rr: '2.6348',
    })
  })

  it('selisih terisi penuh PoV 1 dikurangi PoV 2: harga rata-rata -3,01 dan RR +0,04', () => {
    const delta = scenario(result, 'equalRisk').fullFillDelta!
    expect(fx(delta.averagePrice)).toBe('-3.01')
    expect(fx(delta.riskReward)).toBe('0.04')
    expect(fx(delta.averagePrice, 4)).toBe('-3.0103')
    expect(fx(delta.riskReward, 4)).toBe('0.0449')
  })

  it('skenario lain pada PoV 2 (model referensi)', () => {
    expect(lots(scenario(result, 'fix').pov2!)).toEqual(['168', '191', '216', '244'])
    expect(lots(scenario(result, 'pyramid').pov1)).toEqual(['67', '143', '267', '391'])
    expect(lots(scenario(result, 'pyramid').pov2!)).toEqual(['67', '153', '259', '391'])
    expect(fx(scenario(result, 'fix').fullFillDelta!.averagePrice, 4)).toBe('7.3968')
    expect(fx(scenario(result, 'pyramid').fullFillDelta!.riskReward, 4)).toBe('-0.0213')
  })
})

describe('Partial Fill Matrix PRD 13.1 (Equal Risk)', () => {
  const result = analyzeSpot(sahamInput({ scenarios: ['equalRisk'] }))
  const rows = (pov: PovResult) =>
    pov.matrix.map((row) => ({
      k: row.k,
      trigger: row.triggerPrice.toString(),
      lot: row.totalUnits.div(100).toString(),
      capital: fx(row.activeNetCapital),
      average: fx(row.averagePrice),
      loss: fx(row.stopLossLoss),
      profit: fx(row.takeProfitProfit),
      rr: fx(row.riskReward),
    }))

  it('PoV 1', () => {
    expect(rows(scenario(result, 'equalRisk').pov1)).toEqual([
      { k: 1, trigger: '1480', lot: '90', capital: '13339980.00', average: '1480.00', loss: '5260230.00', profit: '2819520.00', rr: '0.54' },
      { k: 2, trigger: '1390', lot: '197', capital: '28235289.50', average: '1431.12', loss: '10549614.50', profit: '7136060.50', rr: '0.68' },
      { k: 3, trigger: '1120', lot: '436', capital: '55043441.50', average: '1260.57', loss: '15901541.50', profit: '23240358.50', rr: '1.46' },
      { k: 4, trigger: '1020', lot: '874', capital: '99786455.50', average: '1140.01', loss: '21323105.50', profit: '57140244.50', rr: '2.68' },
    ])
  })

  it('PoV 2', () => {
    expect(rows(scenario(result, 'equalRisk').pov2!)).toEqual([
      { k: 1, trigger: '1480', lot: '91', capital: '13488202.00', average: '1480.00', loss: '5318677.00', profit: '2850848.00', rr: '0.54' },
      { k: 2, trigger: '1305', lot: '222', capital: '30609345.25', average: '1376.73', loss: '10679295.25', profit: '9250754.75', rr: '0.87' },
      { k: 3, trigger: '1155', lot: '430', capital: '54669381.25', average: '1269.48', loss: '16066131.25', profit: '22537118.75', rr: '1.40' },
      { k: 4, trigger: '1020', lot: '872', capital: '99821007.25', average: '1143.02', loss: '21537207.25', profit: '56746592.75', rr: '2.63' },
    ])
  })

  it('bobot tidak dinormalisasi ulang: sisa kas pada level pertama terlihat', () => {
    const first = scenario(result, 'equalRisk').pov1.matrix[0]!
    expect(fx(new D(100_000_000).minus(first.activeNetCapital))).toBe('86660020.00')
  })

  it('baris terakhir sama dengan rencana terisi penuh', () => {
    for (const pov of [scenario(result, 'equalRisk').pov1, scenario(result, 'equalRisk').pov2!]) {
      const last = pov.matrix[pov.matrix.length - 1]!
      expect(last.activeNetCapital.equals(pov.plan.execution.totalCost)).toBe(true)
      expect(last.riskReward?.equals(pov.plan.risk.riskReward!)).toBe(true)
    }
  })
})

describe('variasi (model referensi)', () => {
  it('grid aritmetika: PoV 2 Equal Risk dan selisih', () => {
    const result = analyzeSpot(sahamInput({ scenarios: ['equalRisk', 'fix'], grid: { method: 'arithmetic', rounding: { kind: 'bei' } } }))
    expect(result.grid?.prices.map((price) => price.toString())).toEqual(['1480', '1325', '1175', '1020'])
    const equalRisk = scenario(result, 'equalRisk')
    expect(lots(equalRisk.pov2!)).toEqual(['93', '127', '196', '451'])
    expect(summary(equalRisk.pov2!)).toMatchObject({ cost: '99772935.25', average: '1149.06', rr: '2.5479' })
    expect(fx(equalRisk.fullFillDelta!.averagePrice, 4)).toBe('-9.0485')
    expect(lots(scenario(result, 'fix').pov2!)).toEqual(['168', '188', '212', '244'])
  })

  it('Conviction memengaruhi bobot PoV 1 saja, sedangkan PoV 2 netral', () => {
    const result = analyzeSpot(sahamInput({ scenarios: ['equalRisk'], convictions: nums([3, 2, 5, 1]) }))
    const equalRisk = scenario(result, 'equalRisk')
    expect(equalRisk.pov1.weights.map((weight) => fx(weight, 6))).toEqual(['0.161901', '0.119989', '0.538342', '0.179768'])
    expect(lots(equalRisk.pov1)).toEqual(['109', '86', '479', '175'])
    expect(summary(equalRisk.pov1)).toMatchObject({ cost: '99733376.00', average: '1172.96', rr: '2.2414' })
    expect(equalRisk.pov2!.weights.map((weight) => fx(weight, 6))).toEqual(['0.135706', '0.171364', '0.240883', '0.452047'])
    expect(lots(equalRisk.pov2!)).toEqual(['91', '131', '208', '442'])
    expect(fx(equalRisk.fullFillDelta!.averagePrice, 4)).toBe('29.9346')
    expect(fx(equalRisk.fullFillDelta!.riskReward, 4)).toBe('-0.3934')
  })

  it('skenario Custom memakai persentase yang sama pada PoV 2', () => {
    const result = analyzeSpot(sahamInput({ scenarios: ['custom'], customPercents: nums([40, 30, 20, 10]) }))
    const custom = scenario(result, 'custom')
    expect(lots(custom.pov1)).toEqual(['269', '215', '178', '97'])
    expect(summary(custom.pov1)).toMatchObject({ cost: '99676290.50', average: '1311.29', rr: '1.1606' })
    expect(lots(custom.pov2!)).toEqual(['269', '229', '172', '97'])
    expect(summary(custom.pov2!)).toMatchObject({ cost: '99605684.75', average: '1296.69', rr: '1.2394' })
  })

  it('TP bertingkat 20%, 30%, 50%', () => {
    const result = analyzeSpot(
      sahamInput({ scenarios: ['equalRisk'], takeProfits: nums([1600, 1800, 2000]), splits: [new D('0.2'), new D('0.3'), new D('0.5')] }),
    )
    const equalRisk = scenario(result, 'equalRisk')
    expect(summary(equalRisk.pov1)).toMatchObject({ profit: '62407044.50', rr: '2.9267' })
    expect(summary(equalRisk.pov2!)).toMatchObject({ profit: '61993442.75', rr: '2.8784' })
  })

  it('satu level: PoV 2 dinonaktifkan', () => {
    const result = analyzeSpot(sahamInput({ entries: nums([1480]), scenarios: ['equalRisk', 'fix'] }))
    expect(result.grid).toBeNull()
    for (const item of result.scenarios) {
      expect(item.pov2).toBeNull()
      expect(item.fullFillDelta).toBeNull()
      expect(lots(item.pov1)).toEqual(['674'])
      expect(summary(item.pov1)).toMatchObject({ cost: '99901628.00', average: '1480.00', rr: '0.5360' })
    }
  })

  it('dua level dengan harga sama (E_1 = E_n): PoV 2 dinonaktifkan', () => {
    const result = analyzeSpot(sahamInput({ entries: nums([1480, 1480]), scenarios: ['fix'] }))
    expect(result.grid).toBeNull()
    expect(scenario(result, 'fix').pov2).toBeNull()
    expect(lots(scenario(result, 'fix').pov1)).toEqual(['337', '337'])
  })

  it('grid runtuh akibat pembulatan: PoV 2 tidak dihitung dan penanda collapsed menyala', () => {
    const result = analyzeSpot(
      sahamInput({ entries: nums([101, 100.667, 100.333, 100]), stopLoss: new D(50), takeProfits: nums([200]), scenarios: ['fix'] }),
    )
    expect(result.grid?.prices.map((price) => price.toString())).toEqual(['101', '101', '100', '100'])
    expect(result.grid?.collapsed).toBe(true)
    expect(result.scenarios[0]!.pov1.prices).toHaveLength(4)
    expect(result.scenarios[0]!.pov2).toBeNull()
    expect(result.scenarios[0]!.fullFillDelta).toBeNull()
  })

  it('peringatan Di Bawah Minimal Lot muncul pada level yang dananya tidak cukup, di PoV 1 dan PoV 2', () => {
    const result = analyzeSpot(sahamInput({ capital: new D(1_000_000), scenarios: ['equalRisk'] }))
    const equalRisk = scenario(result, 'equalRisk')
    expect(equalRisk.pov1.plan.execution.fills[0]!.warning).toBe('min-lot')
    expect(equalRisk.pov1.plan.execution.fills[0]!.multiples.isZero()).toBe(true)
    expect(equalRisk.pov2!.plan.execution.fills[0]!.warning).toBe('min-lot')
  })
})

describe('kasus PRD 13.2: crypto, presisi 4, fee 0,1%, grid dibulatkan ke 0 desimal', () => {
  const cryptoInput = (): AnalysisInput =>
    sahamInput({
      feeBuyPct: new D('0.1'),
      feeSellPct: new D('0.1'),
      unitStep: new D('0.0001'),
      warning: { kind: 'crypto', minOrderValue: null },
      scenarios: ['equalRisk'],
      grid: { method: 'geometric', rounding: { kind: 'decimals', decimals: 0 } },
    })
  const result = analyzeSpot(cryptoInput())
  const pov1 = scenario(result, 'equalRisk').pov1
  const pov2 = scenario(result, 'equalRisk').pov2!

  it('PoV 1 sesuai PRD 13.2', () => {
    expect(pov1.plan.execution.fills.map((fill) => fx(fill.units, 4))).toEqual(['9075.1995', '10742.0729', '23925.5261', '43863.4645'])
    expect(fx(pov1.plan.execution.totalUnits, 4)).toBe('87606.2630')
    expect(summary(pov1)).toMatchObject({
      cost: '99999999.71',
      remaining: '0.29',
      average: '1140.33',
      loss: '21233208.65',
      profit: '57533582.41',
      rr: '2.7096',
    })
  })

  it('PoV 2 dengan harga grid ber-presisi 0 desimal (model referensi)', () => {
    expect(pov2.prices.map((price) => price.toString())).toEqual(['1480', '1307', '1155', '1020'])
    expect(fx(pov2.plan.execution.totalUnits, 4)).toBe('87373.5626')
    expect(summary(pov2)).toMatchObject({ cost: '99999999.70', remaining: '0.30', average: '1143.37', rr: '2.6637' })
  })

  it('Partial Fill Matrix crypto (model referensi)', () => {
    expect(pov1.matrix.map((row) => fx(row.totalUnits, 4))).toEqual(['9075.1995', '19817.2724', '43742.7985', '87606.2630'])
    expect(pov1.matrix.map((row) => fx(row.activeNetCapital))).toEqual(['13444726.56', '28391139.37', '55214525.19', '99999999.71'])
    expect(pov2.matrix.map((row) => fx(row.riskReward, 4))).toEqual(['0.5438', '0.8707', '1.4142', '2.6637'])
    expect(fx(scenario(result, 'equalRisk').fullFillDelta!.averagePrice, 4)).toBe('-3.0370')
  })

  it('peringatan Di Bawah Minimal Order per level', () => {
    const strict = analyzeSpot({ ...cryptoInput(), warning: { kind: 'crypto', minOrderValue: new D(20_000_000) } })
    expect(scenario(strict, 'equalRisk').pov1.plan.execution.fills.map((fill) => fill.warning)).toEqual([
      'min-order',
      'min-order',
      null,
      null,
    ])
  })
})

describe('argumen tidak sah (kesalahan pemrograman)', () => {
  it.each([
    ['tanpa level entry', { entries: [] as Dec[] }],
    ['modal nol', { capital: new D(0) }],
    ['entry tidak terurut menurun', { entries: nums([1390, 1480, 1120, 1020]) }],
    ['entry tidak di atas SL', { stopLoss: new D(1020) }],
    ['TP tidak di atas entry tertinggi', { takeProfits: nums([1480]) }],
    ['tanpa TP', { takeProfits: [] as Dec[] }],
    ['Conviction tidak sepanjang entry', { convictions: nums([1, 2]) }],
    ['persentase Custom tidak sepanjang entry', { customPercents: nums([50, 50]) }],
    ['tanpa skenario', { scenarios: [] as AnalysisInput['scenarios'] }],
    ['Custom tanpa persentase', { scenarios: ['custom'] as AnalysisInput['scenarios'] }],
    ['Custom tidak berjumlah 100', { scenarios: ['custom'] as AnalysisInput['scenarios'], customPercents: nums([40, 30, 20, 5]) }],
  ])('%s melempar RangeError', (_label, overrides) => {
    expect(() => analyzeSpot(sahamInput(overrides))).toThrow(RangeError)
  })
})