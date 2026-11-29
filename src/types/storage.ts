/** Antarmuka minimal penyimpanan peramban, memudahkan pengujian dengan penyimpanan palsu. */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}