import { defineStore } from 'pinia'
import { useDraft } from '@/composables/useDraft'
import { createFuturesForm } from '@/utils/futuresForm'

/**
 * Isian form Futures sebagai draf sessionStorage. Hidup selama aplikasi terbuka sehingga
 * berpindah tab tidak menghapus input, dan bertahan saat muat ulang halaman.
 */
export const useFuturesStore = defineStore('futures', () => {
  const draft = useDraft('futures', createFuturesForm)
  return { form: draft.state, label: draft.label, stale: draft.isStale, reset: draft.reset }
})