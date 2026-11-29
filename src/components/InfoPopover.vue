<script setup lang="ts">
import { onBeforeUnmount, ref, useId, watch } from 'vue'
import type { FieldHelp } from '@/config/fieldHelp'

defineProps<{ help: FieldHelp; label: string }>()

const uid = useId()
const open = ref(false)

/** Menutup panel saat pengguna mengetuk di luar tombol dan panel ini. */
function onPointerDown(event: PointerEvent) {
  const target = event.target
  if (target instanceof Element && target.closest(`[data-info="${uid}"]`)) return
  open.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
}

function removeListeners() {
  document.removeEventListener('pointerdown', onPointerDown)
  document.removeEventListener('keydown', onKeydown)
}

watch(open, (isOpen) => {
  if (isOpen) {
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeydown)
  } else {
    removeListeners()
  }
})

onBeforeUnmount(removeListeners)
</script>

<template>
  <!-- Panel diposisikan terhadap baris label induk (relative), selebar kolom. -->
  <button
    type="button"
    :data-info="uid"
    class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-teks/70 hover:text-teks"
    :aria-label="`Keterangan ${label}`"
    :aria-expanded="open"
    :aria-controls="`${uid}-panel`"
    @click="open = !open"
  >
    <span
      aria-hidden="true"
      class="flex h-5 w-5 items-center justify-center rounded-full border border-current text-xs font-semibold"
      >i</span
    >
  </button>
  <div
    v-if="open"
    :id="`${uid}-panel`"
    :data-info="uid"
    role="note"
    class="absolute inset-x-0 top-full z-20 mt-1 rounded-md border border-white/15 bg-permukaan p-3 text-sm shadow-lg"
  >
    <p>{{ help.meaning }}</p>
    <p v-if="help.unit" class="mt-2 text-teks/70">
      <span class="font-semibold text-teks">Satuan:</span> {{ help.unit }}
    </p>
    <p v-if="help.example" class="mt-1 text-teks/70">
      <span class="font-semibold text-teks">Contoh:</span> {{ help.example }}
    </p>
  </div>
</template>