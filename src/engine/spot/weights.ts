import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'

/*
 * Generator bobot (PRD bagian 5.3 Tahap 2). Semua fungsi menerima level yang sudah
 * terurut menurun (E_1 tertinggi). Bobot dikembalikan sebagai pecahan yang berjumlah 1.
 */

function assertCount(count: number): void {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError('Jumlah level harus bilangan bulat minimal 1.')
  }
}

/** Fix: w_i = 1 / n. */
export function fixWeights(count: number): Dec[] {
  assertCount(count)
  return Array.from({ length: count }, () => new D(1).div(count))
}

/** Pyramid: w_i = i / (1 + 2 + ... + n). Level lebih rendah mendapat bobot lebih besar. */
export function pyramidWeights(count: number): Dec[] {
  assertCount(count)
  const total = (count * (count + 1)) / 2
  return Array.from({ length: count }, (_, index) => new D(index + 1).div(total))
}

/**
 * Equal Risk: d_i = (E_i - SL) / E_i, S_i = C_i / d_i, w_i = S_i / jumlah S.
 * C_i adalah skor Conviction (bawaan 1). S_i dihitung sebagai C_i * E_i / (E_i - SL),
 * ekuivalen secara matematis tetapi memakai satu pembagian saja.
 * Harga entry harus di atas stop loss; pemanggil memvalidasinya lebih dulu.
 */
export function equalRiskWeights(
  prices: readonly Dec[],
  stopLoss: Dec,
  convictions?: readonly Dec[],
): Dec[] {
  assertCount(prices.length)
  if (convictions && convictions.length !== prices.length) {
    throw new RangeError('Jumlah skor Conviction harus sama dengan jumlah level.')
  }
  const scores = prices.map((price, index) => {
    if (!price.gt(stopLoss)) throw new RangeError('Harga entry harus lebih besar dari stop loss.')
    const conviction = convictions?.[index] ?? new D(1)
    if (!conviction.gt(0)) throw new RangeError('Skor Conviction harus lebih besar dari 0.')
    return conviction.times(price).div(price.minus(stopLoss))
  })
  const total = scores.reduce((sum, score) => sum.plus(score), new D(0))
  return scores.map((score) => score.div(total))
}

/**
 * Custom: persentase manual per level. Mengembalikan null bila kosong, ada nilai negatif,
 * atau total tidak tepat 100. Tidak ada pengalihan diam-diam ke bobot lain: pemanggil
 * yang memutuskan cara menampilkan galat (PRD bagian 5.2 butir 7, keputusan Langkah 2).
 */
export function customWeights(percents: readonly Dec[]): Dec[] | null {
  if (percents.length === 0) return null
  if (percents.some((percent) => percent.isNegative())) return null
  const total = percents.reduce((sum, percent) => sum.plus(percent), new D(0))
  if (!total.equals(100)) return null
  return percents.map((percent) => percent.div(100))
}