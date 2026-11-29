<script setup lang="ts">
/**
 * Bilah status draf: stempel waktu, penanda draf lama, dan tombol Reset.
 * Penanda lama memakai teks dan simbol, bukan warna saja.
 */
defineProps<{ label: string | null; stale: boolean }>()
defineEmits<{ reset: [] }>()
</script>

<template>
  <div
    v-if="label"
    class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-permukaan px-3"
  >
    <p class="py-2 text-sm" :class="stale ? 'text-peringatan' : 'text-teks/70'">
      <span v-if="stale" aria-hidden="true" class="mr-1 font-semibold">!</span>{{ label }}
      <span v-if="stale" class="font-semibold"> (draf lama, periksa kembali harga)</span>
    </p>
    <button
      type="button"
      class="min-h-11 rounded-md border border-white/15 px-4 text-sm hover:border-aksen hover:text-aksen"
      @click="$emit('reset')"
    >
      Reset
    </button>
  </div>
</template>