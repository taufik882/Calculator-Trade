// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { DOMWrapper, VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { routes } from '@/router/routes'
import { useMarketStore } from '@/stores/market'
import { useProfilesStore } from '@/stores/profiles'
import type { CryptoProfile, SahamProfile } from '@/types/profile'
import type { StorageLike } from '@/types/storage'
import AverageView from '@/views/AverageView.vue'

/*
 * Pengujian antarmuka Average Posisi dengan DOM nyata (jsdom). Jeda hitung otomatis 300 ms
 * dimajukan dengan timer palsu. Nilai harapan dari PRD 13.4 dan model referensi Python eksak.
 */
function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

const sahamProfile: Omit<SahamProfile, 'id'> = {
  name: 'Broker A',
  type: 'saham',
  spot: { feeBuyPct: 0.15, feeSellPct: 0.25 },
}

const cryptoProfile: Omit<CryptoProfile, 'id'> = {
  name: 'Exchange X',
  type: 'crypto',
  spot: { IDR: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 4, minOrderValue: 10000 } },
}

function setup(options: { saham?: boolean; crypto?: boolean } = { saham: true }) {
  vi.stubGlobal('localStorage', memoryStorage())
  const pinia = createPinia()
  setActivePinia(pinia)
  const profiles = useProfilesStore(pinia)
  if (options.saham) profiles.addProfile(sahamProfile)
  if (options.crypto) profiles.addProfile(cryptoProfile)
  const router = createRouter({ history: createMemoryHistory(), routes })
  return { pinia, router, market: useMarketStore(pinia) }
}

type Env = ReturnType<typeof setup>
type Scope = VueWrapper | DOMWrapper<Element>

const mountView = (env: Env) =>
  mount(AverageView, { global: { plugins: [env.pinia, env.router] }, attachTo: document.body })

function input(scope: Scope, label: string): DOMWrapper<HTMLInputElement> {
  const found = scope.findAll('label').find((node) => node.text().replace(/\s+/g, ' ').startsWith(label))
  if (!found) throw new Error(`Label tidak ditemukan: ${label}`)
  return scope.find<HTMLInputElement>(`#${found.attributes('for')}`)
}

function radio(wrapper: VueWrapper, group: string, text: string): DOMWrapper<Element> {
  const container = wrapper.find(`[role="radiogroup"][aria-label="${group}"]`)
  const found = container.findAll('[role="radio"]').find((node) => node.text() === text)
  if (!found) throw new Error(`Pilihan tidak ditemukan: ${group} / ${text}`)
  return found
}

async function settle() {
  await vi.advanceTimersByTimeAsync(300)
  await nextTick()
}

/** Mengisi kasus PRD 13.4: 50 lot di Rp1.500, tambah dana Rp20 juta di Rp1.400. */
async function fillCaseE(wrapper: VueWrapper) {
  await input(wrapper, 'Posisi Lama').setValue('50')
  await input(wrapper, 'Harga Rata-Rata Lama').setValue('1500')
  await input(wrapper, 'Harga Entry Tambahan').setValue('1400')
  await input(wrapper, 'Dana Tambahan').setValue('20000000')
  await settle()
}

beforeEach(() => vi.useFakeTimers())

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

describe('Average Posisi: saham (PRD 13.4)', () => {
  it('awalnya menampilkan petunjuk, profil aktif, dan fee bawaan sebagai petunjuk kolom', () => {
    const wrapper = mountView(setup())
    expect(wrapper.text()).toContain('Isi posisi lama')
    expect(wrapper.text()).toContain('Profil aktif: Broker A')
    expect(wrapper.text()).toContain('Memakai profil Broker A: 0,15%')
  })

  it('belum lengkap menampilkan daftar kolom', async () => {
    const wrapper = mountView(setup())
    await input(wrapper, 'Posisi Lama').setValue('50')
    await settle()
    expect(wrapper.text()).toContain('Lengkapi 3 kolom')
    expect(wrapper.text()).toContain('Dana Tambahan')
  })

  it('hasil lengkap sesuai PRD 13.4', async () => {
    const wrapper = mountView(setup())
    await fillCaseE(wrapper)
    const text = wrapper.text()
    for (const expected of [
      'Rp1.426,04',
      'Turun Rp73,96 (4,93%) dari Rp1.500,00',
      'Lot Tambahan',
      '142',
      'Total Lot',
      '192',
      'Rp19.880.000,00',
      'Rp29.820,00',
      'Sisa Dana',
      'Rp90.180,00',
      'Rp1.431,76',
    ]) {
      expect(text, expected).toContain(expected)
    }
  })

  it('mode jumlah unit: 100 lot tanpa sisa dana', async () => {
    const wrapper = mountView(setup())
    await fillCaseE(wrapper)
    await radio(wrapper, 'Cara menambah', 'Jumlah unit').trigger('click')
    await input(wrapper, 'Jumlah Tambahan (lot)').setValue('100')
    await settle()
    expect(wrapper.text()).toContain('Rp1.433,33')
    expect(wrapper.text()).not.toContain('Sisa Dana')
  })

  it('entry di atas harga lama: harga rata-rata naik', async () => {
    const wrapper = mountView(setup())
    await input(wrapper, 'Posisi Lama').setValue('100')
    await input(wrapper, 'Harga Rata-Rata Lama').setValue('1000')
    await input(wrapper, 'Harga Entry Tambahan').setValue('1200')
    await radio(wrapper, 'Cara menambah', 'Jumlah unit').trigger('click')
    await input(wrapper, 'Jumlah Tambahan (lot)').setValue('50')
    await settle()
    expect(wrapper.text()).toContain('Rp1.066,67')
    expect(wrapper.text()).toContain('Naik Rp66,67 (6,67%) dari Rp1.000,00')
  })

  it('dana tidak cukup untuk satu lot: peringatan dan harga rata-rata tidak berubah', async () => {
    const wrapper = mountView(setup())
    await fillCaseE(wrapper)
    await input(wrapper, 'Dana Tambahan').setValue('100000')
    await settle()
    expect(wrapper.text()).toContain('Di Bawah Minimal Lot')
    expect(wrapper.text()).toContain('Tidak berubah dari Rp1.500,00')
  })

  it('posisi lama berdesimal ditolak segera, dan hasil ditahan setelah jeda', async () => {
    const wrapper = mountView(setup())
    await fillCaseE(wrapper)
    await input(wrapper, 'Posisi Lama').setValue('50,5')
    expect(wrapper.text()).toContain('Posisi Lama (lot) harus bilangan bulat.')
    await settle()
    expect(wrapper.text()).toContain('Perbaiki 1 galat untuk melihat hasil')
  })

  it('harga entry "1.400" ditandai galat dengan saran penulisan', async () => {
    const wrapper = mountView(setup())
    await fillCaseE(wrapper)
    await input(wrapper, 'Harga Entry Tambahan').setValue('1.400')
    expect(wrapper.text()).toContain('Apakah maksud Anda 1400?')
  })

  it('stempel draf muncul setelah mengetik dan Reset mengosongkan form', async () => {
    const wrapper = mountView(setup())
    expect(wrapper.text()).not.toContain('Draf dari')
    await input(wrapper, 'Posisi Lama').setValue('50')
    expect(wrapper.text()).toContain('Draf dari')
    await wrapper.findAll('button').find((node) => node.text() === 'Reset')!.trigger('click')
    expect(input(wrapper, 'Posisi Lama').element.value).toBe('')
    expect(wrapper.text()).not.toContain('Draf dari')
  })
})

describe('Average Posisi: crypto', () => {
  it('mode dana pada kuotasi Rupiah dengan presisi dan fee dari profil', async () => {
    const env = setup({ crypto: true })
    env.market.spotMode = 'crypto'
    const wrapper = mountView(env)
    expect(wrapper.text()).toContain('Profil aktif: Exchange X')
    expect(wrapper.text()).toContain('Aturan exchange')

    await input(wrapper, 'Posisi Lama').setValue('0,5')
    await input(wrapper, 'Harga Rata-Rata Lama').setValue('60000')
    await input(wrapper, 'Harga Entry Tambahan').setValue('50000')
    await input(wrapper, 'Dana Tambahan').setValue('10000000')
    await settle()
    const text = wrapper.text()
    for (const expected of ['Rp50.024,96', 'Koin Tambahan', '199,8001', 'Total Koin', 'Rp9.990.005,00', 'Rp50.125,11']) {
      expect(text, expected).toContain(expected)
    }
  })
})