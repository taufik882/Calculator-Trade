// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { DOMWrapper, VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { routes } from '@/router/routes'
import { useAnalysisStore } from '@/stores/analysis'
import { useProfilesStore } from '@/stores/profiles'
import { useSpotStore } from '@/stores/spot'
import type { SahamProfile } from '@/types/profile'
import type { StorageLike } from '@/types/storage'
import AnalysisView from '@/views/AnalysisView.vue'

/*
 * Pengujian antarmuka Spot Analisis Bagian 1 dengan DOM nyata (jsdom). Jeda hitung otomatis 300 ms
 * dimajukan dengan timer palsu. Nilai harapan dari PRD 13.1 dan model referensi Python eksak.
 * Input diisi lewat store agar pengujian fokus pada tampilan dan interaksi, bukan pada pengetikan.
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

function setup() {
  vi.stubGlobal('localStorage', memoryStorage())
  const pinia = createPinia()
  setActivePinia(pinia)
  useProfilesStore(pinia).addProfile(sahamProfile)
  const router = createRouter({ history: createMemoryHistory(), routes })
  return { pinia, router, analysis: useAnalysisStore(pinia), spot: useSpotStore(pinia) }
}

type Env = ReturnType<typeof setup>
type Scope = VueWrapper | DOMWrapper<Element>

const mountView = (env: Env) =>
  mount(AnalysisView, { global: { plugins: [env.pinia, env.router] }, attachTo: document.body })

function input(scope: Scope, label: string): DOMWrapper<HTMLInputElement> {
  const found = scope.findAll('label').find((node) => node.text().replace(/\s+/g, ' ').startsWith(label))
  if (!found) throw new Error(`Label tidak ditemukan: ${label}`)
  return scope.find<HTMLInputElement>(`#${found.attributes('for')}`)
}

function checkbox(scope: Scope, label: string): DOMWrapper<HTMLInputElement> {
  const found = scope.findAll('label').find((node) => node.text().replace(/\s+/g, ' ').includes(label))
  if (!found) throw new Error(`Kotak centang tidak ditemukan: ${label}`)
  return found.find<HTMLInputElement>('input[type="checkbox"]')
}

function button(scope: Scope, text: string): DOMWrapper<HTMLButtonElement> {
  const found = scope.findAll('button').find((node) => node.text() === text)
  if (!found) throw new Error(`Tombol tidak ditemukan: ${text}`)
  return found as DOMWrapper<HTMLButtonElement>
}

function detailCheckbox(wrapper: VueWrapper, label: string): DOMWrapper<HTMLInputElement> {
  const group = wrapper.findAll('fieldset').find((node) => node.find('legend').text().includes('Bagian 2 dan 3'))
  if (!group) throw new Error('Kelompok skenario rincian tidak ditemukan')
  return checkbox(group, label)
}

async function settle() {
  await vi.advanceTimersByTimeAsync(300)
  await nextTick()
}

/** Mengisi kasus A PRD 13.1 langsung ke store, lalu menunggu jeda hitung otomatis. */
async function fillCaseA(env: Env, wrapper: VueWrapper) {
  const form = env.analysis.activeForm
  form.capital = '100000000'
  form.stopLoss = '900'
  form.entries = ['1480', '1390', '1120', '1020']
  form.takeProfits = ['1800']
  form.tpSplits = ['']
  await nextTick()
  await settle()
  return wrapper
}

beforeEach(() => vi.useFakeTimers())

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

describe('Spot Analisis: keadaan awal dan kasus PRD 13.1', () => {
  it('awalnya menampilkan petunjuk, profil aktif, dan tombol salin', () => {
    const wrapper = mountView(setup())
    expect(wrapper.text()).toContain('Isi modal, stop loss, level entry')
    expect(wrapper.text()).toContain('Profil aktif: Broker A')
    expect(wrapper.text()).toContain('Salin dari Spot Cepat')
  })

  it('Bagian 1 memuat PoV 1 dan PoV 2 untuk skenario terpilih', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await fillCaseA(env, wrapper)
    const text = wrapper.text()
    for (const expected of [
      'Bagian 1: Perbandingan skenario',
      'Equal Risk (PoV 1)',
      '90 / 107 / 239 / 438',
      'Rp99.786.455,50',
      'Rp213.544,50',
      'Rp1.140,01',
      '-Rp21.323.105,50',
      '+Rp57.140.244,50',
      '2,68 : 1',
      'Equal Risk (PoV 2)',
      '91 / 131 / 208 / 442',
      'Rp99.821.007,25',
      'Fix (PoV 1)',
      '168 / 179 / 222 / 244',
      'Pyramid (PoV 1)',
      'Geometrik',
      'fraksi BEI',
    ]) {
      expect(text, expected).toContain(expected)
    }
    expect(text).not.toContain('Custom (PoV 1)')
  })

  it('mengosongkan kotak centang skenario menghapus barisnya', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await fillCaseA(env, wrapper)
    await checkbox(wrapper, 'Fix').setValue(false)
    await settle()
    expect(wrapper.text()).not.toContain('Fix (PoV 1)')
    expect(wrapper.text()).toContain('Equal Risk (PoV 1)')
  })

  it('metode grid aritmetika mengubah harga grid dan hasil PoV 2', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await fillCaseA(env, wrapper)
    await wrapper.get('select').setValue('arithmetic')
    await settle()
    expect(wrapper.text()).toContain('Aritmetika')
    expect(wrapper.text()).toContain('93 / 127 / 196 / 451')
  })
})

describe('Spot Analisis: Conviction dan Custom', () => {
  it('toggle Conviction menampilkan kolom skor per level dan mengubah PoV 1 Equal Risk', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await fillCaseA(env, wrapper)
    expect(wrapper.text()).not.toContain('Skor Conviction 1')
    await checkbox(wrapper, 'Gunakan skor Conviction').setValue(true)
    expect(wrapper.text()).toContain('Skor Conviction 1')
    expect(wrapper.text()).toContain('Skor Conviction 4')
    await settle()
    expect(wrapper.text()).toContain('Lengkapi 4 kolom')

    for (const [index, score] of ['3', '2', '5', '1'].entries()) {
      await input(wrapper, `Skor Conviction ${index + 1}`).setValue(score)
    }
    await settle()
    expect(wrapper.text()).toContain('109 / 86 / 479 / 175')
    expect(wrapper.text()).toContain('PoV 2 selalu netral')
  })

  it('skor di luar rentang ditandai galat', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await fillCaseA(env, wrapper)
    await checkbox(wrapper, 'Gunakan skor Conviction').setValue(true)
    await input(wrapper, 'Skor Conviction 1').setValue('11')
    expect(wrapper.text()).toContain('Skor Conviction 1 harus bilangan bulat 1 sampai 10.')
  })

  it('Custom valid menambah baris skenario Custom', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await fillCaseA(env, wrapper)
    for (const [index, percent] of ['40', '30', '20', '10'].entries()) {
      await input(wrapper, `Bobot Custom ${index + 1}`).setValue(percent)
    }
    await settle()
    expect(wrapper.text()).toContain('Custom (PoV 1)')
    expect(wrapper.text()).toContain('269 / 215 / 178 / 97')
    expect(wrapper.text()).toContain('269 / 229 / 172 / 97')
  })

  it('Custom tidak berjumlah 100: galat inline, hanya Custom yang disembunyikan', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await fillCaseA(env, wrapper)
    for (const [index, percent] of ['40', '30', '20', '5'].entries()) {
      await input(wrapper, `Bobot Custom ${index + 1}`).setValue(percent)
    }
    await settle()
    expect(wrapper.text()).toContain('Total bobot Custom harus 100% (saat ini 95%).')
    expect(wrapper.text()).toContain('Skenario Custom tidak ditampilkan.')
    expect(wrapper.text()).not.toContain('Custom (PoV 1)')
    expect(wrapper.text()).toContain('Equal Risk (PoV 1)')
  })
})

describe('Spot Analisis: grid runtuh, input, dan draf', () => {
  it('grid runtuh: peringatan merah, PoV 1 tetap tampil', async () => {
    const env = setup()
    const wrapper = mountView(env)
    const form = env.analysis.activeForm
    form.capital = '100000000'
    form.stopLoss = '50'
    form.entries = ['103', '102', '102', '101', '101', '100']
    form.takeProfits = ['200']
    form.tpSplits = ['']
    form.gridMethod = 'arithmetic'
    await nextTick()
    await settle()
    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toContain('Grid PoV 2 runtuh')
    expect(wrapper.text()).toContain('Equal Risk (PoV 1)')
    expect(wrapper.text()).not.toContain('Equal Risk (PoV 2)')
  })

  it('satu level entry: PoV 2 dijelaskan tidak aktif', async () => {
    const env = setup()
    const wrapper = mountView(env)
    const form = env.analysis.activeForm
    form.capital = '100000000'
    form.stopLoss = '900'
    form.entries = ['1480']
    form.takeProfits = ['1800']
    form.tpSplits = ['']
    await nextTick()
    await settle()
    expect(wrapper.text()).toContain('PoV 2 memerlukan minimal dua level entry.')
  })

  it('tombol Salin dari Spot Cepat menyalin input bersama', async () => {
    const env = setup()
    const wrapper = mountView(env)
    const spot = env.spot.activeForm
    spot.capital = '50000000'
    spot.stopLoss = '900'
    spot.entries = ['1480', '1390']
    spot.takeProfits = ['1800']
    spot.tpSplits = ['']
    await button(wrapper, 'Salin dari Spot Cepat').trigger('click')
    expect(input(wrapper, 'Modal Alokasi').element.value).toBe('50000000')
    expect(input(wrapper, 'Harga Entry 2').element.value).toBe('1390')
  })

  it('menambah dan menghapus level menjaga kolom Conviction dan Custom tetap sejajar', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await button(wrapper, 'Tambah level entry').trigger('click')
    const form = env.analysis.activeForm
    expect(form.entries).toHaveLength(2)
    expect(form.convictions).toHaveLength(2)
    expect(form.customPercents).toHaveLength(2)
    await wrapper.get('button[aria-label="Hapus Harga Entry 1"]').trigger('click')
    expect(form.entries).toHaveLength(1)
    expect(form.convictions).toHaveLength(1)
    expect(form.customPercents).toHaveLength(1)
  })

  it('stempel draf muncul setelah mengetik dan Reset mengosongkan form', async () => {
    const wrapper = mountView(setup())
    expect(wrapper.text()).not.toContain('Draf dari')
    await input(wrapper, 'Modal Alokasi').setValue('1000000')
    expect(wrapper.text()).toContain('Draf dari')
    await button(wrapper, 'Reset').trigger('click')
    expect(input(wrapper, 'Modal Alokasi').element.value).toBe('')
    expect(wrapper.text()).not.toContain('Draf dari')
  })
})

describe('Spot Analisis: Bagian 2 dan 3', () => {
  const sectionSelector = (part: 2 | 3) =>
    part === 2 ? 'section[aria-label="Bagian 2: Audit harga dan bobot"]' : 'section[aria-label="Bagian 3: Partial Fill Matrix"]'

  it('bawaan: Equal Risk saja pada akordeon yang terbuka, memuat audit dan matriks PRD', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await fillCaseA(env, wrapper)
    const text = wrapper.text()
    for (const expected of [
      'Bagian 2: Audit harga dan bobot',
      'Bagian 3: Partial Fill Matrix',
      '13,44%',
      'Rp13.320.000,00',
      'Rp17.095.500,00',
      '4 (penuh)',
      'Rp28.235.289,50',
      '-Rp5.260.230,00',
      'Selisih terisi penuh (PoV 1 dikurangi PoV 2): Harga Rata-Rata -Rp3,01 dan RR +0,04.',
    ]) {
      expect(text, expected).toContain(expected)
    }
    expect(wrapper.findAll(`${sectionSelector(2)} details`)).toHaveLength(1)
    expect(wrapper.findAll(`${sectionSelector(3)} details`)).toHaveLength(1)
    expect(wrapper.find(`${sectionSelector(2)} details`).attributes('open')).toBeDefined()
  })

  it('Harga Pemicu E_k disorot pada seluruh delapan baris matriks', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await fillCaseA(env, wrapper)
    expect(wrapper.findAll(`${sectionSelector(3)} td.font-semibold`)).toHaveLength(8)
  })

  it('menambah Fix pada skenario rincian menambah satu akordeon di tiap bagian', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await fillCaseA(env, wrapper)
    await detailCheckbox(wrapper, 'Fix').setValue(true)
    await settle()
    expect(wrapper.findAll(`${sectionSelector(2)} details`)).toHaveLength(2)
    expect(wrapper.findAll(`${sectionSelector(3)} details`)).toHaveLength(2)
    expect(wrapper.find(sectionSelector(3)).text()).toContain('813')
  })

  it('mengosongkan seluruh skenario rincian menyembunyikan Bagian 2 dan 3', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await fillCaseA(env, wrapper)
    await detailCheckbox(wrapper, 'Equal Risk').setValue(false)
    await settle()
    expect(wrapper.text()).not.toContain('Bagian 2: Audit harga dan bobot')
    expect(wrapper.text()).not.toContain('Bagian 3: Partial Fill Matrix')
    expect(wrapper.text()).toContain('Bagian 1: Perbandingan skenario')
  })

  it('Custom pada skenario rincian nonaktif sampai bobotnya valid', async () => {
    const env = setup()
    const wrapper = mountView(env)
    await fillCaseA(env, wrapper)
    expect(detailCheckbox(wrapper, 'Custom').attributes('disabled')).toBeDefined()
    for (const [index, percent] of ['40', '30', '20', '10'].entries()) {
      await input(wrapper, `Bobot Custom ${index + 1}`).setValue(percent)
    }
    await settle()
    expect(detailCheckbox(wrapper, 'Custom').attributes('disabled')).toBeUndefined()
  })

  it('PoV 2 tidak aktif: kolom dan baris PoV 2 tidak tampil', async () => {
    const env = setup()
    const wrapper = mountView(env)
    const form = env.analysis.activeForm
    form.capital = '100000000'
    form.stopLoss = '900'
    form.entries = ['1480']
    form.takeProfits = ['1800']
    form.tpSplits = ['']
    await nextTick()
    await settle()
    expect(wrapper.find(sectionSelector(2)).text()).not.toContain('Harga PoV 2')
    expect(wrapper.find(sectionSelector(3)).text()).not.toContain('PoV 2')
    expect(wrapper.find(sectionSelector(3)).text()).toContain('1 (penuh)')
  })
})