import type { Dec } from '@/engine/shared/decimal'

/** Analisis spread bid/ask dan harga impas (PRD bagian 8). Fungsi murni. */

export interface SpreadInput {
  bid: Dec
  ask: Dec
  /** Fee beli dan fee jual dalam persen (0,1 berarti 0,1%). */
  feeBuyPct: Dec
  feeSellPct: Dec
}

export interface SpreadResult {
  spreadAbsolute: Dec
  /** Spread terhadap harga tengah (bid + ask) / 2, dalam persen. */
  spreadPct: Dec
  /** Harga jual minimal agar tidak rugi bila membeli di Ask dan menjual kembali: Ask x (1 + fee beli) / (1 - fee jual). */
  breakEvenSellPrice: Dec
  /** Kenaikan persen dari Bid ke harga jual impas. */
  breakEvenRisePct: Dec
  /** Kenaikan persen dari Bid ke Ask tanpa fee, sebagai pembanding. */
  riseWithoutFeesPct: Dec
}

/**
 * Menghitung spread. Kesalahan pemrograman (bukan masukan pengguna) berupa RangeError: Bid harus
 * lebih besar dari 0, Ask tidak boleh lebih kecil dari Bid, fee beli di antara 0 dan 100, serta
 * fee jual kurang dari 100 agar penyebut tidak nol atau negatif. Pemanggil memvalidasinya lebih dulu.
 */
export function computeSpread(input: SpreadInput): SpreadResult {
  const { bid, ask } = input
  if (!bid.gt(0)) throw new RangeError('Bid harus lebih besar dari 0.')
  if (ask.lt(bid)) throw new RangeError('Ask tidak boleh lebih kecil dari Bid.')
  if (input.feeBuyPct.isNegative() || input.feeBuyPct.gt(100)) {
    throw new RangeError('Fee beli harus di antara 0 dan 100.')
  }
  if (input.feeSellPct.isNegative() || !input.feeSellPct.lt(100)) {
    throw new RangeError('Fee jual harus di antara 0 dan kurang dari 100.')
  }

  const spreadAbsolute = ask.minus(bid)
  const feeBuy = input.feeBuyPct.div(100)
  const feeSell = input.feeSellPct.div(100)
  const breakEvenSellPrice = ask.times(feeBuy.plus(1)).div(feeSell.negated().plus(1))

  return {
    spreadAbsolute,
    spreadPct: spreadAbsolute.div(ask.plus(bid).div(2)).times(100),
    breakEvenSellPrice,
    breakEvenRisePct: breakEvenSellPrice.minus(bid).div(bid).times(100),
    riseWithoutFeesPct: spreadAbsolute.div(bid).times(100),
  }
}