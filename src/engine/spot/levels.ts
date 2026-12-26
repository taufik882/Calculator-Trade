import type { Dec } from '@/engine/shared/decimal'

/**
 * Auto-sorting level entry (PRD bagian 5.2 butir 4): urut menurun dari harga tertinggi (E_1) ke
 * terendah (E_n). Pasangan data lain (skor Conviction, persentase Custom) ikut berpindah karena
 * yang diurutkan adalah objek level utuh. Urutan stabil untuk harga yang sama.
 */
export function sortLevelsDescending<T extends { price: Dec }>(levels: readonly T[]): T[] {
  return levels
    .map((level, index) => ({ level, index }))
    .sort((a, b) => b.level.price.cmp(a.level.price) || a.index - b.index)
    .map((item) => item.level)
}