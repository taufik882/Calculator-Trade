import { describe, expect, it } from 'vitest'
import { D } from '@/engine/shared/decimal'
import { BEI_FRAKSI_BANDS, getFraksi, isValidTick, roundToFraksi } from '../fraksi'

/*
 * Nilai harapan dihitung dengan model Python independen (aritmetika Fraction) sehingga
 * tes tidak sirkular (CP-11). Tabel fraksi mengikuti PRD dan belum dikonfirmasi ke
 * pengumuman resmi BEI (CP-13).
 */
describe('tabel fraksi', () => {
  it('memuat lima pita sesuai PRD', () => {
    expect(BEI_FRAKSI_BANDS.map((band) => [band.from, band.fraction])).toEqual([
      [0, 1],
      [200, 2],
      [500, 5],
      [2000, 10],
      [5000, 25],
    ])
  })

  it.each([
    ['1', 1],
    ['199', 1],
    ['199.9', 1],
    ['200', 2],
    ['499', 2],
    ['500', 5],
    ['1999', 5],
    ['2000', 10],
    ['4999', 10],
    ['5000', 25],
    ['12487.5', 25],
  ])('getFraksi(%s) = %i (batas pita termasuk pita atasnya)', (price, expected) => {
    expect(getFraksi(new D(price)).toNumber()).toBe(expected)
  })
})

describe('isValidTick', () => {
  const cases: [string, boolean][] = [
    ['1480', true],
    ['1482', false],
    ['199', true],
    ['200', true],
    ['201', false],
    ['202', true],
    ['500', true],
    ['502', false],
    ['505', true],
    ['2000', true],
    ['2005', false],
    ['2010', true],
    ['4990', true],
    ['5000', true],
    ['5010', false],
    ['5025', true],
    ['0', false],
    ['-5', false],
    ['1.48', false],
  ]
  it.each(cases)('harga %s sah = %s', (price, expected) => {
    expect(isValidTick(new D(price))).toBe(expected)
  })
})

describe('roundToFraksi', () => {
  const cases: [string, string][] = [
    ['1307.30', '1305'], // PRD 13.1 titik tengah grid PoV 2
    ['1154.75', '1155'], // PRD 13.1 titik tengah grid PoV 2
    ['199.5', '200'], // titik tengah dibulatkan ke atas, melintasi batas pita
    ['199.4', '199'],
    ['1999', '2000'],
    ['1997', '1995'],
    ['2002', '2000'],
    ['4997', '5000'],
    ['4994', '4990'],
    ['5000', '5000'],
    ['5012', '5000'],
    ['5013', '5025'],
    ['499.5', '500'],
    ['497', '498'], // titik tengah 248,5 dibulatkan ke atas
    ['2.5', '3'],
    ['1.4', '1'],
    ['200', '200'],
    ['12487.5', '12500'],
    ['6000.12', '6000'],
  ]
  it.each(cases)('membulatkan %s menjadi %s', (raw, expected) => {
    expect(roundToFraksi(new D(raw)).toString()).toBe(expected)
  })

  it('hasil pembulatan selalu berupa harga yang sah untuk harga mulai 1', () => {
    for (let price = 1; price <= 12000; price += 0.37) {
      expect(isValidTick(roundToFraksi(new D(price.toFixed(2)))), String(price)).toBe(true)
    }
  })
})