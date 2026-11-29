import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { CryptoProfile, SahamProfile } from '@/types/profile'
import type { StorageLike } from '@/types/storage'
import { STORAGE_KEY } from '../profileStorage'
import { createProfileId, useProfilesStore } from '../profiles'

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

const sahamDraft = (name = 'Broker A'): Omit<SahamProfile, 'id'> => ({
  name,
  type: 'saham',
  spot: { feeBuyPct: 0.15, feeSellPct: 0.25 },
})

const cryptoDraft = (name = 'Exchange X'): Omit<CryptoProfile, 'id'> => ({
  name,
  type: 'crypto',
  spot: { USDT: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 6, minOrderValue: 5 } },
})

/** Memasang penyimpanan palsu sebagai localStorage lalu membuat store baru. */
function freshStore(storage: StorageLike | undefined = memoryStorage()) {
  vi.stubGlobal('localStorage', storage)
  setActivePinia(createPinia())
  return { store: useProfilesStore(), storage: storage as ReturnType<typeof memoryStorage> }
}

const savedData = (storage: ReturnType<typeof memoryStorage>) => JSON.parse(storage.data.get(STORAGE_KEY)!)

describe('createProfileId', () => {
  it('berawalan p_ dan menghindari ID yang sudah ada', () => {
    const values = [0.111111, 0.111111, 0.222222]
    let i = 0
    const random = () => values[i++]!
    const first = createProfileId(new Set(), random)
    expect(first).toMatch(/^p_[0-9a-z]{6}$/)
    i = 0
    const second = createProfileId(new Set([first]), random)
    expect(second).not.toBe(first)
  })
})

describe('useProfilesStore', () => {
  beforeEach(() => vi.unstubAllGlobals())
  afterEach(() => vi.unstubAllGlobals())

  it('dimulai kosong tanpa profil aktif', () => {
    const { store } = freshStore()
    expect(store.profiles).toEqual([])
    expect(store.activeSaham).toBeNull()
    expect(store.activeCrypto).toBeNull()
    expect(store.loadStatus).toBe('empty')
  })

  it('menambah profil, menyimpannya, dan menjadikan profil pertama tiap tipe sebagai aktif', () => {
    const { store, storage } = freshStore()
    const a = store.addProfile(sahamDraft('Broker A'))
    const b = store.addProfile(sahamDraft('Broker B'))
    const c = store.addProfile(cryptoDraft())
    expect(a.ok && b.ok && c.ok).toBe(true)

    expect(store.sahamProfiles.map((p) => p.name)).toEqual(['Broker A', 'Broker B'])
    expect(store.cryptoProfiles).toHaveLength(1)
    expect(store.activeSaham?.name).toBe('Broker A')
    expect(store.activeCrypto?.name).toBe('Exchange X')

    const saved = savedData(storage)
    expect(saved.schemaVersion).toBe(1)
    expect(saved.profiles).toHaveLength(3)
    expect(saved.activeProfileIds.saham).toBe(store.activeSaham?.id)
  })

  it('menolak profil tidak valid tanpa mengubah state maupun penyimpanan', () => {
    const { store, storage } = freshStore()
    const result = store.addProfile({ ...sahamDraft(), name: '   ' })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.issues).toContainEqual({ path: 'name', message: 'Nama profil tidak boleh kosong.' })
    expect(store.profiles).toEqual([])
    expect(storage.data.has(STORAGE_KEY)).toBe(false)
  })

  it('melaporkan jalur kolom bertingkat pada galat', () => {
    const { store } = freshStore()
    const result = store.addProfile({
      ...cryptoDraft(),
      spot: { IDR: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 6, minOrderValue: -5 } },
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues).toContainEqual({
        path: 'spot.IDR.minOrderValue',
        message: 'Minimal order tidak boleh negatif.',
      })
    }
  })

  it('mengubah profil dan menyimpan perubahan', () => {
    const { store, storage } = freshStore()
    const added = store.addProfile(sahamDraft())
    if (!added.ok) throw new Error('gagal menambah')
    const updated = store.updateProfile(added.profile.id, {
      ...sahamDraft('Broker Baru'),
      spot: { feeBuyPct: 0.2, feeSellPct: 0.3 },
    })
    expect(updated.ok).toBe(true)
    expect(store.profiles[0]).toMatchObject({ id: added.profile.id, name: 'Broker Baru' })
    expect(savedData(storage).profiles[0].spot.feeSellPct).toBe(0.3)
  })

  it('menolak ubah profil yang tidak ada, tipe berbeda, atau isian tidak valid', () => {
    const { store } = freshStore()
    const added = store.addProfile(sahamDraft())
    if (!added.ok) throw new Error('gagal menambah')

    expect(store.updateProfile('p_tidak_ada', sahamDraft()).ok).toBe(false)
    const typeChange = store.updateProfile(added.profile.id, cryptoDraft())
    expect(typeChange.ok === false && typeChange.issues[0]?.path).toBe('type')
    expect(store.updateProfile(added.profile.id, { ...sahamDraft(), name: '' }).ok).toBe(false)
    expect(store.profiles[0]?.name).toBe('Broker A')
  })

  it('menghapus profil aktif mengembalikan pilihan aktif menjadi null dan menyimpannya (CP-9)', () => {
    const { store, storage } = freshStore()
    const a = store.addProfile(sahamDraft('A'))
    store.addProfile(sahamDraft('B'))
    if (!a.ok) throw new Error('gagal menambah')

    expect(store.removeProfile(a.profile.id)).toBe(true)
    expect(store.activeSaham).toBeNull()
    expect(store.sahamProfiles.map((p) => p.name)).toEqual(['B'])
    expect(savedData(storage).activeProfileIds.saham).toBeNull()
  })

  it('menghapus profil non-aktif tidak mengubah pilihan aktif', () => {
    const { store } = freshStore()
    store.addProfile(sahamDraft('A'))
    const b = store.addProfile(sahamDraft('B'))
    if (!b.ok) throw new Error('gagal menambah')
    store.removeProfile(b.profile.id)
    expect(store.activeSaham?.name).toBe('A')
  })

  it('menghapus profil yang tidak ada mengembalikan false', () => {
    const { store } = freshStore()
    expect(store.removeProfile('p_tidak_ada')).toBe(false)
  })

  it('mengatur profil aktif hanya untuk profil yang ada dan bertipe sesuai', () => {
    const { store, storage } = freshStore()
    store.addProfile(sahamDraft('A'))
    const b = store.addProfile(sahamDraft('B'))
    const c = store.addProfile(cryptoDraft())
    if (!b.ok || !c.ok) throw new Error('gagal menambah')

    expect(store.setActiveProfile('saham', b.profile.id)).toBe(true)
    expect(store.activeSaham?.name).toBe('B')
    expect(savedData(storage).activeProfileIds.saham).toBe(b.profile.id)

    expect(store.setActiveProfile('saham', c.profile.id)).toBe(false)
    expect(store.setActiveProfile('crypto', 'p_tidak_ada')).toBe(false)
    expect(store.activeSaham?.name).toBe('B')

    expect(store.setActiveProfile('saham', null)).toBe(true)
    expect(store.activeSaham).toBeNull()
  })

  it('memulihkan data tersimpan saat store dibuat ulang', () => {
    const first = freshStore()
    first.store.addProfile(sahamDraft('A'))
    first.store.addProfile(cryptoDraft('X'))

    const second = freshStore(first.storage)
    expect(second.store.profiles.map((p) => p.name)).toEqual(['A', 'X'])
    expect(second.store.activeSaham?.name).toBe('A')
    expect(second.store.activeCrypto?.name).toBe('X')
    expect(second.store.loadStatus).toBe('ok')
  })

  it('data rusak tidak menghentikan aplikasi dan pesan dapat ditutup', () => {
    const { store } = freshStore(memoryStorage({ [STORAGE_KEY]: '{rusak' }))
    expect(store.loadStatus).toBe('recovered')
    expect(store.loadMessage).toContain('rusak')
    expect(store.profiles).toEqual([])
    store.dismissLoadMessage()
    expect(store.loadMessage).toBeNull()
  })

  it('data dari versi lebih baru tidak pernah ditimpa', () => {
    const raw = JSON.stringify({ schemaVersion: 2, profiles: [] })
    const { store, storage } = freshStore(memoryStorage({ [STORAGE_KEY]: raw }))
    expect(store.canPersist).toBe(false)
    store.addProfile(sahamDraft())
    expect(store.profiles).toHaveLength(1)
    expect(storage.data.get(STORAGE_KEY)).toBe(raw)
  })

  it('menandai saveFailed bila penulisan ditolak, dan menghapusnya saat berhasil lagi', () => {
    let reject = true
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        if (reject) throw new Error('kuota penuh')
      },
      removeItem: () => {},
    }
    const { store } = freshStore(storage)
    store.addProfile(sahamDraft('A'))
    expect(store.saveFailed).toBe(true)
    expect(store.profiles).toHaveLength(1)

    reject = false
    store.addProfile(sahamDraft('B'))
    expect(store.saveFailed).toBe(false)
  })

  it('menandai saveFailed bila penyimpanan tidak tersedia sama sekali', () => {
    vi.stubGlobal('localStorage', undefined)
    setActivePinia(createPinia())
    const store = useProfilesStore()
    store.addProfile(sahamDraft())
    expect(store.saveFailed).toBe(true)
    expect(store.profiles).toHaveLength(1)
  })
})