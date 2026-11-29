import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { AUTO_CALC_DELAY_MS, checkRequiredFields, useAutoCalc } from '../useAutoCalc'
import type { Evaluation } from '../useAutoCalc'
import { parseDecimalInput } from '@/utils/parse'

describe('checkRequiredFields', () => {
  const field = (label: string, raw: string) => ({ label, parsed: parseDecimalInput(raw) })

  it('mengembalikan empty bila semua kolom kosong', () => {
    expect(checkRequiredFields([field('A', ''), field('B', '  ')])).toEqual({ status: 'empty' })
  })

  it('mengembalikan incomplete dengan daftar kolom yang kurang', () => {
    expect(checkRequiredFields([field('A', '10'), field('B', ''), field('C', '')])).toEqual({
      status: 'incomplete',
      missing: ['B', 'C'],
    })
  })

  it('menganggap kolom tidak valid sebagai belum lengkap', () => {
    expect(checkRequiredFields([field('A', '10'), field('B', 'abc')])).toEqual({
      status: 'incomplete',
      missing: ['B'],
    })
  })

  it('mengembalikan null bila semua kolom terisi valid', () => {
    expect(checkRequiredFields([field('A', '10'), field('B', '2,5')])).toBeNull()
  })
})

describe('useAutoCalc', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  function setup() {
    const input = ref(1)
    const scope = effectScope()
    const api = scope.run(() =>
      useAutoCalc<number>((): Evaluation<number> => ({
        status: 'complete',
        result: input.value * 10,
        warnings: [],
      })),
    )!
    return { input, scope, ...api }
  }

  const resultOf = (evaluation: Evaluation<number>) =>
    evaluation.status === 'complete' ? evaluation.result : null

  it('menerbitkan nilai awal langsung tanpa menunggu jeda', () => {
    const { evaluation, pending } = setup()
    expect(resultOf(evaluation.value)).toBe(10)
    expect(pending.value).toBe(false)
  })

  it('menahan hasil lama selama jeda lalu menerbitkan hasil baru', async () => {
    const { input, evaluation, pending } = setup()
    input.value = 2
    await nextTick()
    expect(resultOf(evaluation.value)).toBe(10)
    expect(pending.value).toBe(true)

    vi.advanceTimersByTime(AUTO_CALC_DELAY_MS)
    expect(resultOf(evaluation.value)).toBe(20)
    expect(pending.value).toBe(false)
  })

  it('hanya menerbitkan perubahan terakhir bila masukan berubah beruntun', async () => {
    const { input, evaluation } = setup()
    input.value = 2
    await nextTick()
    vi.advanceTimersByTime(AUTO_CALC_DELAY_MS - 50)
    input.value = 3
    await nextTick()
    vi.advanceTimersByTime(AUTO_CALC_DELAY_MS - 50)
    expect(resultOf(evaluation.value)).toBe(10)

    vi.advanceTimersByTime(50)
    expect(resultOf(evaluation.value)).toBe(30)
  })

  it('membatalkan penerbitan tertunda saat scope dihentikan', async () => {
    const { input, scope, evaluation } = setup()
    input.value = 2
    await nextTick()
    scope.stop()
    vi.advanceTimersByTime(AUTO_CALC_DELAY_MS * 2)
    expect(resultOf(evaluation.value)).toBe(10)
  })
})