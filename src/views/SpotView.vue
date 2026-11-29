<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
import SegmentedControl from '@/components/SegmentedControl.vue'
import { useMarketStore } from '@/stores/market'

const market = useMarketStore()

const modes = [
  { value: 'saham' as const, label: 'Saham' },
  { value: 'crypto' as const, label: 'Crypto' },
]

const tabs = [
  { to: '/spot/cepat', label: 'Cepat' },
  { to: '/spot/analisis', label: 'Analisis' },
  { to: '/spot/average', label: 'Average Posisi' },
]
</script>

<template>
  <section>
    <SegmentedControl v-model="market.spotMode" :options="modes" label="Mode pasar" class="mb-4" />
    <nav aria-label="Sub-tab Spot" class="mb-4 flex overflow-x-auto border-b border-white/10">
      <RouterLink
        v-for="tab in tabs"
        :key="tab.to"
        :to="tab.to"
        class="tab-link min-h-11 shrink-0 border-b-2 px-4"
      >
        {{ tab.label }}
      </RouterLink>
    </nav>
    <RouterView />
  </section>
</template>