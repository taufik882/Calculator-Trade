import { D, type Dec } from '@/engine/shared/decimal'

export type ParseErrorCode = 'karakter' | 'pemisah' | 'format' | 'panjang'

/** Hasil parsing tiga keadaan: kosong, tidak valid, atau berhasil. */
export type ParseResult =
  | { status: 'empty' }
  | { status: 'invalid'; code: ParseErrorCode; message: string }
  | { status: 'ok'; value: Dec }

/** Batas panjang teks untuk mencegah masukan tak wajar membebani perhitungan. */
const MAX_LENGTH = 40

const MESSAGES: Record<ParseErrorCode, string> = {
  karakter: 'Gunakan angka saja, dengan titik atau koma sebagai tanda desimal.',
  pemisah: 'Tulis tanpa pemisah ribuan dan gunakan satu tanda desimal saja (titik atau koma).',
  format: 'Format angka tidak valid.',
  panjang: 'Angka terlalu panjang.',
}

function invalid(code: ParseErrorCode): ParseResult {
  return { status: 'invalid', code, message: MESSAGES[code] }
}

/**
 * Mengurai masukan angka dari pengguna menjadi Decimal.
 *
 * Aturan (PRD bagian 4 butir 3): tanpa pemisah ribuan, desimal boleh titik atau koma.
 * Satu tanda pemisah selalu dianggap desimal, sehingga "1.480" terbaca 1,48. Dua
 * pemisah atau lebih (mis. "1.480.000" atau "1,480.5") ditolak karena ambigu.
 * Tanda minus di depan diizinkan (mis. funding rate negatif). Pemeriksaan rentang
 * nilai, seperti harus lebih besar dari nol, menjadi tanggung jawab pemanggil.
 */
export function parseDecimalInput(raw: string): ParseResult {
  const text = raw.trim()
  if (text === '') return { status: 'empty' }
  if (text.length > MAX_LENGTH) return invalid('panjang')
  if (!/^-?[\d.,]+$/.test(text)) return invalid('karakter')

  const negative = text.startsWith('-')
  const body = negative ? text.slice(1) : text

  const separatorCount = (body.match(/[.,]/g) ?? []).length
  if (separatorCount > 1) return invalid('pemisah')
  if (!/\d/.test(body)) return invalid('format')

  // Normalisasi ke titik, lalu lengkapi bentuk ",5" menjadi "0.5" dan "5," menjadi "5".
  let normalized = body.replace(',', '.')
  if (normalized.startsWith('.')) normalized = `0${normalized}`
  if (normalized.endsWith('.')) normalized = normalized.slice(0, -1)

  const value = new D(`${negative ? '-' : ''}${normalized}`)
  // Hindari nol bertanda negatif ("-0") agar tidak merambat ke tampilan.
  return { status: 'ok', value: value.isZero() ? new D(0) : value }
}