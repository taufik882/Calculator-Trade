<script setup lang="ts" generic="T extends string">
/** Pilihan tunggal berbentuk tombol bersebelahan. Pilihan aktif ditandai isian dan teks tebal. */
defineProps<{
  modelValue: T
  options: { value: T; label: string }[]
  /** Nama kelompok untuk pembaca layar. */
  label: string
}>()

defineEmits<{ 'update:modelValue': [value: T] }>()
</script>

<template>
  <div role="radiogroup" :aria-label="label" class="inline-flex rounded-md border border-white/15 p-0.5">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      role="radio"
      :aria-checked="modelValue === option.value"
      class="min-h-11 rounded px-4 text-sm transition-colors duration-150"
      :class="
        modelValue === option.value ? 'bg-aksen font-semibold text-latar' : 'text-teks/70 hover:text-teks'
      "
      @click="$emit('update:modelValue', option.value)"
    >
      {{ option.label }}
    </button>
  </div>
</template>