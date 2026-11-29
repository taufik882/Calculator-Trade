import type { ValidationIssue } from '@/engine/shared/validation'
import { formatDecimal } from '@/utils/format'
import { estimateLiquidation } from './liquidation'
import { computePnl } from './pnl'
import { positionQuantity, riskPerUnit } from './sizing'
import type { FuturesInput, FuturesOutcome, FuturesResult } from './types'

/**
 * Kesalahan pemrograman (bukan masukan pengguna): validasi urutan harga dan nilai positif
 * dilakukan pemanggil lebih dulu (PRD bagian 7.2 butir 1 dan 2).
 */
function assertValid(input: FuturesInput): void {
  const { entry, stopLoss, takeProfit } = input
  if (![input.balance, entry, stopLoss, takeProfit, input.stepSize].every((value) => value.gt(0))) {
    throw new RangeError('Saldo, harga entry, SL, TP, dan Step Size harus lebih besar dari 0.')
  }
  const ordered =
    input.direction === 'long' ? takeProfit.gt(entry) && entry.gt(stopLoss) : stopLoss.gt(entry) && entry.gt(takeProfit)
  if (!ordered) {
    throw new RangeError(
      input.direction === 'long' ? 'Long memerlukan TP > Entry > SL.' : 'Short memerlukan SL > Entry > TP.',
    )
  }
  if (!input.fundingIntervals.isInteger() || input.fundingIntervals.isNegative()) {
    throw new RangeError('Jumlah interval funding harus bilangan bulat tidak negatif.')
  }
}

const error = (field: string, message: string): ValidationIssue => ({ field, severity: 'error', message })
const warning = (field: string, message: string): ValidationIssue => ({ field, severity: 'warning', message })

/**
 * Mengevaluasi satu posisi Futures. Galat (leverage di bawah 1, margin melebihi saldo pada
 * mode Manual, ukuran posisi 0) menahan hasil. Peringatan non-blokir: kekurangan margin pada
 * mode Manajemen Risiko beserta saran leverage minimal, dan nilai kontrak di bawah minimal
 * notional. Bahaya likuidasi dikembalikan sebagai `liquidation.guard`, bukan sebagai isu.
 */
export function evaluateFutures(input: FuturesInput): FuturesOutcome {
  assertValid(input)

  const blocking: ValidationIssue[] = []
  if (input.leverage.lt(1)) blocking.push(error('leverage', 'Leverage minimal 1x.'))
  if (input.sizing.mode === 'manual' && input.sizing.margin.gt(input.balance)) {
    blocking.push(
      error(
        'margin',
        `Margin Awal melebihi Saldo Tersedia. Kurangi margin hingga maksimum ${formatDecimal(input.balance)} USDT.`,
      ),
    )
  }
  if (blocking.length > 0) return { result: null, issues: blocking }

  const quantity = positionQuantity(input)
  if (quantity.isZero()) {
    return {
      result: null,
      issues: [
        input.sizing.mode === 'manual'
          ? error('margin', 'Margin Awal dikali Leverage terlalu kecil untuk satu kelipatan Step Size. Naikkan margin atau leverage.')
          : error('maxLoss', 'Batas rugi terlalu kecil untuk satu kelipatan Step Size pada jarak SL ini. Naikkan batas rugi atau dekatkan SL.'),
      ],
    }
  }

  const pnl = computePnl(input, quantity)
  const liquidation = estimateLiquidation(input, quantity, pnl)

  const issues: ValidationIssue[] = []
  if (input.sizing.mode === 'risk' && pnl.initialMargin.gt(input.balance)) {
    const suggested = pnl.notional.div(input.balance).ceil()
    issues.push(
      warning(
        'leverage',
        `Margin yang dibutuhkan ${formatDecimal(pnl.initialMargin)} USDT melebihi Saldo Tersedia ${formatDecimal(input.balance)} USDT. Leverage minimal yang disarankan: ${formatDecimal(suggested)}x.`,
      ),
    )
  }
  if (input.minNotional && pnl.notional.lt(input.minNotional)) {
    issues.push(
      warning(
        'minNotional',
        `Nilai kontrak ${formatDecimal(pnl.notional)} USDT di bawah minimal notional ${formatDecimal(input.minNotional)} USDT.`,
      ),
    )
  }

  let otherPositions: FuturesResult['otherPositions'] = null
  if (input.otherPositions) {
    const walletBalanceTotal = input.balance.plus(input.otherPositions.margin)
    const totalRisk = pnl.sl.net.abs().plus(input.otherPositions.lossIfStopped)
    otherPositions = {
      walletBalanceTotal,
      totalRisk,
      totalRiskPct: totalRisk.div(walletBalanceTotal).times(100),
    }
  }

  const result: FuturesResult = {
    quantity,
    notional: pnl.notional,
    initialMargin: pnl.initialMargin,
    freeBalance: input.balance.minus(pnl.initialMargin),
    exchangeLeverage: input.leverage,
    effectiveLeverage: pnl.notional.div(input.balance),
    riskPerUnit: input.sizing.mode === 'risk' ? riskPerUnit(input) : null,
    fundingIntervals: input.fundingIntervals,
    fundingNominal: pnl.fundingNominal,
    tp: pnl.tp,
    sl: pnl.sl,
    riskReward: pnl.riskReward,
    breakEven: pnl.breakEven,
    liquidation,
    otherPositions,
  }
  return { result, issues }
}