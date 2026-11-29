<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import FieldError from '@/components/FieldError.vue'
import InfoPopover from '@/components/InfoPopover.vue'
import { fieldHelp } from '@/config/fieldHelp'
import type { FieldHelp } from '@/config/fieldHelp'
import { formatDecimal } from '@/utils/format'
import { parseDecimalInput } from '@/utils/parse'

const props = withDefaults(
  defineProps<{
    modelValue: string
    label: string
    /** Kunci pada berkas fieldHelp. Tanpa kunci, ikon informasi tidak ditampilkan. */
    fieldKey?: string
    placeholder?: string
    /** Satuan di kiri kolom, mis. "Rp". */
    prefix?: string
    /** Satuan di kanan kolom, mis. "%", "lot", "USDT". */
    suffix?: string
    required?: boolean
    /** Galat logika dari induk (mis. entry di bawah SL), tampil di bawah kolom. */
    error?: string
        /** Peringatan non-blokir dari induk, tampil bila tidak ada galat. */
    warning?: string
    /** Petunjuk yang tampil selama kolom kosong (mis. nilai bawaan dari profil). */
    hint?: string
  }>(),
  { required: true },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const uid = useId()
const inputId = `${uid}-input`
const previewId = `${uid}-preview`
const messageId = `${uid}-message`

/** Kolom wajib kosong baru ditandai setelah kolom disentuh lalu ditinggalkan. */
const touched = ref(false)

const parsed = computed(() => parseDecimalInput(props.modelValue))
const help = computed<FieldHelp | undefined>(() =>
  props.fieldKey ? fieldHelp[props.fieldKey] : undefined,
)

const message = computed(() => {
  if (props.error) return props.error
  if (parsed.value.status === 'invalid') return parsed.value.message
  if (parsed.value.status === 'empty' && props.required && touched.value) {
    return 'Kolom ini wajib diisi.'
  }
  return ''
})

/** Pratinjau terformat agar salah baca (mis. "1.480" terbaca 1,48) langsung terlihat. */
const preview = computed(() => {
  if (parsed.value.status !== 'ok') return ''
  const number = formatDecimal(parsed.value.value)
  const suffix = props.suffix === undefined ? '' : props.suffix === '%' ? '%' : ` ${props.suffix}`
  return `${props.prefix ?? ''}${number}${suffix}`
})

const describedBy = computed(
  () =>
    [preview.value ? previewId : null, message.value || props.warning ? messageId : null]
      .filter(Boolean)
      .join(' ') || undefined,
)

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}
</script>

<template>
  <div class="flex flex-col">
    <div class="relative flex items-center gap-1">
      <label :for="inputId" class="text-sm font-medium">{{ label }}</label>
      <span v-if="!required" class="text-xs text-teks/60">(opsional)</span>
      <InfoPopover v-if="help" :help="help" :label="label" />
    </div>

    <div
      class="flex items-stretch rounded-md border bg-latar focus-within:ring-2 focus-within:ring-aksen/40"
      :class="message ? 'border-rugi' : 'border-white/15 focus-within:border-aksen'"
    >
      <span v-if="prefix" class="flex items-center pl-3 text-sm text-teks/60">{{ prefix }}</span>
      <input
        :id="inputId"
        :value="modelValue"
        type="text"
        inputmode="decimal"
        autocomplete="off"
        spellcheck="false"
        :placeholder="placeholder"
        :aria-invalid="message !== ''"
        :aria-describedby="describedBy"
        class="min-h-11 w-full min-w-0 bg-transparent px-3 text-base outline-none placeholder:text-teks/40"
        @input="onInput"
        @blur="touched = true"
      />
      <span v-if="suffix" class="flex items-center pr-3 text-sm text-teks/60">{{ suffix }}</span>
    </div>

    <p v-if="preview" :id="previewId" class="mt-1 text-xs text-teks/60">Terbaca: {{ preview }}</p>
    <p v-if="hint && parsed.status === 'empty'" class="mt-1 text-xs text-teks/60">{{ hint }}</p>
    <FieldError v-if="message" :id="messageId" :message="message" />
    <FieldError v-else-if="warning" :id="messageId" tone="warning" :message="warning" />
  </div>
</template>