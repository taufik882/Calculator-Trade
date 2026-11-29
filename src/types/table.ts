/** Definisi satu kolom pada ResultTable. */
export interface TableColumn {
  key: string
  label: string
  /** Rata teks; angka sebaiknya rata kanan. Bawaan: kiri. */
  align?: 'left' | 'right'
}