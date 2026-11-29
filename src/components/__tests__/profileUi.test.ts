// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { DOMWrapper, VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Component } from 'vue'
import { routes } from '@/router/routes'
import { STORAGE_KEY } from '@/stores/profileStorage'
import { useMarketStore } from '@/stores/market'
import { useProfilesStore } from '@/stores/profiles'
import type { CryptoProfile, SahamProfile } from '@/types/profile'
import type { StorageLike } from '@/types/storage'
import AppHeader from '../AppHeader.vue'
import ProfileForm from '../ProfileForm.vue'
import ProfileSelector from '../ProfileSelector.vue'
import StatusBanner from '../StatusBanner.vue'
import SettingsView from '@/views/SettingsView.vue'

function memoryStorage(initial: Record<string, string> = {}): StorageLike {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

function setup(storage: StorageLike = memoryStorage()) {
  vi.stubGlobal('localStorage', storage)
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useProfilesStore(pinia)
  const router = createRouter({ history: createMemoryHistory(), routes })
  return { pinia, store, router }
}

type Env = ReturnType<typeof setup>

function mountWith(component: Component, env: Env, props: Record<string, unknown> = {}) {
  return mount(component, { props, global: { plugins: [env.pinia, env.router] }, attachTo: document.body })
}

type Scope = VueWrapper | DOMWrapper<Element>

/** Mencari kolom input berdasarkan teks label di dalam lingkup tertentu. */
function input(scope: Scope, label: string): DOMWrapper<HTMLInputElement> {
  const found = scope.findAll('label').find((node) => node.text().replace(/\s+/g, ' ').startsWith(label))
  if (!found) throw new Error(`Label tidak ditemukan: ${label}`)
  return scope.find<HTMLInputElement>(`#${found.attributes('for')}`)
}

function section(wrapper: VueWrapper, legend: string): DOMWrapper<Element> {
  const found = wrapper.findAll('fieldset').find((node) => node.get('legend').text() === legend)
  if (!found) throw new Error(`Fieldset tidak ditemukan: ${legend}`)
  return found
}

function button(wrapper: VueWrapper, text: string): DOMWrapper<HTMLButtonElement> {
  const found = wrapper.findAll('button').find((node) => node.text() === text)
  if (!found) throw new Error(`Tombol tidak ditemukan: ${text}`)
  return found as DOMWrapper<HTMLButtonElement>
}

const sahamProfile = (name = 'Broker A'): Omit<SahamProfile, 'id'> => ({
  name,
  type: 'saham',
  spot: { feeBuyPct: 0.15, feeSellPct: 0.25 },
})

const cryptoProfile = (name = 'Exchange X'): Omit<CryptoProfile, 'id'> => ({
  name,
  type: 'crypto',
  spot: {
    IDR: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 6, minOrderValue: 10000 },
    USDT: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 6, minOrderValue: 5 },
  },
  futures: { makerFeePct: 0.02, takerFeePct: 0.05, mmrPct: 0.5, stepSize: 0.001, fundingIntervalHours: 8 },
})

afterEach(() => {
  document.body.innerHTML = ''
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

describe('ProfileForm: saham', () => {
  let env: Env
  beforeEach(() => {
    env = setup()
  })

  it('menampilkan judul, nama, dan dua kolom fee', () => {
    const wrapper = mountWith(ProfileForm, env, { type: 'saham' })
    expect(wrapper.text()).toContain('Tambah Broker Saham')
    expect(input(wrapper, 'Nama profil').exists()).toBe(true)
    expect(input(wrapper, 'Fee Beli').exists()).toBe(true)
    expect(input(wrapper, 'Fee Jual').exists()).toBe(true)
  })

  it('formulir kosong menampilkan seluruh galat sekaligus, tidak menyimpan, dan memfokuskan kolom pertama', async () => {
    const wrapper = mountWith(ProfileForm, env, { type: 'saham' })
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Nama profil tidak boleh kosong.')
    expect(wrapper.text().match(/Kolom ini wajib diisi\./g)).toHaveLength(2)
    expect(env.store.profiles).toEqual([])
    expect(wrapper.emitted('saved')).toBeUndefined()
    expect(document.activeElement).toBe(input(wrapper, 'Nama profil').element)
  })

  it('menyimpan profil valid, menjadikannya aktif, dan mengirim event saved', async () => {
    const wrapper = mountWith(ProfileForm, env, { type: 'saham' })
    await input(wrapper, 'Nama profil').setValue('  Broker A ')
    await input(wrapper, 'Fee Beli').setValue('0,15')
    await input(wrapper, 'Fee Jual').setValue('0.25')
    await wrapper.get('form').trigger('submit')

    expect(env.store.profiles).toHaveLength(1)
    expect(env.store.profiles[0]).toMatchObject({ name: 'Broker A', type: 'saham', spot: { feeBuyPct: 0.15, feeSellPct: 0.25 } })
    expect(env.store.activeSaham?.name).toBe('Broker A')
    expect(wrapper.emitted('saved')).toHaveLength(1)
  })

  it('menampilkan galat rentang dari skema di bawah kolom terkait', async () => {
    const wrapper = mountWith(ProfileForm, env, { type: 'saham' })
    await input(wrapper, 'Nama profil').setValue('Broker A')
    await input(wrapper, 'Fee Beli').setValue('-1')
    await input(wrapper, 'Fee Jual').setValue('150')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.text()).toContain('Fee beli tidak boleh negatif.')
    expect(wrapper.text()).toContain('Fee jual tidak boleh lebih dari 100.')
    expect(env.store.profiles).toEqual([])
  })

  it('menghapus galat suatu kolom saat kolom itu diedit, kolom lain tetap', async () => {
    const wrapper = mountWith(ProfileForm, env, { type: 'saham' })
    await wrapper.get('form').trigger('submit')
    expect(wrapper.text()).toContain('Nama profil tidak boleh kosong.')

    await input(wrapper, 'Nama profil').setValue('B')
    expect(wrapper.text()).not.toContain('Nama profil tidak boleh kosong.')
    expect(wrapper.text().match(/Kolom ini wajib diisi\./g)).toHaveLength(2)
  })

  it('mode ubah: terisi dari profil dan menyimpan perubahan ke profil yang sama', async () => {
    const added = env.store.addProfile(sahamProfile())
    if (!added.ok) throw new Error('gagal menambah')
    const wrapper = mountWith(ProfileForm, env, { type: 'saham', profile: added.profile })

    expect(wrapper.text()).toContain('Ubah Broker Saham')
    expect(input(wrapper, 'Nama profil').element.value).toBe('Broker A')
    expect(input(wrapper, 'Fee Beli').element.value).toBe('0.15')

    await input(wrapper, 'Nama profil').setValue('Broker Baru')
    await wrapper.get('form').trigger('submit')

    expect(env.store.profiles).toHaveLength(1)
    expect(env.store.profiles[0]).toMatchObject({ id: added.profile.id, name: 'Broker Baru' })
  })

  it('tombol Batal mengirim event cancel tanpa menyimpan', async () => {
    const wrapper = mountWith(ProfileForm, env, { type: 'saham' })
    await button(wrapper, 'Batal').trigger('click')
    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(env.store.profiles).toEqual([])
  })
})

describe('ProfileForm: crypto', () => {
  let env: Env
  beforeEach(() => {
    env = setup()
  })

  it('awalnya tanpa kolom konfigurasi; mengaktifkan bagian menampilkan kolomnya dengan nilai bawaan PRD', async () => {
    const wrapper = mountWith(ProfileForm, env, { type: 'crypto' })
    expect(wrapper.findAll('fieldset').map((node) => node.get('legend').text())).toEqual([
      'Spot Rupiah (IDR)',
      'Spot USDT',
      'Futures (USDT)',
    ])
    expect(wrapper.findAll('input[type="text"]')).toHaveLength(1)

    await section(wrapper, 'Spot Rupiah (IDR)').get('input[type="checkbox"]').setValue(true)
    expect(input(section(wrapper, 'Spot Rupiah (IDR)'), 'Presisi desimal koin').element.value).toBe('6')

    await section(wrapper, 'Futures (USDT)').get('input[type="checkbox"]').setValue(true)
    expect(input(section(wrapper, 'Futures (USDT)'), 'Interval funding').element.value).toBe('8')
    expect(section(wrapper, 'Futures (USDT)').findAll('input[type="text"]')).toHaveLength(6)
  })

  it('menyimpan hanya bagian yang diaktifkan', async () => {
    const wrapper = mountWith(ProfileForm, env, { type: 'crypto' })
    await input(wrapper, 'Nama profil').setValue('Exchange X')

    const usdt = section(wrapper, 'Spot USDT')
    await usdt.get('input[type="checkbox"]').setValue(true)
    await input(usdt, 'Fee Beli').setValue('0,1')
    await input(usdt, 'Fee Jual').setValue('0,1')
    await input(usdt, 'Minimal order').setValue('5')
    await wrapper.get('form').trigger('submit')

    const saved = env.store.profiles[0] as CryptoProfile
    expect(saved.spot).toEqual({
      USDT: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 6, minOrderValue: 5 },
    })
    expect(saved.futures).toBeUndefined()
    expect(env.store.activeCrypto?.name).toBe('Exchange X')
  })

  it('bagian yang diaktifkan tetapi kosong menampilkan galat, bagian nonaktif tidak', async () => {
    const wrapper = mountWith(ProfileForm, env, { type: 'crypto' })
    await input(wrapper, 'Nama profil').setValue('Exchange X')
    await section(wrapper, 'Futures (USDT)').get('input[type="checkbox"]').setValue(true)
    await wrapper.get('form').trigger('submit')

    const futures = section(wrapper, 'Futures (USDT)')
    expect(futures.text().match(/Kolom ini wajib diisi\./g)).toHaveLength(4)
    expect(env.store.profiles).toEqual([])
  })

  it('minimal notional bersifat opsional: kosong tidak disimpan, terisi tersimpan', async () => {
    const wrapper = mountWith(ProfileForm, env, { type: 'crypto' })
    await input(wrapper, 'Nama profil').setValue('Exchange X')
    const futures = section(wrapper, 'Futures (USDT)')
    await futures.get('input[type="checkbox"]').setValue(true)
    expect(futures.text()).toContain('(opsional)')
    await input(futures, 'Fee Maker').setValue('0,02')
    await input(futures, 'Fee Taker').setValue('0,05')
    await input(futures, 'MMR').setValue('0,5')
    await input(futures, 'Step Size').setValue('0,001')
    await wrapper.get('form').trigger('submit')
    expect((env.store.profiles[0] as CryptoProfile).futures).toEqual({
      makerFeePct: 0.02,
      takerFeePct: 0.05,
      mmrPct: 0.5,
      stepSize: 0.001,
      fundingIntervalHours: 8,
    })

    const saved = env.store.profiles[0]!
    const editing = mountWith(ProfileForm, env, { type: 'crypto', profile: saved })
    await input(section(editing, 'Futures (USDT)'), 'Minimal notional').setValue('5')
    await editing.get('form').trigger('submit')
    expect((env.store.profiles[0] as CryptoProfile).futures?.minNotional).toBe(5)
  })

  it('mode ubah: menonaktifkan bagian lalu menyimpan menghapus konfigurasi tersebut', async () => {
    const added = env.store.addProfile(cryptoProfile())
    if (!added.ok) throw new Error('gagal menambah')
    const wrapper = mountWith(ProfileForm, env, { type: 'crypto', profile: added.profile })

    expect(input(section(wrapper, 'Spot Rupiah (IDR)'), 'Minimal order').element.value).toBe('10000')
    await section(wrapper, 'Spot Rupiah (IDR)').get('input[type="checkbox"]').setValue(false)
    await section(wrapper, 'Futures (USDT)').get('input[type="checkbox"]').setValue(false)
    await wrapper.get('form').trigger('submit')

    const updated = env.store.profiles[0] as CryptoProfile
    expect(Object.keys(updated.spot)).toEqual(['USDT'])
    expect(updated.futures).toBeUndefined()
  })
})

describe('ProfileSelector', () => {
  it('tanpa profil menampilkan tautan ke Pengaturan', async () => {
    const env = setup()
    const wrapper = mountWith(ProfileSelector, env, { type: 'saham' })
    await env.router.isReady()
    const link = wrapper.get('a')
    expect(link.text()).toBe('Tambah profil broker')
    expect(link.attributes('href')).toBe('/settings')
    expect(wrapper.find('select').exists()).toBe(false)
  })

  it('menampilkan profil bertipe sesuai dan mengubah profil aktif saat dipilih', async () => {
    const env = setup()
    const first = env.store.addProfile(sahamProfile('Broker A'))
    const second = env.store.addProfile(sahamProfile('Broker B'))
    env.store.addProfile(cryptoProfile())
    if (!first.ok || !second.ok) throw new Error('gagal menambah')
    const wrapper = mountWith(ProfileSelector, env, { type: 'saham' })

    const options = wrapper.findAll('option').map((node) => node.text())
    expect(options).toEqual(['Tanpa profil', 'Broker A', 'Broker B'])
    expect(wrapper.get('select').element.value).toBe(first.profile.id)

    await wrapper.get('select').setValue(second.profile.id)
    expect(env.store.activeSaham?.name).toBe('Broker B')

    await wrapper.get('select').setValue('')
    expect(env.store.activeSaham).toBeNull()
  })

  it('mengikuti perubahan profil aktif dari luar (CP-9: hapus profil aktif)', async () => {
    const env = setup()
    const added = env.store.addProfile(sahamProfile('Broker A'))
    env.store.addProfile(sahamProfile('Broker B'))
    if (!added.ok) throw new Error('gagal menambah')
    const wrapper = mountWith(ProfileSelector, env, { type: 'saham' })
    expect(wrapper.get('select').element.value).toBe(added.profile.id)

    env.store.removeProfile(added.profile.id)
    await flushPromises()
    expect(wrapper.get('select').element.value).toBe('')
    expect(wrapper.findAll('option').map((node) => node.text())).toEqual(['Tanpa profil', 'Broker B'])
  })

  it('memakai label sesuai tipe', () => {
    const env = setup()
    env.store.addProfile(cryptoProfile())
    const wrapper = mountWith(ProfileSelector, env, { type: 'crypto' })
    expect(wrapper.get('select').attributes('aria-label')).toBe('Profil exchange crypto')
  })
})

describe('StatusBanner', () => {
  it('kosong bila tidak ada pesan', () => {
    const env = setup()
    const wrapper = mountWith(StatusBanner, env)
    expect(wrapper.text()).toBe('')
  })

  it('menampilkan pesan pemulihan data dan dapat ditutup', async () => {
    const env = setup(memoryStorage({ [STORAGE_KEY]: '{rusak' }))
    const wrapper = mountWith(StatusBanner, env)
    expect(wrapper.text()).toContain('Data profil tersimpan rusak')

    await button(wrapper, 'Tutup').trigger('click')
    expect(wrapper.text()).toBe('')
  })

  it('menampilkan peringatan saat penyimpanan gagal', async () => {
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('kuota penuh')
      },
      removeItem: () => {},
    }
    const env = setup(storage)
    const wrapper = mountWith(StatusBanner, env)
    env.store.addProfile(sahamProfile())
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('tidak dapat disimpan')
  })
})

describe('AppHeader', () => {
  async function headerAt(path: string, prepare?: (env: Env) => void) {
    const env = setup()
    env.store.addProfile(sahamProfile('Broker A'))
    env.store.addProfile(cryptoProfile('Exchange X'))
    prepare?.(env)
    await env.router.push(path)
    await env.router.isReady()
    return mountWith(AppHeader, env)
  }

  it('Futures dan Spread menampilkan pemilih profil crypto', async () => {
    for (const path of ['/futures', '/spread']) {
      const wrapper = await headerAt(path)
      expect(wrapper.get('select').attributes('aria-label')).toBe('Profil exchange crypto')
    }
  })

  it('Spot mengikuti mode pasar', async () => {
    expect((await headerAt('/spot/cepat')).get('select').attributes('aria-label')).toBe('Profil broker saham')

    const crypto = await headerAt('/spot/analisis', (env) => {
      useMarketStore(env.pinia).spotMode = 'crypto'
    })
    expect(crypto.get('select').attributes('aria-label')).toBe('Profil exchange crypto')
  })

  it('Pengaturan tidak menampilkan pemilih profil', async () => {
    const wrapper = await headerAt('/settings')
    expect(wrapper.find('select').exists()).toBe(false)
    expect(wrapper.text()).toContain('Kalkulator Trading')
  })
})

describe('SettingsView', () => {
  it('menampilkan keadaan kosong untuk kedua kelompok', () => {
    const wrapper = mountWith(SettingsView, setup())
    expect(wrapper.text()).toContain('Belum ada broker saham.')
    expect(wrapper.text()).toContain('Belum ada exchange crypto.')
  })

  it('alur tambah: formulir muncul, disimpan, lalu kembali ke daftar dengan penanda Aktif', async () => {
    const env = setup()
    const wrapper = mountWith(SettingsView, env)

    await button(wrapper, 'Tambah Broker').trigger('click')
    expect(wrapper.text()).toContain('Tambah Broker Saham')

    await input(wrapper, 'Nama profil').setValue('Broker A')
    await input(wrapper, 'Fee Beli').setValue('0,15')
    await input(wrapper, 'Fee Jual').setValue('0,25')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain('Broker A')
    expect(wrapper.text()).toContain('Fee beli 0,15% · Fee jual 0,25%')
    expect(wrapper.text()).toContain('Aktif')
  })

  it('alur ubah dan batal', async () => {
    const env = setup()
    env.store.addProfile(sahamProfile('Broker A'))
    const wrapper = mountWith(SettingsView, env)

    await button(wrapper, 'Ubah').trigger('click')
    expect(input(wrapper, 'Nama profil').element.value).toBe('Broker A')
    await button(wrapper, 'Batal').trigger('click')
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain('Broker A')
  })

  it('hapus memerlukan konfirmasi dan melepas profil aktif', async () => {
    const env = setup()
    env.store.addProfile(sahamProfile('Broker A'))
    const wrapper = mountWith(SettingsView, env)

    await button(wrapper, 'Hapus').trigger('click')
    expect(wrapper.get('[role="alert"]').text()).toContain('Hapus profil "Broker A"?')
    expect(env.store.profiles).toHaveLength(1)

    await button(wrapper, 'Batal').trigger('click')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(env.store.profiles).toHaveLength(1)

    await button(wrapper, 'Hapus').trigger('click')
    await button(wrapper, 'Ya, hapus').trigger('click')
    expect(env.store.profiles).toEqual([])
    expect(env.store.activeSaham).toBeNull()
    expect(wrapper.text()).toContain('Belum ada broker saham.')
  })

  it('profil crypto ditampilkan dengan ringkasan kuotasi dan futures', () => {
    const env = setup()
    env.store.addProfile(cryptoProfile('Exchange X'))
    const wrapper = mountWith(SettingsView, env)
    expect(wrapper.text()).toContain('Exchange X')
    expect(wrapper.text()).toContain('Spot IDR, USDT · Futures')
  })
})