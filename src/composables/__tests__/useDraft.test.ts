import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { DRAFT_STALE_AFTER_MS, formatClock, mergeDraft, useDraft } from '../useDraft'
import type { StorageLike } from '../useDraft'

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

const KEY = 'kalkulator:draft:uji'
const defaults = () => ({ entry: '', levels: [''] as string[], mode: 'cepat' })

describe('mergeDraft', () => {
  it('menerima nilai bertipe sama dan menolak tipe berbeda', () => {
    expect(mergeDraft({ a: '', b: false }, { a: 'x', b: 'bukan boolean' })).toEqual({ a: 'x', b: false })
  })

  it('mengabaikan kunci tak dikenal dan melengkapi kunci yang hilang', () => {
    expect(mergeDraft({ a: 'bawaan', b: 'bawaan' }, { a: 'x', z: 'asing' })).toEqual({ a: 'x', b: 'bawaan' })
  })

  it('memakai bawaan bila data tersimpan bukan objek', () => {
    expect(mergeDraft({ a: '' }, 'rusak')).toEqual({ a: '' })
    expect(mergeDraft({ a: '' }, null)).toEqual({ a: '' })
  })

  it('menerima array berpanjang bebas dengan elemen bertipe sama', () => {
    expect(mergeDraft([''], ['1', '2', '3'])).toEqual(['1', '2', '3'])
    expect(mergeDraft([''], ['1', 2, '3'])).toEqual(['1', '', '3'])
  })

  it('memotong array melebihi 50 elemen', () => {
    const many = Array.from({ length: 80 }, (_, i) => String(i))
    expect(mergeDraft([''], many) as string[]).toHaveLength(50)
  })

  it('menyaring elemen non-primitif saat bawaan array kosong', () => {
    expect(mergeDraft([], ['a', { x: 1 }, 2])).toEqual(['a', 2])
  })

  it('memakai bawaan bila data tersimpan bukan array', () => {
    expect(mergeDraft([''], 'rusak')).toEqual([''])
  })
})

describe('formatClock', () => {
  it('memformat jam lokal HH:MM dengan nol di depan', () => {
    expect(formatClock(new Date(2026, 10, 24, 9, 5).getTime())).toBe('09:05')
    expect(formatClock(new Date(2026, 10, 24, 14, 32).getTime())).toBe('14:32')
  })
})

describe('useDraft', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 10, 24, 14, 32))
  })
  afterEach(() => vi.useRealTimers())

  function setup(storage: StorageLike | null) {
    const scope = effectScope()
    const api = scope.run(() => useDraft('uji', defaults, { storage }))!
    return { scope, ...api }
  }

  it('dimulai dari bawaan tanpa stempel bila tidak ada draf', () => {
    const { state, label, isStale } = setup(memoryStorage())
    expect(state).toEqual(defaults())
    expect(label.value).toBeNull()
    expect(isStale.value).toBe(false)
  })

  it('menyimpan perubahan beserta stempel waktu', () => {
    const storage = memoryStorage()
    const { state, label } = setup(storage)
    state.entry = '1480'
    const saved = JSON.parse(storage.data.get(KEY)!)
    expect(saved.data.entry).toBe('1480')
    expect(saved.savedAt).toBe(Date.now())
    expect(label.value).toBe('Draf dari 14:32')
  })

  it('menyimpan perubahan di dalam array', () => {
    const storage = memoryStorage()
    const { state } = setup(storage)
    state.levels.push('1390')
    expect(JSON.parse(storage.data.get(KEY)!).data.levels).toEqual(['', '1390'])
  })

  it('memulihkan draf yang tersimpan beserta stempelnya', () => {
    const savedAt = new Date(2026, 10, 24, 13, 50).getTime()
    const storage = memoryStorage({
      [KEY]: JSON.stringify({ savedAt, data: { entry: '1480', levels: ['1', '2'], mode: 'analisis' } }),
    })
    const { state, label } = setup(storage)
    expect(state.entry).toBe('1480')
    expect(state.levels).toEqual(['1', '2'])
    expect(state.mode).toBe('analisis')
    expect(label.value).toBe('Draf dari 13:50')
  })

  it('mengabaikan draf rusak atau berbentuk salah', () => {
    for (const raw of ['bukan json', '{"savedAt":"x","data":{}}', '{"savedAt":1}', 'null']) {
      const { state, label } = setup(memoryStorage({ [KEY]: raw }))
      expect(state).toEqual(defaults())
      expect(label.value).toBeNull()
    }
  })

  it('menandai draf lama setelah melewati batas usia', () => {
    const { state, isStale } = setup(memoryStorage())
    state.entry = '1'
    expect(isStale.value).toBe(false)
    vi.advanceTimersByTime(DRAFT_STALE_AFTER_MS + 60_000)
    expect(isStale.value).toBe(true)
    state.entry = '2'
    expect(isStale.value).toBe(false)
  })

  it('reset mengembalikan bawaan, menghapus penyimpanan, dan menghilangkan stempel', async () => {
    const storage = memoryStorage()
    const { state, label, reset } = setup(storage)
    state.entry = '1480'
    state.levels.push('1390')
    reset()
    await nextTick()
    expect(state).toEqual(defaults())
    expect(storage.data.has(KEY)).toBe(false)
    expect(label.value).toBeNull()
  })

  it('tetap berfungsi tanpa penyimpanan', () => {
    const { state, label } = setup(null)
    state.entry = '1480'
    expect(state.entry).toBe('1480')
    expect(label.value).toBe('Draf dari 14:32')
  })

  it('tidak gagal bila penulisan ke penyimpanan ditolak', () => {
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('kuota penuh')
      },
      removeItem: () => {},
    }
    const { state } = setup(storage)
    expect(() => {
      state.entry = '1480'
    }).not.toThrow()
    expect(state.entry).toBe('1480')
  })
})