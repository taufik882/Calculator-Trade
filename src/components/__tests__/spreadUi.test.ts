// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { DOMWrapper, VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { routes } from '@/router/routes'
import { useProfilesStore } from '@/stores/profiles'
import type { CryptoProfile } from '@/types/profile'
import type { StorageLike } from '@/types/storage'
import SpreadView from '@/views/SpreadView.vue'

/*
 * Pengujian antarmuka Spread dengan DOM nyata (jsdom). Jeda hitung otomatis 300 ms dimajukan
 * dengan timer palsu. Nilai harapan dari PRD 13.5 dan model referensi Python eksak.
 */
function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

const bothQuotes: Omit<CryptoProfile, 'id'> = {
  name: 'Exchange X',
  type: 'crypto',
  spot: {
    IDR: { feeBuyPct: 0.1, feeSellPct: 0.1, quantityDecimals: 6, minOrderValue: 10000 },
    USDT: { feeBuyPct: 0.05, feeSellPct: 0.06, quantityDecimals: 6, minOrderValue: 5 },
  },
}

const idrOnly: Omit<CryptoProfile, 'id'> = { ...bothQuotes, spot: { IDR: bothQuotes.spot.IDR } }

function setup(profile: Omit<CryptoProfile, 'id'> | null = bothQuotes) {
  vi.stubGlobal('localStorage', memoryStorage())
  const pinia = createPinia()
  setActivePinia(pinia)
  if (profile) useProfilesStore(pinia).addProfile(profile)
  const router = createRouter({ history: createMemoryHistory(), routes })
  return { pinia, router }
}

type Env = ReturnType<typeof setup>
type Scope = VueWrapper | DOMWrapper<Element>

const mountView = (env: Env) =>
  mount(SpreadView, { global: { plugins: [env.pinia, env.router] }, attachTo: document.body })

function input(scope: Scope, label: string): DOMWrapper<HTMLInputElement> {
  const found = scope.findAll('label').find((node) => node.text().replace(/\s+/g, ' ').startsWith(label))
  if (!found) throw new Error(`Label tidak ditemukan: ${label}`)
  return scope.find<HTMLInputElement>(`#${found.attributes('for')}`)
}

function quote(wrapper: VueWrapper, text: string): DOMWrapper<Element> {
  const found = wrapper.find('[role="radiogroup"][aria-label="Kuotasi"]').findAll('[role="radio"]').find((node) => node.text() === text)
  if (!found) throw new Error(`Kuotasi tidak ditemukan: ${text}`)
  return found
}

async function settle() {
  await vi.advanceTimersByTimeAsync(300)
  await nextTick()
}

async function fillPrd(wrapper: VueWrapper) {
  await input(wrapper, 'Bid').setValue('0,95')
  await input(wrapper, 'Ask').setValue('1')
  await settle()
}

beforeEach(() => vi.useFakeTimers())

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

describe('Spread: keadaan awal dan kasus PRD 13.5', () => {
  it('awalnya menampilkan petunjuk, profil aktif, dan fee bawaan sebagai petunjuk kolom', () => {
    const wrapper = mountView(setup())
    expect(wrapper.text()).toContain('Isi Bid dan Ask')
    expect(wrapper.text()).toContain('Profil aktif: Exchange X')
    expect(wrapper.text()).toContain('Memakai profil Exchange X: 0,1%')
  })

  it('belum lengkap: Ask belum diisi', async () => {
    const wrapper = mountView(setup())
    await input(wrapper, 'Bid').setValue('0,95')
    await settle()
    expect(wrapper.text()).toContain('Lengkapi 1 kolom')
    expect(wrapper.text()).toContain('Ask')
  })

  it('hasil lengkap sesuai PRD 13.5', async () => {
    const wrapper = mountView(setup())
    await fillPrd(wrapper)
    const text = wrapper.text()
    for (const expected of [
      'Rp0,0500',
      '5,13%',
      'Terhadap harga tengah Rp0,9750',
      'Rp1,0020',
      'Fee beli 0,1% dan fee jual 0,1%',
      '5,47%',
      'Tanpa fee: 5,26%',
      'level teratas order book',
    ]) {
      expect(text, expected).toContain(expected)
    }
  })

  it('fee yang diketik menggantikan fee profil (model referensi)', async () => {
    const wrapper = mountView(setup())
    await fillPrd(wrapper)
    await input(wrapper, 'Fee Beli').setValue('0,2')
    await input(wrapper, 'Fee Jual').setValue('0,3')
    await settle()
    expect(wrapper.text()).toContain('Rp1,0050')
    expect(wrapper.text()).toContain('5,79%')
  })

  it('kedua fee nol: catatan bahwa kenaikan hanya mencerminkan spread', async () => {
    const wrapper = mountView(setup())
    await fillPrd(wrapper)
    await input(wrapper, 'Fee Beli').setValue('0')
    await input(wrapper, 'Fee Jual').setValue('0')
    await settle()
    expect(wrapper.text()).toContain('Kedua fee bernilai 0')
    expect(wrapper.text()).toContain('Rp1,0000')
  })

  it('harga mikro memakai desimal sesuai isian', async () => {
    const wrapper = mountView(setup())
    await input(wrapper, 'Bid').setValue('0,0000125')
    await input(wrapper, 'Ask').setValue('0,000013')
    await input(wrapper, 'Fee Beli').setValue('0,2')
    await input(wrapper, 'Fee Jual').setValue('0,3')
    await settle()
    expect(wrapper.text()).toContain('Rp0,0000005')
    expect(wrapper.text()).toContain('Rp0,0000131')
    expect(wrapper.text()).toContain('4,52%')
  })
})

describe('Spread: pemilih kuotasi dan fee bawaan (CP-5)', () => {
  it('berpindah ke USDT mengganti satuan, petunjuk fee, dan hasil', async () => {
    const wrapper = mountView(setup())
    await fillPrd(wrapper)
    await quote(wrapper, 'USDT').trigger('click')
    await settle()
    const text = wrapper.text()
    expect(text).toContain('Memakai profil Exchange X: 0,05%')
    expect(text).toContain('Memakai profil Exchange X: 0,06%')
    expect(text).toContain('0,0500 USDT')
    expect(text).toContain('1,0011 USDT')
    expect(text).toContain('5,38%')
  })

  it('profil tanpa konfigurasi USDT: pesan dengan tautan dan fee menjadi wajib', async () => {
    const wrapper = mountView(setup(idrOnly))
    await fillPrd(wrapper)
    await quote(wrapper, 'USDT').trigger('click')
    await settle()
    expect(wrapper.text()).toContain('belum memiliki konfigurasi spot USDT')
    expect(wrapper.find('a[href="/settings"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Lengkapi 2 kolom')
    expect(wrapper.text()).toContain('Fee Beli')
  })

  it('tanpa profil: fee wajib diisi manual', async () => {
    const wrapper = mountView(setup(null))
    expect(wrapper.text()).toContain('Tanpa profil: isi fee beli dan fee jual secara manual.')
    await fillPrd(wrapper)
    expect(wrapper.text()).toContain('Lengkapi 2 kolom')
    await input(wrapper, 'Fee Beli').setValue('0,1')
    await input(wrapper, 'Fee Jual').setValue('0,1')
    await settle()
    expect(wrapper.text()).toContain('5,47%')
  })
})

describe('Spread: galat inline dan draf', () => {
  it('Ask lebih kecil dari Bid: pesan data pasar terbalik dan hasil ditahan', async () => {
    const wrapper = mountView(setup())
    await input(wrapper, 'Bid').setValue('1')
    await input(wrapper, 'Ask').setValue('0,95')
    expect(wrapper.text()).toContain('Data pasar terbalik: Ask lebih kecil dari Bid.')
    await settle()
    expect(wrapper.text()).toContain('Perbaiki 1 galat untuk melihat hasil')
    expect(wrapper.text()).not.toContain('Harga Jual Impas')
  })

  it('fee jual 100 ditolak karena penyebut harga impas nol', async () => {
    const wrapper = mountView(setup())
    await fillPrd(wrapper)
    await input(wrapper, 'Fee Jual').setValue('100')
    expect(wrapper.text()).toContain('Fee Jual harus kurang dari 100.')
  })

  it('stempel draf muncul setelah mengetik dan Reset mengosongkan form', async () => {
    const wrapper = mountView(setup())
    expect(wrapper.text()).not.toContain('Draf dari')
    await input(wrapper, 'Bid').setValue('1')
    expect(wrapper.text()).toContain('Draf dari')
    await wrapper.findAll('button').find((node) => node.text() === 'Reset')!.trigger('click')
    expect(input(wrapper, 'Bid').element.value).toBe('')
    expect(wrapper.text()).not.toContain('Draf dari')
  })
})