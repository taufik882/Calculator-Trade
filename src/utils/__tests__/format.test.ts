import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import { formatDecimal, formatMoney, formatPercent, formatPrice } from '../format'

/*
 * Nilai harapan dihitung secara independen dengan modul decimal Python
 * (quantize ROUND_HALF_UP), bukan dari kode yang diuji, agar tes tidak sirkular.
 * Baris dari kasus uji PRD bagian 13 ditandai di komentar.
 */
describe('formatDecimal: desimal tetap', () => {
  const cases: [string, number, string][] = [
    ['99786455.5', 2, '99.786.455,50'], // PRD 13.1 modal terpakai bersih
    ['21323105.5', 2, '21.323.105,50'], // PRD 13.1 rugi SL bersih
    ['1140.0114416', 2, '1.140,01'], // PRD 13.1 harga rata-rata
    ['1.005', 2, '1,01'], // titik tengah: float akan memberi 1,00
    ['2.675', 2, '2,68'],
    ['0.005', 2, '0,01'],
    ['-1.005', 2, '-1,01'],
    ['-0.004', 2, '0,00'], // tidak boleh "-0,00"
    ['999.995', 2, '1.000,00'], // pembulatan menambah satu digit ribuan
    ['1234567.891', 2, '1.234.567,89'],
    ['0', 2, '0,00'],
    ['874', 0, '874'], // PRD 13.1 total lot
    ['9075.1995', 4, '9.075,1995'], // PRD 13.2 unit level 1
    ['0.00000001', 8, '0,00000001'],
    ['1000', 0, '1.000'],
    ['12', 2, '12,00'],
    ['123456789012.345', 2, '123.456.789.012,35'],
    ['0.5', 0, '1'],
    ['1.5', 0, '2'],
    ['-0.5', 0, '-1'],
  ]

  it.each(cases)('memformat %s dengan %i desimal menjadi %s', (input, decimals, expected) => {
    expect(formatDecimal(new D(input), { decimals })).toBe(expected)
  })
})

describe('formatDecimal: tanpa pembulatan (pratinjau input)', () => {
  const cases: [string, string][] = [
    ['1.48', '1,48'],
    ['60000.25', '60.000,25'],
    ['5', '5'],
    ['1234567.1', '1.234.567,1'],
    ['0.5', '0,5'],
    ['1000000', '1.000.000'],
    ['0.00000001', '0,00000001'],
  ]

  it.each(cases)('menampilkan %s apa adanya sebagai %s', (input, expected) => {
    expect(formatDecimal(new D(input))).toBe(expected)
  })
})

describe('formatDecimal: tanda plus', () => {
  const cases: [string, string][] = [
    ['298.8', '+298,80'], // PRD 13.3 gross
    ['-2.05', '-2,05'], // PRD 13.3 total fee
    ['0', '0,00'],
    ['0.004', '0,00'], // membulat ke nol: tanpa tanda
    ['-0.004', '0,00'],
  ]

  it.each(cases)('menampilkan %s dengan showPlus sebagai %s', (input, expected) => {
    expect(formatDecimal(new D(input), { decimals: 2, showPlus: true })).toBe(expected)
  })
})

describe('formatMoney', () => {
  it('Rupiah memakai awalan Rp tanpa spasi', () => {
    expect(formatMoney(new D('99786455.5'), 'IDR')).toBe('Rp99.786.455,50')
  })

  it('menempatkan tanda minus sebelum Rp', () => {
    expect(formatMoney(new D('-21323105.5'), 'IDR')).toBe('-Rp21.323.105,50')
  })

  it('menempatkan tanda plus sebelum Rp bila diminta', () => {
    expect(formatMoney(new D('57140244.5'), 'IDR', { showPlus: true })).toBe('+Rp57.140.244,50')
  })

  it('USDT memakai akhiran', () => {
    expect(formatMoney(new D('295.254'), 'USDT')).toBe('295,25 USDT')
    expect(formatMoney(new D('-104.5302'), 'USDT')).toBe('-104,53 USDT')
  })

  it('mendukung jumlah desimal lain', () => {
    expect(formatMoney(new D('0.29'), 'IDR', { decimals: 0 })).toBe('Rp0')
  })
})

describe('formatPercent', () => {
  it('memakai satuan persen dengan dua desimal bawaan', () => {
    expect(formatPercent(new D('13.4447'))).toBe('13,44%')
    expect(formatPercent(new D('0.15'))).toBe('0,15%')
  })

  it('menampilkan tanda plus dan minus', () => {
    expect(formatPercent(new D('59.2879518'), { showPlus: true })).toBe('+59,29%') // PRD 13.3 ROE
    expect(formatPercent(new D('-20.9899'), { showPlus: true })).toBe('-20,99%') // PRD 13.3 ROE SL
    expect(formatPercent(new D('5.2631'), { showPlus: true })).toBe('+5,26%') // PRD 13.5
  })
})

describe('formatPrice', () => {
  it('Rupiah memakai awalan Rp dan menampilkan harga apa adanya tanpa pembulatan', () => {
    expect(formatPrice(new D('1480'), 'IDR')).toBe('Rp1.480')
    expect(formatPrice(new D('1.48'), 'IDR')).toBe('Rp1,48')
    expect(formatPrice(new D('60000.25'), 'IDR')).toBe('Rp60.000,25')
  })

  it('USDT memakai akhiran dan mempertahankan desimal yang diketik', () => {
    expect(formatPrice(new D('60000.25'), 'USDT')).toBe('60.000,25 USDT')
    expect(formatPrice(new D('0.00012345'), 'USDT')).toBe('0,00012345 USDT')
  })
})