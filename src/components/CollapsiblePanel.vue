<script setup lang="ts">
import { ref, useId } from 'vue'

/**
 * Panel yang dapat dilipat. Isi tetap ada di halaman saat dilipat sehingga nilai yang sudah
 * terisi tetap berlaku (CP-6), dan header selalu menampilkan ringkasan nilainya agar tidak
 * ada input tersembunyi yang memengaruhi hasil tanpa terlihat.
 */
defineProps<{ title: string; summary: string }>()

const open = ref(false)
const panelId = `${useId()}-panel`
</script>

<template>
  <section class="rounded-lg border border-white/10">
    <h3>
      <button
        type="button"
        class="flex min-h-11 w-full items-center justify-between gap-3 px-4 text-left text-sm"
        :aria-expanded="open"
        :aria-controls="panelId"
        @click="open = !open"
      >
        <span class="shrink-0 font-semibold">{{ title }}</span>
        <span class="min-w-0 truncate text-teks/70">{{ summary }}</span>
        <span aria-hidden="true" class="shrink-0 text-xs">{{ open ? '▲' : '▼' }}</span>
      </button>
    </h3>
    <div v-show="open" :id="panelId" class="border-t border-white/10 p-4">
      <slot />
    </div>
  </section>
</template>