import { describe, expect, it } from 'vitest'
import { parseDecimalInput } from '../parse'

describe('parseDecimalInput: masukan valid', () => {
  const cases: [string, string][] = [
    ['1480', '1480'],
    ['1,5', '1.5'],
    ['1.5', '1.5'],
    ['0,0001', '0.0001'],
    ['  60000.25 ', '60000.25'],
    [',5', '0.5'],
    ['.5', '0.5'],
    ['5,', '5'],
    ['5.', '5'],
    ['-0,01', '-0.01'],
    ['-0', '0'],
    ['000123', '123'],
    // Satu pemisah selalu desimal: "1.480" terbaca 1,48 (ditangani validasi harga saham pada Fase 2B).
    ['1.480', '1.48'],
  ]

  it.each(cases)('mengurai "%s" menjadi %s', (input, expected) => {
    const result = parseDecimalInput(input)
    expect(result.status).toBe('ok')
    if (result.status === 'ok') expect(result.value.toString()).toBe(expected)
  })
})

describe('parseDecimalInput: masukan kosong', () => {
  it.each(['', '   ', '\u00a0'])('menganggap %j sebagai kosong', (input) => {
    expect(parseDecimalInput(input).status).toBe('empty')
  })
})

describe('parseDecimalInput: masukan tidak valid', () => {
  const cases: [string, string][] = [
    ['1.480.000', 'pemisah'],
    ['1,480.5', 'pemisah'],
    ['1.480,5', 'pemisah'],
    ['abc', 'karakter'],
    ['1e5', 'karakter'],
    ['Rp100', 'karakter'],
    ['1 480', 'karakter'],
    ['--1', 'karakter'],
    ['1-', 'karakter'],
    ['-', 'karakter'],
    ['.', 'format'],
    [',', 'format'],
    ['-.', 'format'],
    ['1'.repeat(41), 'panjang'],
  ]

  it.each(cases)('menolak "%s" dengan kode %s', (input, code) => {
    const result = parseDecimalInput(input)
    expect(result.status).toBe('invalid')
    if (result.status === 'invalid') {
      expect(result.code).toBe(code)
      expect(result.message.length).toBeGreaterThan(0)
    }
  })
})