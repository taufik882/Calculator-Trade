import { defineStore } from 'pinia'
import { computed } from 'vue'
import { useDraft } from '@/composables/useDraft'
import { createAverageForm } from '@/utils/averageForm'
import { useMarketStore } from './market'

/**
 * Isian form Average Posisi, satu set per mode pasar (seperti Spot, CP-8) sebagai draf
 * sessionStorage. Berpindah tab tidak menghapus input, dan Reset hanya mengosongkan mode aktif.
 */
export const useAverageStore = defineStore('average', () => {
  const market = useMarketStore()
  const saham = useDraft('average-saham', createAverageForm)
  const crypto = useDraft('average-crypto', createAverageForm)

  const forms = { saham: saham.state, crypto: crypto.state }
  const activeDraft = computed(() => (market.spotMode === 'saham' ? saham : crypto))
  const activeForm = computed(() => activeDraft.value.state)
  const activeLabel = computed(() => activeDraft.value.label.value)
  const activeStale = computed(() => activeDraft.value.isStale.value)

  function resetActive(): void {
    activeDraft.value.reset()
  }

  return { forms, activeForm, activeLabel, activeStale, resetActive }
})