import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'
import { roundToFraksi } from './fraksi'

/** Generator harga grid PoV 2 (PRD bagian 5.3 Tahap 1). Fungsi murni. */

export type GridMethod = 'geometric' | 'arithmetic'

/**
 * Pembulatan titik tengah grid: tanpa pembulatan, ke kelipatan fraksi BEI terdekat (saham, setengah
 * dibulatkan ke atas), atau ke presisi desimal harga tertentu (crypto, CP-4).
 */
export type GridRounding = { kind: 'none' } | { kind: 'bei' } | { kind: 'decimals'; decimals: number }

/**
 * Harga mentah titik tengah dibulatkan ke 25 desimal sebelum pembulatan akhir. Perpangkatan
 * pecahan pada rasio geometrik dapat menghasilkan 12,4999... untuk nilai yang secara matematis
 * tepat 12,5, sehingga pembulatan setengah ke atas akan meleset (pengaman serupa CP-17).
 */
export const GRID_RAW_GUARD_DECIMALS = 25

export interface GridResult {
  /** Harga mentah sebelum pembulatan. Titik ujung sama dengan masukan. */
  raw: Dec[]
  /** Harga grid setelah pembulatan, urut menurun dari P_high ke P_low. */
  prices: Dec[]
  /** True bila pembulatan membuat dua level berdekatan sama atau terbalik, sehingga grid runtuh. */
  collapsed: boolean
}

/**
 * Menghasilkan n harga dari P_high ke P_low. Kedua titik ujung dikunci (tidak dibulatkan). Kesalahan
 * pemrograman berupa RangeError: n bilangan bulat minimal 2 dan P_high lebih besar dari P_low lebih
 * besar dari 0.
 */
export function generateGrid(
  high: Dec,
  low: Dec,
  count: number,
  method: GridMethod,
  rounding: GridRounding,
): GridResult {
  if (!Number.isInteger(count) || count < 2) throw new RangeError('Grid memerlukan minimal dua level.')
  if (!low.gt(0) || !high.gt(low)) throw new RangeError('Harga grid harus memenuhi P_high lebih besar dari P_low lebih besar dari 0.')
  if (rounding.kind === 'decimals' && (!Number.isInteger(rounding.decimals) || rounding.decimals < 0)) {
    throw new RangeError('Presisi desimal harga harus bilangan bulat tidak negatif.')
  }

  const steps = count - 1
  const ratio = low.div(high)
  const spread = high.minus(low)

  const raw = Array.from({ length: count }, (_, index) => {
    if (index === 0) return high
    if (index === steps) return low
    const value =
      method === 'geometric'
        ? high.times(ratio.pow(new D(index).div(steps)))
        : high.minus(spread.times(index).div(steps))
    return value.toDecimalPlaces(GRID_RAW_GUARD_DECIMALS, D.ROUND_HALF_UP)
  })

  const prices = raw.map((value, index) => {
    if (index === 0 || index === steps) return value
    if (rounding.kind === 'bei') return roundToFraksi(value)
    if (rounding.kind === 'decimals') return value.toDecimalPlaces(rounding.decimals, D.ROUND_HALF_UP)
    return value
  })

  const collapsed = prices.some((price, index) => index > 0 && !price.lt(prices[index - 1]!))
  return { raw, prices, collapsed }
}