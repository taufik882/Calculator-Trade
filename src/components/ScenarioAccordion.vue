<script setup lang="ts">
/**
 * Akordeon per skenario memakai elemen bawaan `<details>`: dapat dibuka dengan papan ketik dan
 * terbaca pembaca layar tanpa JavaScript tambahan. `open` hanya menentukan keadaan awal.
 */
defineProps<{ title: string; open?: boolean }>()
</script>

<template>
  <details class="rounded-lg border border-white/10" :open="open">
    <summary class="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold">{{ title }}</summary>
    <div class="border-t border-white/10 p-3">
      <slot />
    </div>
  </details>
</template>