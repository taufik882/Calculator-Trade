import { defineStore } from 'pinia'
import { computed } from 'vue'
import { useDraft } from '@/composables/useDraft'
import { copyFromSpotForm, createAnalysisForm } from '@/utils/analysisForm'
import { useMarketStore } from './market'
import { useSpotStore } from './spot'

/**
 * Isian form Spot Analisis, satu set per mode pasar (CP-8) sebagai draf sessionStorage. Terpisah dari
 * input Spot Cepat agar skor Conviction dan bobot Custom tidak bergeser saat baris level diubah di
 * tab lain; data bersama dapat disalin secara eksplisit lewat `copyFromSpot`.
 */
export const useAnalysisStore = defineStore('analysis', () => {
  const market = useMarketStore()
  const spot = useSpotStore()
  const saham = useDraft('analysis-saham', createAnalysisForm)
  const crypto = useDraft('analysis-crypto', createAnalysisForm)

  const forms = { saham: saham.state, crypto: crypto.state }
  const activeDraft = computed(() => (market.spotMode === 'saham' ? saham : crypto))
  const activeForm = computed(() => activeDraft.value.state)
  const activeLabel = computed(() => activeDraft.value.label.value)
  const activeStale = computed(() => activeDraft.value.isStale.value)

  /** Mengosongkan input mode yang sedang aktif saja. */
  function resetActive(): void {
    activeDraft.value.reset()
  }

  /** Menyalin input bersama dari form Spot Cepat pada mode yang sedang aktif. */
  function copyFromSpot(): void {
    copyFromSpotForm(activeForm.value, spot.activeForm)
  }

  return { forms, activeForm, activeLabel, activeStale, resetActive, copyFromSpot }
})