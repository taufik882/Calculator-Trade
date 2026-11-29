<script setup lang="ts">
import { useRoute } from 'vue-router'

/** Penanda sementara untuk halaman yang dibangun pada fase berikutnya. */
const route = useRoute()
</script>

<template>
  <div class="rounded-lg border border-dashed border-white/15 bg-permukaan p-6">
    <h2 class="text-lg font-semibold">{{ route.meta.title }}</h2>
    <p class="mt-1 text-sm text-teks/70">Halaman ini dibangun pada {{ route.meta.phase }}.</p>
  </div>
</template>