import { defineStore } from 'pinia'
import { useDraft } from '@/composables/useDraft'
import { createSpreadForm } from '@/utils/spreadForm'

/** Isian form Spread sebagai draf sessionStorage, bertahan saat muat ulang dan pindah tab. */
export const useSpreadStore = defineStore('spread', () => {
  const draft = useDraft('spread', createSpreadForm)
  return { form: draft.state, label: draft.label, stale: draft.isStale, reset: draft.reset }
})