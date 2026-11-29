import { describe, expect, it } from 'vitest'
import { D } from '../decimal'
import { hasBlockingIssue } from '../validation'

describe('konfigurasi Decimal', () => {
  it('menjumlah desimal tanpa galat floating point', () => {
    expect(new D('0.1').plus('0.2').toString()).toBe('0.3')
  })

  it('membulatkan titik tengah menjauhi nol (ROUND_HALF_UP)', () => {
    expect(new D('1.005').toDecimalPlaces(2).toString()).toBe('1.01')
    expect(new D('-1.005').toDecimalPlaces(2).toString()).toBe('-1.01')
  })

  it('menyimpan 40 digit signifikan', () => {
    expect(new D(1).div(3).toString()).toBe(`0.${'3'.repeat(40)}`)
  })

  it('tidak memakai notasi eksponen untuk kuantitas crypto kecil', () => {
    expect(new D('0.00000001').toString()).toBe('0.00000001')
  })
})

describe('hasBlockingIssue', () => {
  it('false untuk daftar kosong dan peringatan saja', () => {
    expect(hasBlockingIssue([])).toBe(false)
    expect(hasBlockingIssue([{ field: 'modal', severity: 'warning', message: 'x' }])).toBe(false)
  })

  it('true bila ada satu galat', () => {
    expect(
      hasBlockingIssue([
        { field: 'modal', severity: 'warning', message: 'x' },
        { field: 'sl', severity: 'error', message: 'y' },
      ]),
    ).toBe(true)
  })
})