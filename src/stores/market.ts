import { defineStore } from 'pinia'
import { computed } from 'vue'
import { useDraft } from '@/composables/useDraft'
import type { ProfileType } from '@/types/profile'

/**
 * Mode pasar yang sedang dipakai pada halaman Spot (saham atau crypto). Header
 * membacanya untuk menampilkan pemilih profil yang relevan, dan form Spot memakainya
 * untuk memilih set input. Disimpan di sessionStorage agar bertahan saat muat ulang.
 */
export const useMarketStore = defineStore('market', () => {
  const draft = useDraft('spot-mode', () => ({ mode: 'saham' as ProfileType }))

  const spotMode = computed<ProfileType>({
    get: () => (draft.state.mode === 'crypto' ? 'crypto' : 'saham'),
    set: (value) => {
      draft.state.mode = value
    },
  })

  return { spotMode }
})