import { describe, expect, it } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { Component } from 'vue'
import NumberField from '../NumberField.vue'
import ResultArea from '../ResultArea.vue'
import ResultCard from '../ResultCard.vue'
import ResultTable from '../ResultTable.vue'
import DraftBar from '../DraftBar.vue'

/**
 * Merender komponen ke HTML di Node (tanpa DOM) untuk memeriksa keadaan statis.
 * Parameter bertipe unknown karena komponen generik (ResultArea) tidak memenuhi
 * tipe Component bawaan Vue.
 */
function render(component: unknown, props: Record<string, unknown>, slots?: Record<string, () => unknown>) {
  return renderToString(createSSRApp({ render: () => h(component as Component, props, slots as never) }))
}

describe('NumberField', () => {
  const base = { modelValue: '', label: 'Harga Entry' }

  it('merender label permanen, placeholder, dan inputmode desimal', async () => {
    const html = await render(NumberField, { ...base, placeholder: '1480' })
    expect(html).toContain('Harga Entry')
    expect(html).toContain('placeholder="1480"')
    expect(html).toContain('inputmode="decimal"')
  })

  it('tidak menandai kolom wajib kosong sebelum disentuh', async () => {
    const html = await render(NumberField, base)
    expect(html).not.toContain('wajib diisi')
  })

  it('menampilkan pratinjau terformat untuk masukan valid', async () => {
    const html = await render(NumberField, { ...base, modelValue: '1.480', prefix: 'Rp' })
    expect(html).toContain('Terbaca: Rp1,48')
  })

  it('menampilkan satuan persen tanpa spasi dan satuan lain dengan spasi', async () => {
    expect(await render(NumberField, { ...base, modelValue: '0,15', suffix: '%' })).toContain('Terbaca: 0,15%')
    expect(await render(NumberField, { ...base, modelValue: '2000', suffix: 'USDT' })).toContain('Terbaca: 2.000 USDT')
  })

  it('menampilkan galat parsing dan menandai aria-invalid', async () => {
    const html = await render(NumberField, { ...base, modelValue: '1.480.000' })
    expect(html).toContain('Tulis tanpa pemisah ribuan')
    expect(html).toContain('aria-invalid="true"')
  })

  it('menampilkan galat logika dari induk', async () => {
    const html = await render(NumberField, { ...base, modelValue: '900', error: 'Stop Loss harus lebih rendah.' })
    expect(html).toContain('Stop Loss harus lebih rendah.')
  })

  it('menampilkan tombol keterangan hanya bila kunci keterangan tersedia', async () => {
    expect(await render(NumberField, { ...base, fieldKey: 'entry' })).toContain('aria-label="Keterangan Harga Entry"')
    expect(await render(NumberField, base)).not.toContain('Keterangan Harga Entry')
    expect(await render(NumberField, { ...base, fieldKey: 'tidak-ada' })).not.toContain('Keterangan Harga Entry')
  })

  it('menandai kolom opsional', async () => {
    expect(await render(NumberField, { ...base, required: false })).toContain('(opsional)')
  })
})

describe('ResultArea', () => {
  const slots = { default: () => 'ISI HASIL' }

  it('menampilkan petunjuk pada keadaan empty', async () => {
    const html = await render(ResultArea, { evaluation: { status: 'empty' }, emptyHint: 'Isi kolom.' }, slots)
    expect(html).toContain('Isi kolom.')
    expect(html).not.toContain('ISI HASIL')
  })

  it('menampilkan jumlah dan daftar kolom pada keadaan incomplete', async () => {
    const html = await render(
      ResultArea,
      { evaluation: { status: 'incomplete', missing: ['Stop Loss', 'Modal'] }, emptyHint: 'x' },
      slots,
    )
    expect(html).toContain('Lengkapi 2 kolom')
    expect(html).toContain('Stop Loss')
    expect(html).toContain('Modal')
    expect(html).not.toContain('ISI HASIL')
  })

  it('menampilkan galat dan menahan hasil pada keadaan invalid', async () => {
    const html = await render(
      ResultArea,
      {
        evaluation: { status: 'invalid', issues: [{ field: 'sl', severity: 'error', message: 'SL terlalu tinggi.' }] },
        emptyHint: 'x',
      },
      slots,
    )
    expect(html).toContain('Perbaiki 1 galat')
    expect(html).toContain('SL terlalu tinggi.')
    expect(html).not.toContain('ISI HASIL')
  })

  it('menampilkan slot pada keadaan complete dan meredupkannya saat stale', async () => {
    const evaluation = { status: 'complete', result: 1, warnings: [] }
    const fresh = await render(ResultArea, { evaluation, emptyHint: 'x' }, slots)
    expect(fresh).toContain('ISI HASIL')
    expect(fresh).not.toContain('opacity-60')
    const stale = await render(ResultArea, { evaluation, emptyHint: 'x', stale: true }, slots)
    expect(stale).toContain('opacity-60')
    expect(stale).toContain('aria-busy="true"')
  })
})

describe('ResultCard', () => {
  it('menyertakan simbol dan teks bantu untuk nada selain netral', async () => {
    const loss = await render(ResultCard, { label: 'Rugi', value: '-Rp100,00', tone: 'loss' })
    expect(loss).toContain('▼')
    expect(loss).toContain('Rugi: ')
    const neutral = await render(ResultCard, { label: 'Modal', value: 'Rp100,00' })
    expect(neutral).not.toContain('▲')
    expect(neutral).not.toContain('▼')
  })

  it('menampilkan catatan bila ada', async () => {
    expect(await render(ResultCard, { label: 'A', value: '1', note: 'Catatan uji' })).toContain('Catatan uji')
  })
})

describe('ResultTable', () => {
  it('menjadikan sel kolom pertama sebagai header baris yang menempel', async () => {
    const html = await render(ResultTable, {
      caption: 'Tabel uji',
      columns: [
        { key: 'a', label: 'Skenario' },
        { key: 'b', label: 'Lot', align: 'right' },
      ],
      rows: [{ a: 'PoV 1', b: '874' }],
    })
    expect(html).toContain('Tabel uji')
    expect(html).toContain('scope="row"')
    expect(html).toContain('sticky left-0')
    expect(html).toContain('overflow-x-auto')
    expect(html).toContain('874')
  })
})

describe('DraftBar', () => {
  it('tidak tampil tanpa stempel', async () => {
    expect(await render(DraftBar, { label: null, stale: false })).not.toContain('Reset')
  })

  it('menampilkan stempel dan tombol Reset', async () => {
    const html = await render(DraftBar, { label: 'Draf dari 14:32', stale: false })
    expect(html).toContain('Draf dari 14:32')
    expect(html).toContain('Reset')
    expect(html).not.toContain('draf lama')
  })

  it('menambahkan teks penanda saat draf lama', async () => {
    expect(await render(DraftBar, { label: 'Draf dari 10:00', stale: true })).toContain('draf lama, periksa kembali harga')
  })
})