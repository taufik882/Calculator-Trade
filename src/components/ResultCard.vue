<script setup lang="ts">
import { computed } from 'vue'

type Tone = 'neutral' | 'profit' | 'loss' | 'warning'

const props = withDefaults(defineProps<{ label: string; value: string; tone?: Tone; note?: string }>(), {
  tone: 'neutral',
})

/** Warna disertai simbol dan teks bantu pembaca layar, sehingga tidak menjadi satu-satunya penanda. */
const toneInfo = computed(
  () =>
    ({
      neutral: { glyph: '', srText: '', textClass: 'text-teks' },
      profit: { glyph: '▲', srText: 'Profit', textClass: 'text-profit' },
      loss: { glyph: '▼', srText: 'Rugi', textClass: 'text-rugi' },
      warning: { glyph: '!', srText: 'Peringatan', textClass: 'text-peringatan' },
    })[props.tone],
)
</script>

<template>
  <div class="rounded-lg border border-white/10 bg-permukaan p-4">
    <p class="text-sm text-teks/70">{{ label }}</p>
    <p class="mt-1 text-xl font-semibold" :class="toneInfo.textClass">
      <span v-if="toneInfo.glyph" aria-hidden="true" class="mr-1.5 text-sm">{{ toneInfo.glyph }}</span>
      <span v-if="toneInfo.srText" class="sr-only">{{ toneInfo.srText }}: </span>{{ value }}
    </p>
    <p v-if="note" class="mt-1 text-xs text-teks/60">{{ note }}</p>
  </div>
</template>