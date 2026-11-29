import { defineStore } from 'pinia'
import { computed } from 'vue'
import { useDraft } from '@/composables/useDraft'
import { createSpotForm } from '@/utils/spotCepat'
import { useMarketStore } from './market'

/**
 * Isian form Spot, satu set per mode pasar (CP-8) agar nilai Rupiah saham tidak terbawa
 * ke crypto saat mode diganti. Disimpan di sessionStorage (draf) dan hidup selama
 * aplikasi terbuka, sehingga berpindah tab tidak menghapus input. Spot Analisis memakai
 * set input yang sama (PRD bagian 5.2).
 */
export const useSpotStore = defineStore('spot', () => {
  const market = useMarketStore()
  const saham = useDraft('spot-saham', createSpotForm)
  const crypto = useDraft('spot-crypto', createSpotForm)

  const forms = { saham: saham.state, crypto: crypto.state }

  const activeDraft = computed(() => (market.spotMode === 'saham' ? saham : crypto))
  const activeForm = computed(() => activeDraft.value.state)
  const activeLabel = computed(() => activeDraft.value.label.value)
  const activeStale = computed(() => activeDraft.value.isStale.value)

  /** Mengosongkan input mode yang sedang aktif saja. */
  function resetActive(): void {
    activeDraft.value.reset()
  }

  return { forms, activeForm, activeLabel, activeStale, resetActive }
})