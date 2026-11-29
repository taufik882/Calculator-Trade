import { describe, expect, it } from 'vitest'
import { D } from '../decimal'
import { floorWithGuard } from '../floor'

describe('floorWithGuard (CP-17)', () => {
  it('membulatkan ke bawah nilai biasa', () => {
    expect(floorWithGuard(new D('99.999999')).toString()).toBe('99')
    expect(floorWithGuard(new D('5')).toString()).toBe('5')
    expect(floorWithGuard(new D('0.4')).toString()).toBe('0')
  })

  it('menyerap derau di bawah 1e-25 sehingga 99,999... dengan 26 angka sembilan menjadi 100', () => {
    expect(floorWithGuard(new D(`99.${'9'.repeat(26)}`)).toString()).toBe('100')
  })

  it('tidak menaikkan nilai yang benar-benar di bawah bilangan bulat (25 angka sembilan tetap 99)', () => {
    expect(floorWithGuard(new D(`99.${'9'.repeat(25)}`)).toString()).toBe('99')
  })

  it('nilai negatif dibulatkan menjauhi nol seperti floor biasa', () => {
    expect(floorWithGuard(new D('-0.5')).toString()).toBe('-1')
  })
})