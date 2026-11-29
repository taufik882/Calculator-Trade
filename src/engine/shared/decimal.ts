import Decimal from 'decimal.js'

/**
 * Konstruktor Decimal terisolasi untuk seluruh mesin kalkulasi. Memakai clone agar
 * konfigurasi tidak mengubah Decimal global yang mungkin dipakai pustaka lain.
 *
 * - precision 40: digit signifikan jauh di atas kebutuhan uang dan unit, sehingga
 *   galat pembulatan antar langkah tidak memengaruhi dua desimal tampilan.
 * - ROUND_HALF_UP: nilai tepat di tengah dibulatkan menjauhi nol (1,005 menjadi 1,01),
 *   sesuai aturan pembulatan titik tengah pada PRD.
 * - toExpNeg dan toExpPos: mencegah notasi eksponen pada toString() untuk rentang
 *   nilai yang wajar (mis. kuantitas crypto 0,00000001).
 */
export const D = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -30,
  toExpPos: 30,
})

/** Tipe instans Decimal yang dipakai di seluruh kode. */
export type Dec = Decimal