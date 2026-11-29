<script setup lang="ts">
import { RouterView } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import AppNav from '@/components/AppNav.vue'
import StatusBanner from '@/components/StatusBanner.vue'
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <AppHeader />
    <main class="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-24 lg:pb-8">
      <StatusBanner class="mb-4 empty:hidden" />
      <RouterView />
    </main>
    <AppNav variant="bottom" />
  </div>
</template>