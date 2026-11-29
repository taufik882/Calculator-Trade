import { D } from '@/engine/shared/decimal'
import type { Dec } from '@/engine/shared/decimal'

/**
 * Fraksi harga saham BEI (PRD bagian 5.3 Tahap 1). Disimpan sebagai berkas statis di kode.
 * Verifikasi terhadap ketentuan BEI terkini wajib dilakukan sebelum rilis (PRD bagian 14,
 * CP-13): tabel ini belum dikonfirmasi ke pengumuman resmi BEI.
 *
 * Setiap pita berlaku untuk harga mulai dari `from` (termasuk) sampai pita berikutnya.
 */
export interface FraksiBand {
  from: number
  fraction: number
}

export const BEI_FRAKSI_BANDS: readonly FraksiBand[] = [
  { from: 0, fraction: 1 },
  { from: 200, fraction: 2 },
  { from: 500, fraction: 5 },
  { from: 2000, fraction: 10 },
  { from: 5000, fraction: 25 },
]

/** Fraksi yang berlaku pada suatu harga. */
export function getFraksi(price: Dec): Dec {
  let fraction = BEI_FRAKSI_BANDS[0]!.fraction
  for (const band of BEI_FRAKSI_BANDS) {
    if (price.gte(band.from)) fraction = band.fraction
  }
  return new D(fraction)
}

/** True bila harga merupakan kelipatan fraksi pita tempat harga itu berada. */
export function isValidTick(price: Dec): boolean {
  return price.gt(0) && price.mod(getFraksi(price)).isZero()
}

/**
 * Membulatkan harga ke kelipatan fraksi terdekat; titik tengah dibulatkan ke atas.
 * Fraksi ditentukan dari harga mentah. Hasil yang melewati batas pita tetap berupa
 * kelipatan fraksi pita baru karena setiap batas pita adalah kelipatan fraksi di atasnya.
 */
export function roundToFraksi(price: Dec): Dec {
  const fraction = getFraksi(price)
  return price.div(fraction).toDecimalPlaces(0, D.ROUND_HALF_UP).times(fraction)
}