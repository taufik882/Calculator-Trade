import type { Dec } from '@/engine/shared/decimal'
import type { ValidationIssue } from '@/engine/shared/validation'

export type Direction = 'long' | 'short'

/** Manual: margin awal dan leverage menentukan ukuran. Risiko: batas rugi di SL menentukan ukuran. */
export type SizingInput = { mode: 'manual'; margin: Dec } | { mode: 'risk'; maxLoss: Dec }

export interface OtherPositions {
  /** Margin terpakai posisi lain (USDT). */
  margin: Dec
  /** Estimasi rugi posisi lain bila SL-nya tersentuh (USDT). */
  lossIfStopped: Dec
}

/**
 * Masukan Futures USDT-margined, single entry (PRD bagian 7). Seluruh persentase dalam
 * satuan persen (0,02 berarti 0,02%). SL selalu dihitung sebagai taker oleh pemanggil.
 */
export interface FuturesInput {
  direction: Direction
  /** Saldo Tersedia Dompet Futures (USDT). */
  balance: Dec
  leverage: Dec
  sizing: SizingInput
  entry: Dec
  stopLoss: Dec
  takeProfit: Dec
  entryFeePct: Dec
  takeProfitFeePct: Dec
  stopLossFeePct: Dec
  mmrPct: Dec
  stepSize: Dec
  /** Funding rate per interval, dapat negatif. */
  fundingRatePct: Dec
  /** k: jumlah interval funding selama durasi tahan (bilangan bulat tidak negatif). */
  fundingIntervals: Dec
  /** Minimal notional exchange; null bila tidak diketahui. */
  minNotional: Dec | null
  otherPositions: OtherPositions | null
}

/** Satu sisi skenario (TP atau SL) sebagai PnL berlapis. */
export interface PnlLayer {
  gross: Dec
  entryFee: Dec
  exitFee: Dec
  totalFee: Dec
  netBeforeFunding: Dec
  funding: Dec
  net: Dec
  /** ROE dalam persen terhadap margin awal. */
  roe: Dec
}

export type LiquidationMode = 'cross' | 'isolated'

/** safe: SL tercapai lebih dulu. danger: likuidasi terjadi sebelum SL. never: harga likuidasi 0 atau negatif. */
export type LiquidationStatus = 'safe' | 'danger' | 'never'

export interface LiquidationEstimate {
  mode: LiquidationMode
  /** Null bila tidak terlikuidasi (harga kurang dari atau sama dengan 0). */
  price: Dec | null
  /** Jarak persen dari entry ke harga likuidasi; null bila tidak terlikuidasi. */
  distancePct: Dec | null
  status: LiquidationStatus
}

export interface LiquidationGuard {
  danger: boolean
  /** Mode yang terlanggar, yaitu likuidasi terjadi sebelum SL. */
  violated: LiquidationMode[]
  /** Harga likuidasi terdekat dengan entry (Long: tertinggi, Short: terendah), null bila tidak ada. */
  nearestPrice: Dec | null
}

export interface OtherPositionsResult {
  /** Saldo Tersedia ditambah margin posisi lain (PnL mengambang tidak diperhitungkan). */
  walletBalanceTotal: Dec
  /** Rugi bersih di SL ditambah rugi posisi lain. */
  totalRisk: Dec
  totalRiskPct: Dec
}

export interface FuturesResult {
  quantity: Dec
  notional: Dec
  initialMargin: Dec
  freeBalance: Dec
  exchangeLeverage: Dec
  effectiveLeverage: Dec
  /** Beban risiko per unit pada mode Manajemen Risiko; null pada mode Manual. */
  riskPerUnit: Dec | null
  fundingIntervals: Dec
  fundingNominal: Dec
  tp: PnlLayer
  sl: PnlLayer
  riskReward: Dec | null
  breakEven: Dec
  liquidation: { cross: LiquidationEstimate; isolated: LiquidationEstimate; guard: LiquidationGuard }
  otherPositions: OtherPositionsResult | null
}

/**
 * Hasil evaluasi. `result` null bila ada galat yang menahan hasil. `issues` memuat galat
 * dan peringatan non-blokir per kolom (`field`: leverage, margin, maxLoss, minNotional).
 */
export interface FuturesOutcome {
  result: FuturesResult | null
  issues: ValidationIssue[]
}