<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppNav from '@/components/AppNav.vue'
import ProfileSelector from '@/components/ProfileSelector.vue'
import { useMarketStore } from '@/stores/market'
import type { ProfileType } from '@/types/profile'

const route = useRoute()
const market = useMarketStore()

/**
 * Tipe profil yang relevan untuk halaman aktif: Futures dan Spread memakai profil crypto,
 * Spot mengikuti mode pasarnya, dan halaman lain tidak menampilkan pemilih.
 */
const profileType = computed<ProfileType | null>(() => {
  const scope = route.meta.profileScope
  if (scope === 'crypto') return 'crypto'
  if (scope === 'spot') return market.spotMode
  return null
})
</script>

<template>
  <header
    class="sticky top-0 z-10 border-b border-white/10 bg-permukaan pt-[env(safe-area-inset-top)]"
  >
    <div class="mx-auto flex w-full max-w-6xl items-center gap-4 px-4">
      <h1 class="py-3 text-base font-semibold">Kalkulator Trading</h1>
      <AppNav variant="top" />
      <ProfileSelector v-if="profileType" :type="profileType" class="ml-auto" />
    </div>
  </header>
</template>