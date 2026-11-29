// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { DOMWrapper, VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { routes } from '@/router/routes'
import { useFuturesStore } from '@/stores/futures'
import { useProfilesStore } from '@/stores/profiles'
import type { CryptoProfile } from '@/types/profile'
import type { StorageLike } from '@/types/storage'
import FuturesView from '@/views/FuturesView.vue'

/*
 * Pengujian antarmuka Futures dengan DOM nyata (jsdom). Jeda hitung otomatis 300 ms
 * dimajukan dengan timer palsu. Nilai harapan berasal dari PRD bagian 13.3 dan model
 * referensi Python eksak.
 */
function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

const cryptoProfile: Omit<CryptoProfile, 'id'> = {
  name: 'Exchange X',
  type: 'crypto',
  spot: {},
  futures: { makerFeePct: 0.02, takerFeePct: 0.05, mmrPct: 0.5, stepSize: 0.001, fundingIntervalHours: 8 },
}

function setup(profile: Omit<CryptoProfile, 'id'> | null = cryptoProfile) {
  vi.stubGlobal('localStorage', memoryStorage())
  const pinia = createPinia()
  setActivePinia(pinia)
  const profiles = useProfilesStore(pinia)
  if (profile) profiles.addProfile(profile)
  const router = createRouter({ history: createMemoryHistory(), routes })
  return { pinia, router, futures: useFuturesStore(pinia) }
}

type Env = ReturnType<typeof setup>
type Scope = VueWrapper | DOMWrapper<Element>

const mountView = (env: Env) =>
  mount(FuturesView, { global: { plugins: [env.pinia, env.router] }, attachTo: document.body })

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

function button(wrapper: VueWrapper, text: string): DOMWrapper<HTMLButtonElement> {
  const found = wrapper.findAll('button').find((node) => node.text() === text)
  if (!found) throw new Error(`Tombol tidak ditemukan: ${text}`)
  return found as DOMWrapper<HTMLButtonElement>
}

async function settle() {
  await vi.advanceTimersByTimeAsync(300)
  await nextTick()
}

/** Mengisi kasus A PRD 13.3 (Long, Manual, margin 500), dengan atau tanpa funding. */
async function fillCaseA(wrapper: VueWrapper, options: { funding?: boolean } = { funding: true }) {
  await input(wrapper, 'Saldo Tersedia').setValue('2000')
  await input(wrapper, 'Leverage').setValue('10')
  await input(wrapper, 'Margin Awal').setValue('500')
  await input(wrapper, 'Harga Entry').setValue('60000')
  await input(wrapper, 'Stop Loss').setValue('58800')
  await input(wrapper, 'Take Profit').setValue('63600')
  if (options.funding !== false) {
    await input(wrapper, 'Funding Rate').setValue('0,01')
    await input(wrapper, 'Durasi tahan').setValue('24')
  }
  await settle()
}

beforeEach(() => vi.useFakeTimers())

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

describe('Futures: keadaan awal dan kasus A (PRD 13.3)', () => {
  it('awalnya menampilkan petunjuk, profil aktif, dan nilai bawaan profil sebagai petunjuk kolom', () => {
    const wrapper = mountView(setup())
    expect(wrapper.text()).toContain('Isi Saldo Tersedia, Leverage, ukuran posisi')
    expect(wrapper.text()).toContain('Profil aktif: Exchange X')
    expect(wrapper.text()).toContain('Memakai profil Exchange X: 0,02%')
    expect(wrapper.text()).toContain('Memakai profil Exchange X: 0,05%')
    expect(wrapper.text()).toContain('Memakai profil Exchange X: 0,001')
    expect(wrapper.text()).toContain('Memakai profil Exchange X: 8 jam')
  })

  it('belum lengkap menampilkan daftar kolom', async () => {
    const wrapper = mountView(setup())
    await input(wrapper, 'Saldo Tersedia').setValue('2000')
    await settle()
    expect(wrapper.text()).toContain('Lengkapi 5 kolom')
    expect(wrapper.text()).toContain('Take Profit')
  })

  it('hasil lengkap sesuai tabel PRD 13.3 kasus A', async () => {
    const wrapper = mountView(setup())
    await fillCaseA(wrapper)
    const text = wrapper.text()
    for (const expected of [
      '0,083',
      '4.980,00 USDT',
      '498,00 USDT',
      '1.502,00 USDT',
      '10x',
      'Efektif 2,49x',
      '60.060,03 USDT',
      '2,82 : 1',
      '+298,80 USDT',
      '-2,05 USDT',
      '+296,75 USDT',
      '-1,49 USDT',
      '+295,25 USDT',
      '-104,53 USDT',
      '+59,29%',
      '-20,99%',
      'Funding (3 interval, estimasi)',
      '36.132,34 USDT',
      '54.328,81 USDT',
      '39,78%',
      '9,45%',
    ]) {
      expect(text, expected).toContain(expected)
    }
    expect(text).not.toContain('BAHAYA LIKUIDASI')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(text.match(/Aman/g)).toHaveLength(2)
  })

  it('jenis order Entry dan TP Taker mengubah fee (model referensi)', async () => {
    const wrapper = mountView(setup())
    await fillCaseA(wrapper)
    await radio(wrapper, 'Jenis order Entry', 'Taker').trigger('click')
    await radio(wrapper, 'Jenis order TP', 'Taker').trigger('click')
    await settle()
    expect(wrapper.text()).toContain('+292,18 USDT')
    expect(wrapper.text()).toContain('-106,02 USDT')
    expect(wrapper.text()).toContain('2,76 : 1')
  })

  it('arah Short memberi kasus C', async () => {
    const wrapper = mountView(setup())
    await fillCaseA(wrapper)
    await radio(wrapper, 'Arah posisi', 'Short').trigger('click')
    await input(wrapper, 'Stop Loss').setValue('61200')
    await input(wrapper, 'Take Profit').setValue('56400')
    await settle()
    const text = wrapper.text()
    for (const expected of ['+298,36 USDT', '-101,64 USDT', '2,94 : 1', '59.976,01 USDT', '83.624,45 USDT', '65.627,05 USDT']) {
      expect(text, expected).toContain(expected)
    }
  })
})

describe('Futures: panel Funding dan nilai tersembunyi (CP-6)', () => {
  const header = (wrapper: VueWrapper, title: string) =>
    wrapper.findAll('h3 button').find((node) => node.text().startsWith(title))!

  it('header menampilkan ringkasan saat dilipat dan nilai yang terisi tetap berlaku', async () => {
    const wrapper = mountView(setup())
    expect(header(wrapper, 'Funding').text()).toContain('Tidak dihitung')
    expect(header(wrapper, 'Funding').attributes('aria-expanded')).toBe('false')

    await fillCaseA(wrapper)
    expect(header(wrapper, 'Funding').attributes('aria-expanded')).toBe('false')
    expect(header(wrapper, 'Funding').text()).toContain('Funding 0,01% x 3')
    expect(wrapper.text()).toContain('-1,49 USDT')
  })

  it('panel dapat dibuka dan ditutup', async () => {
    const wrapper = mountView(setup())
    await header(wrapper, 'Funding').trigger('click')
    expect(header(wrapper, 'Funding').attributes('aria-expanded')).toBe('true')
    await header(wrapper, 'Funding').trigger('click')
    expect(header(wrapper, 'Funding').attributes('aria-expanded')).toBe('false')
  })

  it('panel kosong: baris Funding berlabel "Tidak dihitung" dan hasil tanpa funding', async () => {
    const wrapper = mountView(setup())
    await fillCaseA(wrapper, { funding: false })
    expect(wrapper.text()).toContain('Tidak dihitung')
    expect(wrapper.text()).toContain('+296,75 USDT')
    expect(wrapper.text()).toContain('-103,04 USDT')
    expect(wrapper.text()).not.toContain('interval, estimasi)')
  })

  it('hanya sebagian panel terisi: ringkasan menandai belum lengkap', async () => {
    const wrapper = mountView(setup())
    await input(wrapper, 'Funding Rate').setValue('0,01')
    expect(header(wrapper, 'Funding').text()).toContain('Belum lengkap')
  })
})

describe('Futures: Manajemen Risiko dan posisi lain (CP-7)', () => {
  async function riskMode(wrapper: VueWrapper) {
    await radio(wrapper, 'Mode ukuran posisi', 'Manajemen Risiko').trigger('click')
    await input(wrapper, 'Saldo Tersedia').setValue('2000')
    await input(wrapper, 'Leverage').setValue('10')
    await input(wrapper, 'Batas Rugi').setValue('2')
    await input(wrapper, 'Harga Entry').setValue('60000')
    await input(wrapper, 'Stop Loss').setValue('58800')
    await input(wrapper, 'Take Profit').setValue('63600')
    await input(wrapper, 'Funding Rate').setValue('0,01')
    await input(wrapper, 'Durasi tahan').setValue('24')
  }

  it('kasus B: batas rugi 2% saldo = 40 USDT, Cross tidak terlikuidasi', async () => {
    const wrapper = mountView(setup())
    await riskMode(wrapper)
    await settle()
    const text = wrapper.text()
    expect(text).toContain('Setara 40 USDT (2% dari Saldo Tersedia 2.000 USDT).')
    for (const expected of ['0,031', '1.860,00 USDT', '186,00 USDT', '+110,28 USDT', '-39,04 USDT', 'Tidak Terlikuidasi', '54.328,81 USDT', 'Batas rugi 40,00 USDT']) {
      expect(text, expected).toContain(expected)
    }
  })

  it('posisi lain terisi: persen mengacu pada Saldo Dompet Total dan total risiko gabungan tampil', async () => {
    const wrapper = mountView(setup())
    await riskMode(wrapper)
    await input(wrapper, 'Margin posisi lain').setValue('300')
    await input(wrapper, 'Rugi posisi lain').setValue('50')
    await settle()
    const text = wrapper.text()
    expect(text).toContain('Setara 46 USDT (2% dari Saldo Dompet Total 2.300 USDT).')
    expect(text).toContain('Margin 300 USDT, rugi 50 USDT')
    expect(text).toContain('0,036')
    expect(text).toContain('Saldo Dompet Total')
    expect(text).toContain('2.300,00 USDT')
    expect(text).toContain('95,34 USDT (4,15%)')
    expect(text).toContain('Estimasi likuidasi Cross tidak memperhitungkan posisi lain.')
  })

  it('satuan USDT memberi hasil yang sama dengan kasus B', async () => {
    const wrapper = mountView(setup())
    await riskMode(wrapper)
    await radio(wrapper, 'Satuan batas rugi', 'USDT').trigger('click')
    await input(wrapper, 'Batas Rugi').setValue('40')
    await settle()
    expect(wrapper.text()).toContain('0,031')
    expect(wrapper.text()).toContain('-39,04 USDT')
  })

  it('kekurangan margin: peringatan non-blokir dengan saran leverage minimal', async () => {
    const wrapper = mountView(setup())
    await riskMode(wrapper)
    await radio(wrapper, 'Satuan batas rugi', 'USDT').trigger('click')
    await input(wrapper, 'Batas Rugi').setValue('1000')
    await settle()
    expect(wrapper.text()).toContain('Leverage minimal yang disarankan: 24x.')
    expect(wrapper.text()).toContain('Ukuran Posisi (Q)')
  })
})

describe('Futures: Liquidation Guard dan galat inline', () => {
  it('leverage 50x pada Long: peringatan bahaya merah dengan mode yang terlanggar', async () => {
    const wrapper = mountView(setup())
    await fillCaseA(wrapper)
    await input(wrapper, 'Leverage').setValue('50')
    await input(wrapper, 'Margin Awal').setValue('100')
    await settle()
    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toContain('BAHAYA LIKUIDASI')
    expect(alert.text()).toContain('Likuidasi Isolated terjadi sebelum Stop Loss tercapai')
    expect(alert.text()).toContain('59.155,35 USDT')
    expect(alert.text()).toContain('di atas Stop Loss')
    expect(wrapper.text()).toContain('! BAHAYA')
  })

  it('SL di sisi yang salah untuk arah: galat inline segera dan hasil ditahan setelah jeda', async () => {
    const wrapper = mountView(setup())
    await fillCaseA(wrapper)
    await input(wrapper, 'Stop Loss').setValue('61000')
    expect(wrapper.text()).toContain('Stop Loss harus lebih rendah dari harga entry untuk posisi Long.')
    await settle()
    expect(wrapper.text()).toContain('Perbaiki 1 galat untuk melihat hasil')
    expect(wrapper.text()).not.toContain('Audit likuidasi')
  })

  it('margin melebihi saldo: pesan inline menyarankan mengurangi margin', async () => {
    const wrapper = mountView(setup())
    await fillCaseA(wrapper)
    await input(wrapper, 'Margin Awal').setValue('2500')
    expect(wrapper.text()).toContain('Kurangi margin hingga maksimum 2.000 USDT.')
  })

  it('ukuran posisi 0 dari engine tampil sebagai galat pada kolom margin', async () => {
    const wrapper = mountView(setup())
    await fillCaseA(wrapper)
    await input(wrapper, 'Margin Awal').setValue('1')
    expect(wrapper.text()).toContain('terlalu kecil untuk satu kelipatan Step Size')
    await settle()
    expect(wrapper.text()).toContain('Perbaiki 1 galat untuk melihat hasil')
  })

  it('MMR ditambah Fee Taker 100 atau lebih ditolak (CP-20)', async () => {
    const wrapper = mountView(setup())
    await fillCaseA(wrapper)
    await input(wrapper, 'MMR').setValue('60')
    await input(wrapper, 'Fee Taker').setValue('40')
    expect(wrapper.text()).toContain('MMR ditambah Fee Taker harus kurang dari 100%.')
  })

  it('minimal notional yang diketik memberi peringatan dan hasil tetap tampil', async () => {
    const wrapper = mountView(setup())
    await fillCaseA(wrapper)
    await input(wrapper, 'Minimal notional').setValue('5000')
    await settle()
    expect(wrapper.text()).toContain('di bawah minimal notional 5.000 USDT')
    expect(wrapper.text()).toContain('+295,25 USDT')
  })
})

describe('Futures: profil dan draf', () => {
  it('profil tanpa konfigurasi futures: pesan dengan tautan dan parameter menjadi wajib', async () => {
    const wrapper = mountView(setup({ name: 'Tanpa Futures', type: 'crypto', spot: {} }))
    expect(wrapper.text()).toContain('belum memiliki konfigurasi futures')
    expect(wrapper.find('a[href="/settings"]').exists()).toBe(true)
    await input(wrapper, 'Saldo Tersedia').setValue('2000')
    await settle()
    expect(wrapper.text()).toContain('Fee Maker')
    expect(wrapper.text()).toContain('Step Size')
  })

  it('tanpa profil: parameter diisi manual dan hasil sama dengan profil yang setara', async () => {
    const wrapper = mountView(setup(null))
    expect(wrapper.text()).toContain('Tanpa profil: isi parameter exchange secara manual.')
    await fillCaseA(wrapper)
    await input(wrapper, 'Fee Maker').setValue('0,02')
    await input(wrapper, 'Fee Taker').setValue('0,05')
    await input(wrapper, 'MMR').setValue('0,5')
    await input(wrapper, 'Step Size').setValue('0,001')
    await settle()
    expect(wrapper.text()).toContain('+295,25 USDT')
  })

  it('stempel draf muncul setelah mengetik dan Reset mengosongkan form', async () => {
    const wrapper = mountView(setup())
    expect(wrapper.text()).not.toContain('Draf dari')
    await input(wrapper, 'Saldo Tersedia').setValue('2000')
    expect(wrapper.text()).toContain('Draf dari')
    await button(wrapper, 'Reset').trigger('click')
    expect(input(wrapper, 'Saldo Tersedia').element.value).toBe('')
    expect(wrapper.text()).not.toContain('Draf dari')
  })
})