<script setup lang="ts">
import { useId } from 'vue'
import FieldError from '@/components/FieldError.vue'

defineProps<{
  modelValue: string
  label: string
  placeholder?: string
  maxlength?: number
  /** Galat dari induk, tampil di bawah kolom. */
  error?: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const uid = useId()
const inputId = `${uid}-input`
const messageId = `${uid}-message`

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}
</script>

<template>
  <div class="flex flex-col">
    <label :for="inputId" class="text-sm font-medium">{{ label }}</label>
    <input
      :id="inputId"
      :value="modelValue"
      type="text"
      autocomplete="off"
      :maxlength="maxlength"
      :placeholder="placeholder"
      :aria-invalid="!!error"
      :aria-describedby="error ? messageId : undefined"
      class="mt-1 min-h-11 w-full rounded-md border bg-latar px-3 text-base outline-none placeholder:text-teks/40 focus:ring-2 focus:ring-aksen/40"
      :class="error ? 'border-rugi' : 'border-white/15 focus:border-aksen'"
      @input="onInput"
    />
    <FieldError v-if="error" :id="messageId" :message="error" />
  </div>
</template>