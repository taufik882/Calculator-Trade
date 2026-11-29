import type { Dec } from '@/engine/shared/decimal'
import { D } from '@/engine/shared/decimal'

export type Currency = 'IDR' | 'USDT'

export interface FormatOptions {
  /** Jumlah desimal tetap. Jika kosong, nilai ditampilkan apa adanya tanpa pembulatan. */
  decimals?: number
  /** Tampilkan tanda plus untuk nilai positif (nol tidak diberi tanda). */
  showPlus?: boolean
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

/**
 * Format Indonesia: titik sebagai pemisah ribuan, koma sebagai desimal.
 * Pembulatan memakai ROUND_HALF_UP pada Decimal, bukan number, sehingga 1,005
 * menjadi 1,01. Nilai yang membulat ke nol tidak pernah menampilkan tanda minus.
 */
export function formatDecimal(value: Dec, options: FormatOptions = {}): string {
  const { decimals, showPlus = false } = options
  const fixed = decimals === undefined ? value.toFixed() : value.toFixed(decimals, D.ROUND_HALF_UP)

  const negative = fixed.startsWith('-')
  const unsigned = negative ? fixed.slice(1) : fixed
  const [integerPart = '0', fractionPart] = unsigned.split('.')

  const isZero = /^[0.]*$/.test(unsigned)
  const sign = isZero ? '' : negative ? '-' : showPlus ? '+' : ''
  const fraction = fractionPart === undefined ? '' : `,${fractionPart}`

  return `${sign}${groupThousands(integerPart)}${fraction}`
}

/**
 * Nilai uang. Rupiah memakai awalan "Rp" tanpa spasi (Rp99.786.455,50),
 * USDT memakai akhiran (295,25 USDT). Tanda ditempatkan paling depan.
 * Bawaan dua desimal sesuai PRD bagian 13.
 */
export function formatMoney(value: Dec, currency: Currency, options: FormatOptions = {}): string {
  const { decimals = 2, showPlus = false } = options
  const text = formatDecimal(value, { decimals, showPlus })
  const sign = /^[+-]/.test(text) ? text.charAt(0) : ''
  const number = sign === '' ? text : text.slice(1)
  return currency === 'IDR' ? `${sign}Rp${number}` : `${sign}${number} USDT`
}

/** Persentase. Nilai dalam satuan persen: 13,44 ditampilkan sebagai "13,44%". */
export function formatPercent(value: Dec, options: FormatOptions = {}): string {
  const { decimals = 2, showPlus = false } = options
  return `${formatDecimal(value, { decimals, showPlus })}%`
}

/** Harga dengan satuan tanpa pembulatan: Rp1.480 atau 60.000,25 USDT. */
export function formatPrice(value: Dec, currency: Currency): string {
  const number = formatDecimal(value)
  return currency === 'IDR' ? `Rp${number}` : `${number} USDT`
}