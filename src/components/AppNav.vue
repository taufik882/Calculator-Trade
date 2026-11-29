<script setup lang="ts">
import { RouterLink } from 'vue-router'

/**
 * Navigasi utama. Varian "top" tampil di desktop (1024 px ke atas),
 * varian "bottom" tampil di HP sebagai bilah bawah.
 */
defineProps<{ variant: 'top' | 'bottom' }>()

const items = [
  { to: '/spot', label: 'Spot' },
  { to: '/futures', label: 'Futures' },
  { to: '/spread', label: 'Spread' },
  { to: '/settings', label: 'Pengaturan' },
]
</script>

<template>
  <nav
    v-if="variant === 'top'"
    aria-label="Navigasi utama"
    class="hidden lg:flex"
  >
    <RouterLink
      v-for="item in items"
      :key="item.to"
      :to="item.to"
      class="tab-link min-h-11 border-b-2 px-4"
    >
      {{ item.label }}
    </RouterLink>
  </nav>
  <nav
    v-else
    aria-label="Navigasi utama (HP)"
    class="fixed inset-x-0 bottom-0 z-10 flex border-t border-white/10 bg-permukaan pb-[env(safe-area-inset-bottom)] lg:hidden"
  >
    <RouterLink
      v-for="item in items"
      :key="item.to"
      :to="item.to"
      class="tab-link min-h-14 flex-1 border-t-2"
    >
      {{ item.label }}
    </RouterLink>
  </nav>
</template>