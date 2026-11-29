<script setup lang="ts">
/**
 * Pesan kolom dengan ikon dan teks, sehingga tidak bergantung pada warna saja.
 * Nada "error" menahan hasil, nada "warning" hanya memperingatkan.
 */
withDefaults(defineProps<{ message: string; tone?: 'error' | 'warning' }>(), { tone: 'error' })
</script>

<template>
  <p class="mt-1 flex items-start gap-1.5 text-sm" :class="tone === 'warning' ? 'text-peringatan' : 'text-rugi'">
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      class="mt-0.5 h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
    >
      <circle cx="8" cy="8" r="6.5" />
      <path d="M8 4.5v4M8 11v.5" stroke-linecap="round" />
    </svg>
    <span>{{ message }}</span>
  </p>
</template>