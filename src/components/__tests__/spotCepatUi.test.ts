// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { DOMWrapper, VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Component } from 'vue'
import { routes } from '@/router/routes'
import { useMarketStore } from '@/stores/market'
import { useProfilesStore } from '@/stores/profiles'
import { useSpotStore } from '@/stores/spot'
import type { CryptoProfile, SahamProfile } from '@/types/profile'
import type { StorageLike } from '@/types/storage'
import SpotCepatView from '@/views/SpotCepatView.vue'
import SpotView from '@/views/SpotView.vue'

/*
 * Pengujian antarmuka Spot Cepat dengan DOM nyata (jsdom). Jeda hitung otomatis 300 ms
 * dimajukan dengan timer palsu. Nilai harapan berasal dari PRD bagian 13.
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
  spot: { IDR: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 4, minOrderValue: 0 } },
}

function setup(options: { saham?: boolean; crypto?: boolean } = { saham: true }) {
  vi.stubGlobal('localStorage', memoryStorage())
  const pinia = createPinia()
  setActivePinia(pinia)
  const profiles = useProfilesStore(pinia)
  if (options.saham) profiles.addProfile(sahamProfile)
  if (options.crypto) profiles.addProfile(cryptoProfile)
  const router = createRouter({ history: createMemoryHistory(), routes })
  return { pinia, router, profiles, market: useMarketStore(pinia), spot: useSpotStore(pinia) }
}

type Env = ReturnType<typeof setup>

function mountView(component: Component, env: Env) {
  return mount(component, { global: { plugins: [env.pinia, env.router] }, attachTo: document.body })
}

type Scope = VueWrapper | DOMWrapper<Element>

function input(scope: Scope, label: string): DOMWrapper<HTMLInputElement> {
  const found = scope.findAll('label').find((node) => node.text().replace(/\s+/g, ' ').startsWith(label))
  if (!found) throw new Error(`Label tidak ditemukan: ${label}`)
  return scope.find<HTMLInputElement>(`#${found.attributes('for')}`)
}

function button(wrapper: VueWrapper, text: string): DOMWrapper<HTMLButtonElement> {
  const found = wrapper.findAll('button').find((node) => node.text() === text)
  if (!found) throw new Error(`Tombol tidak ditemukan: ${text}`)
  return found as DOMWrapper<HTMLButtonElement>
}

/** Mengisi kasus PRD 13.1 pada form Spot Cepat dan menunggu jeda hitung otomatis. */
async function fillCaseA(wrapper: VueWrapper, entries = ['1480', '1390', '1120', '1020']) {
  await input(wrapper, 'Modal Alokasi').setValue('100000000')
  await input(wrapper, 'Stop Loss').setValue('900')
  await input(wrapper, 'Harga Entry 1').setValue(entries[0]!)
  for (const value of entries.slice(1)) {
    await button(wrapper, 'Tambah level entry').trigger('click')
    const index = wrapper.findAll('label').filter((node) => node.text().startsWith('Harga Entry')).length
    await input(wrapper, `Harga Entry ${index}`).setValue(value)
  }
  await input(wrapper, 'Harga TP 1').setValue('1800')
  await settle()
}

async function settle() {
  await vi.advanceTimersByTimeAsync(300)
  await nextTick()
}

beforeEach(() => vi.useFakeTimers())

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

describe('Spot Cepat: keadaan awal dan hasil saham (PRD 13.1)', () => {
  it('awalnya menampilkan petunjuk dan profil aktif', () => {
    const wrapper = mountView(SpotCepatView, setup())
    expect(wrapper.text()).toContain('Isi Modal Alokasi, Stop Loss, harga entry, dan harga TP untuk melihat hasil.')
    expect(wrapper.text()).toContain('Profil aktif: Broker A')
    expect(wrapper.text()).toContain('Memakai profil Broker A: 0,15%')
    expect(wrapper.text()).toContain('Memakai profil Broker A: 0,25%')
  })

  it('tanpa profil menampilkan pesan dan fee menjadi kolom wajib', async () => {
    const wrapper = mountView(SpotCepatView, setup({}))
    expect(wrapper.text()).toContain('Tanpa profil: isi fee beli dan fee jual secara manual.')
    await input(wrapper, 'Modal Alokasi').setValue('100000000')
    await settle()
    expect(wrapper.text()).toContain('Lengkapi 5 kolom')
    expect(wrapper.text()).toContain('Fee Beli')
  })

  it('belum lengkap: "Lengkapi N kolom" dengan daftar kolom', async () => {
    const wrapper = mountView(SpotCepatView, setup())
    await input(wrapper, 'Modal Alokasi').setValue('100000000')
    await settle()
    expect(wrapper.text()).toContain('Lengkapi 3 kolom')
    expect(wrapper.text()).toContain('Stop Loss')
    expect(wrapper.text()).toContain('Harga TP 1')
  })

  it('hasil lengkap sesuai tabel PRD 13.1 dan urutan input bebas diurutkan di hasil', async () => {
    const wrapper = mountView(SpotCepatView, setup())
    await fillCaseA(wrapper, ['1120', '1480', '1020', '1390'])

    const text = wrapper.text()
    expect(text).toContain('Rp99.786.455,50')
    expect(text).toContain('Rp213.544,50')
    expect(text).toContain('Rp1.140,01')
    expect(text).toContain('874')
    expect(text).toContain('-Rp21.323.105,50')
    expect(text).toContain('21,32% dari Modal Alokasi')
    expect(text).toContain('+Rp57.140.244,50')
    expect(text).toContain('2,68 : 1')

    const rows = wrapper.findAll('table')[0]!.findAll('tbody tr')
    expect(rows.map((row) => row.findAll('th, td').map((cell) => cell.text()).slice(0, 4))).toEqual([
      ['E1', 'Rp1.480', '13,44%', '90'],
      ['E2', 'Rp1.390', '14,95%', '107'],
      ['E3', 'Rp1.120', '26,82%', '239'],
      ['E4', 'Rp1.020', '44,79%', '438'],
    ])
  })

  it('hasil meredup selama jeda dan baru berubah setelah 300 ms', async () => {
    const wrapper = mountView(SpotCepatView, setup())
    await fillCaseA(wrapper)
    await input(wrapper, 'Modal Alokasi').setValue('50000000')
    expect(wrapper.text()).toContain('Rp99.786.455,50')
    expect(wrapper.html()).toContain('opacity-60')
    await settle()
    expect(wrapper.text()).not.toContain('Rp99.786.455,50')
    expect(wrapper.html()).not.toContain('opacity-60')
  })

  it('metode Fix mengubah hasil menjadi 813 lot', async () => {
    const wrapper = mountView(SpotCepatView, setup())
    await fillCaseA(wrapper)
    await wrapper.get('select').setValue('fix')
    await settle()
    expect(wrapper.text()).toContain('813')
    expect(wrapper.text()).toContain('Rp99.646.245,50')
  })

  it('fee yang diketik menggantikan fee profil', async () => {
    const wrapper = mountView(SpotCepatView, setup())
    await fillCaseA(wrapper)
    await input(wrapper, 'Fee Beli').setValue('0,2')
    await settle()
    expect(wrapper.text()).not.toContain('Rp99.786.455,50')
    expect(wrapper.text()).toContain('Terbaca: 0,2%')
  })
})

describe('Spot Cepat: galat dan peringatan inline', () => {
  it('"1.480" tampil seketika sebagai galat dengan saran, dan hasil ditahan setelah jeda', async () => {
    const wrapper = mountView(SpotCepatView, setup())
    await fillCaseA(wrapper)
    await input(wrapper, 'Harga Entry 1').setValue('1.480')
    expect(wrapper.text()).toContain('Apakah maksud Anda 1480? Tulis tanpa pemisah ribuan.')
    await settle()
    expect(wrapper.text()).toContain('Perbaiki 1 galat untuk melihat hasil')
    expect(wrapper.text()).not.toContain('Rp99.786.455,50')
  })

  it('entry di bawah Stop Loss menandai kolom entry terkait tanpa menghalangi kolom lain', async () => {
    const wrapper = mountView(SpotCepatView, setup())
    await fillCaseA(wrapper)
    await input(wrapper, 'Stop Loss').setValue('1100')
    await input(wrapper, 'Harga Entry 4').setValue('1020')
    expect(wrapper.text()).toContain('Harga Entry 4 harus lebih besar dari Stop Loss.')
    await input(wrapper, 'Modal Alokasi').setValue('90000000')
    expect(input(wrapper, 'Modal Alokasi').element.value).toBe('90000000')
  })

  it('bukan kelipatan fraksi: peringatan non-blokir dan hasil tetap tampil', async () => {
    const wrapper = mountView(SpotCepatView, setup())
    await fillCaseA(wrapper, ['1482', '1390', '1120', '1020'])
    expect(wrapper.text()).toContain('Harga Entry 1 bukan kelipatan fraksi BEI (Rp5 pada rentang harga ini).')
    expect(wrapper.text()).toContain('Total Modal Terpakai Bersih')
  })

  it('total pembagian TP bukan 100 menahan hasil dan menampilkan galat di bawah daftar TP', async () => {
    const wrapper = mountView(SpotCepatView, setup())
    await fillCaseA(wrapper)
    await button(wrapper, 'Tambah level TP').trigger('click')
    await input(wrapper, 'Harga TP 2').setValue('1900')
    await settle()
    expect(wrapper.text()).toContain('Pembagian jual bawaan: 50% / 50%')

    await input(wrapper, 'Jual di TP 1').setValue('50')
    await input(wrapper, 'Jual di TP 2').setValue('30')
    expect(wrapper.text()).toContain('Total pembagian jual harus 100% (saat ini 80%).')
    await settle()
    expect(wrapper.text()).toContain('Perbaiki 1 galat untuk melihat hasil')

    await input(wrapper, 'Jual di TP 2').setValue('50')
    await settle()
    expect(wrapper.text()).toContain('Total Modal Terpakai Bersih')
  })

  it('modal terlalu kecil: hasil lengkap dengan catatan Di Bawah Minimal Lot dan penjelasan', async () => {
    const wrapper = mountView(SpotCepatView, setup())
    await fillCaseA(wrapper)
    await input(wrapper, 'Modal Alokasi').setValue('100000')
    await settle()
    expect(wrapper.text()).toContain('Modal Alokasi terlalu kecil untuk membeli satu lot')
    expect(wrapper.text()).toContain('! Di Bawah Minimal Lot')
  })
})

describe('Spot Cepat: baris level', () => {
  it('menambah dan menghapus baris entry dan TP; satu baris tersisa tanpa tombol Hapus', async () => {
    const wrapper = mountView(SpotCepatView, setup())
    expect(wrapper.findAll('button').some((node) => node.text() === 'Hapus')).toBe(false)

    await button(wrapper, 'Tambah level entry').trigger('click')
    await button(wrapper, 'Tambah level TP').trigger('click')
    expect(wrapper.text()).toContain('Harga Entry 2')
    expect(wrapper.text()).toContain('Harga TP 2')

    await wrapper.get('[aria-label="Hapus Harga Entry 2"]').trigger('click')
    await wrapper.get('[aria-label="Hapus Harga TP 2"]').trigger('click')
    expect(wrapper.text()).not.toContain('Harga Entry 2')
    expect(wrapper.text()).not.toContain('Harga TP 2')
  })

  it('tombol tambah hilang pada batas 10 baris', async () => {
    const wrapper = mountView(SpotCepatView, setup())
    for (let i = 0; i < 9; i++) await button(wrapper, 'Tambah level entry').trigger('click')
    expect(wrapper.findAll('label').filter((node) => node.text().startsWith('Harga Entry'))).toHaveLength(10)
    expect(wrapper.findAll('button').some((node) => node.text() === 'Tambah level entry')).toBe(false)
  })
})

describe('Spot Cepat: draf dan Reset', () => {
  it('menampilkan stempel draf setelah mengetik dan Reset mengosongkan input', async () => {
    const env = setup()
    const wrapper = mountView(SpotCepatView, env)
    expect(wrapper.text()).not.toContain('Draf dari')
    await input(wrapper, 'Modal Alokasi').setValue('100000000')
    expect(wrapper.text()).toContain('Draf dari')

    await button(wrapper, 'Reset').trigger('click')
    expect(input(wrapper, 'Modal Alokasi').element.value).toBe('')
    expect(wrapper.text()).not.toContain('Draf dari')
  })
})

describe('Spot Cepat: mode crypto', () => {
  it('hasil Equal Risk kasus PRD 13.2 dengan satuan Koin dan presisi dari profil', async () => {
    const env = setup({ crypto: true })
    env.market.spotMode = 'crypto'
    const wrapper = mountView(SpotCepatView, env)
    expect(wrapper.text()).toContain('Profil aktif: Exchange X')
    expect(wrapper.text()).toContain('Aturan exchange')

    await fillCaseA(wrapper)
    const text = wrapper.text()
    expect(text).toContain('9.075,1995')
    expect(text).toContain('87.606,2630')
    expect(text).toContain('Rp99.999.999,71')
    expect(text).toContain('Rp0,29')
    expect(text).toContain('Total Koin')
    expect(text).toContain('2,71 : 1')
  })

  it('kuotasi USDT tanpa konfigurasi di profil menampilkan pesan dan tautan ke Pengaturan', async () => {
    const env = setup({ crypto: true })
    env.market.spotMode = 'crypto'
    const wrapper = mountView(SpotCepatView, env)
    await wrapper.findAll('[role="radio"]').find((node) => node.text() === 'USDT')!.trigger('click')
    expect(wrapper.text()).toContain('belum memiliki konfigurasi spot USDT')
    expect(wrapper.find('a[href="/settings"]').exists()).toBe(true)
  })
})

describe('Spot: mode pasar dan input terpisah per mode (CP-8)', () => {
  async function spotAt(env: Env) {
    await env.router.push('/spot/cepat')
    await env.router.isReady()
    const wrapper = mountView(SpotView, env)
    await vi.advanceTimersByTimeAsync(0)
    await nextTick()
    return wrapper
  }

  it('berpindah mode menampilkan set input terpisah dan kembali ke set semula', async () => {
    const env = setup({ saham: true, crypto: true })
    const wrapper = await spotAt(env)
    expect(wrapper.text()).toContain('Profil aktif: Broker A')

    await input(wrapper, 'Modal Alokasi').setValue('100000000')

    await wrapper.findAll('[role="radio"]').find((node) => node.text() === 'Crypto')!.trigger('click')
    await nextTick()
    expect(env.market.spotMode).toBe('crypto')
    expect(wrapper.text()).toContain('Profil aktif: Exchange X')
    expect(input(wrapper, 'Modal Alokasi').element.value).toBe('')

    await input(wrapper, 'Modal Alokasi').setValue('5000000')
    await wrapper.findAll('[role="radio"]').find((node) => node.text() === 'Saham')!.trigger('click')
    await nextTick()
    expect(input(wrapper, 'Modal Alokasi').element.value).toBe('100000000')
    expect(env.spot.forms.crypto.capital).toBe('5000000')
  })

  it('Reset hanya mengosongkan mode yang sedang aktif', async () => {
    const env = setup({ saham: true, crypto: true })
    const wrapper = await spotAt(env)
    await input(wrapper, 'Modal Alokasi').setValue('100000000')
    await wrapper.findAll('[role="radio"]').find((node) => node.text() === 'Crypto')!.trigger('click')
    await nextTick()
    await input(wrapper, 'Modal Alokasi').setValue('5000000')

    await button(wrapper, 'Reset').trigger('click')
    expect(env.spot.forms.crypto.capital).toBe('')
    expect(env.spot.forms.saham.capital).toBe('100000000')
  })
})