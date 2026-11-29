import { describe, expect, it } from 'vitest'
import type { StorageLike } from '@/types/storage'
import {
  BACKUP_KEY,
  STORAGE_KEY,
  createEmptyData,
  loadStoredData,
  runMigrations,
  saveStoredData,
} from '../profileStorage'

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

const saham = (id: string, name = 'Broker') => ({
  id,
  name,
  type: 'saham',
  spot: { feeBuyPct: 0.15, feeSellPct: 0.25 },
})

const crypto = (id: string, name = 'Exchange') => ({
  id,
  name,
  type: 'crypto',
  spot: { USDT: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 6, minOrderValue: 5 } },
})

const stored = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    schemaVersion: 1,
    activeProfileIds: { saham: 'p_01', crypto: 'p_02' },
    profiles: [saham('p_01'), crypto('p_02')],
    ...overrides,
  })

describe('loadStoredData', () => {
  it('mengembalikan data kosong dengan status empty bila belum ada data atau tanpa penyimpanan', () => {
    for (const storage of [memoryStorage(), null]) {
      const result = loadStoredData(storage)
      expect(result.status).toBe('empty')
      expect(result.data).toEqual(createEmptyData())
      expect(result.message).toBeNull()
      expect(result.canPersist).toBe(true)
    }
  })

  it('memuat data valid apa adanya', () => {
    const result = loadStoredData(memoryStorage({ [STORAGE_KEY]: stored() }))
    expect(result.status).toBe('ok')
    expect(result.data.profiles.map((p) => p.id)).toEqual(['p_01', 'p_02'])
    expect(result.data.activeProfileIds).toEqual({ saham: 'p_01', crypto: 'p_02' })
    expect(result.message).toBeNull()
  })

  it('JSON rusak: memulai kosong, status recovered, dan mencadangkan data mentah', () => {
    const storage = memoryStorage({ [STORAGE_KEY]: '{bukan json' })
    const result = loadStoredData(storage)
    expect(result.status).toBe('recovered')
    expect(result.data).toEqual(createEmptyData())
    expect(result.message).toContain('rusak')
    expect(storage.data.get(BACKUP_KEY)).toBe('{bukan json')
    expect(storage.data.get(STORAGE_KEY)).toBe('{bukan json')
  })

  it('bentuk salah (bukan objek, tanpa versi, versi tidak sah, profiles bukan array) dianggap rusak', () => {
    const cases = [
      'null',
      '[]',
      '"teks"',
      JSON.stringify({ profiles: [] }),
      JSON.stringify({ schemaVersion: 0, profiles: [] }),
      JSON.stringify({ schemaVersion: 1.5, profiles: [] }),
      JSON.stringify({ schemaVersion: '1', profiles: [] }),
      JSON.stringify({ schemaVersion: 1, profiles: 'x' }),
    ]
    for (const raw of cases) {
      const storage = memoryStorage({ [STORAGE_KEY]: raw })
      const result = loadStoredData(storage)
      expect(result.status, raw).toBe('recovered')
      expect(result.data.profiles).toEqual([])
      expect(storage.data.get(BACKUP_KEY), raw).toBe(raw)
    }
  })

  it('melewati profil tidak valid, menyimpan yang valid, dan mencadangkan data mentah', () => {
    const raw = stored({
      profiles: [saham('p_01'), { ...saham('p_bad'), spot: { feeBuyPct: -1, feeSellPct: 0 } }, crypto('p_02'), 42],
    })
    const storage = memoryStorage({ [STORAGE_KEY]: raw })
    const result = loadStoredData(storage)
    expect(result.status).toBe('recovered')
    expect(result.droppedProfiles).toBe(2)
    expect(result.data.profiles.map((p) => p.id)).toEqual(['p_01', 'p_02'])
    expect(result.message).toContain('2 profil tidak valid')
    expect(storage.data.get(BACKUP_KEY)).toBe(raw)
  })

  it('membuang ID ganda dengan mempertahankan kemunculan pertama', () => {
    const raw = stored({ profiles: [saham('p_01', 'Pertama'), saham('p_01', 'Kedua'), crypto('p_02')] })
    const result = loadStoredData(memoryStorage({ [STORAGE_KEY]: raw }))
    expect(result.droppedProfiles).toBe(1)
    expect(result.data.profiles.map((p) => p.name)).toEqual(['Pertama', 'Exchange'])
  })

  it('mengosongkan profil aktif yang tidak ada atau bertipe salah', () => {
    const missing = loadStoredData(
      memoryStorage({ [STORAGE_KEY]: stored({ activeProfileIds: { saham: 'p_hilang', crypto: 'p_01' } }) }),
    )
    // p_01 ada tetapi bertipe saham, bukan crypto.
    expect(missing.data.activeProfileIds).toEqual({ saham: null, crypto: null })
    expect(missing.status).toBe('ok')

    const malformed = loadStoredData(memoryStorage({ [STORAGE_KEY]: stored({ activeProfileIds: 'x' }) }))
    expect(malformed.data.activeProfileIds).toEqual({ saham: null, crypto: null })
  })

  it('versi lebih baru: unsupported, tidak boleh disimpan, dan data tidak diubah', () => {
    const raw = JSON.stringify({ schemaVersion: 2, profiles: [], masaDepan: true })
    const storage = memoryStorage({ [STORAGE_KEY]: raw })
    const result = loadStoredData(storage)
    expect(result.status).toBe('unsupported')
    expect(result.canPersist).toBe(false)
    expect(result.message).toContain('versi aplikasi yang lebih baru')
    expect(storage.data.get(STORAGE_KEY)).toBe(raw)
    expect(storage.data.has(BACKUP_KEY)).toBe(false)
  })

  it('tidak melempar galat bila membaca penyimpanan gagal', () => {
    const storage: StorageLike = {
      getItem: () => {
        throw new Error('ditolak')
      },
      setItem: () => {},
      removeItem: () => {},
    }
    expect(loadStoredData(storage).status).toBe('empty')
  })

  it('tetap memuat bila penulisan cadangan gagal', () => {
    const storage: StorageLike = {
      getItem: () => '{rusak',
      setItem: () => {
        throw new Error('kuota penuh')
      },
      removeItem: () => {},
    }
    expect(loadStoredData(storage).status).toBe('recovered')
  })
})

describe('saveStoredData', () => {
  it('menulis JSON ke kunci utama dan dapat dimuat kembali', () => {
    const storage = memoryStorage()
    const data = { ...createEmptyData(), profiles: [saham('p_01')] } as ReturnType<typeof createEmptyData>
    expect(saveStoredData(storage, data)).toBe(true)
    expect(loadStoredData(storage).data.profiles.map((p) => p.id)).toEqual(['p_01'])
  })

  it('mengembalikan false tanpa penyimpanan atau bila penulisan ditolak', () => {
    expect(saveStoredData(null, createEmptyData())).toBe(false)
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('kuota penuh')
      },
      removeItem: () => {},
    }
    expect(saveStoredData(storage, createEmptyData())).toBe(false)
  })
})

describe('runMigrations', () => {
  const migrations = {
    1: (d: Record<string, unknown>) => ({ ...d, langkah1: true }),
    2: (d: Record<string, unknown>) => ({ ...d, langkah2: true }),
  }

  it('menjalankan migrasi berurutan dan memperbarui schemaVersion', () => {
    expect(runMigrations({ schemaVersion: 1 }, 1, 3, migrations)).toEqual({
      schemaVersion: 3,
      langkah1: true,
      langkah2: true,
    })
  })

  it('tidak melakukan apa pun bila versi sudah sama dengan target', () => {
    expect(runMigrations({ schemaVersion: 3, a: 1 }, 3, 3, migrations)).toEqual({ schemaVersion: 3, a: 1 })
  })

  it('mengembalikan null bila ada langkah migrasi yang hilang', () => {
    expect(runMigrations({ schemaVersion: 1 }, 1, 4, migrations)).toBeNull()
  })

  it('mengembalikan null bila sebuah migrasi melempar galat', () => {
    const rusak = {
      1: () => {
        throw new Error('gagal')
      },
    }
    expect(runMigrations({ schemaVersion: 1 }, 1, 2, rusak)).toBeNull()
  })
})