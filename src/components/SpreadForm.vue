<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import NumberField from '@/components/NumberField.vue'
import SegmentedControl from '@/components/SegmentedControl.vue'
import type { Quote } from '@/types/profile'
import { formatDecimal } from '@/utils/format'
import type { SpreadAnalysis, SpreadForm } from '@/utils/spreadForm'

/** Panel input Spread: pemilih kuotasi (CP-5), Bid, Ask, dan fee dengan nilai bawaan dari profil. */
const props = defineProps<{ form: SpreadForm; analysis: SpreadAnalysis }>()

const quoteOptions: { value: Quote; label: string }[] = [
  { value: 'IDR', label: 'Rupiah (IDR)' },
  { value: 'USDT', label: 'USDT' },
]

const defaults = computed(() => props.analysis.defaults)
const prefix = computed(() => (props.analysis.currency === 'IDR' ? 'Rp' : undefined))
const suffix = computed(() => (props.analysis.currency === 'USDT' ? 'USDT' : undefined))

const issueOf = (field: string) =>
  props.analysis.issues.find((issue) => issue.field === field && issue.severity === 'error')?.message

const profileHint = (value: Parameters<typeof formatDecimal>[0] | null) =>
  value && defaults.value.profileName
    ? `Memakai profil ${defaults.value.profileName}: ${formatDecimal(value)}%`
    : undefined
const feeBuyHint = computed(() => profileHint(defaults.value.feeBuyPct))
const feeSellHint = computed(() => profileHint(defaults.value.feeSellPct))
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent>
    <SegmentedControl v-model="form.quote" :options="quoteOptions" label="Kuotasi" />

    <p v-if="defaults.missingQuote" role="status" class="rounded-md border border-peringatan/40 px-3 py-2 text-sm">
      <span aria-hidden="true" class="mr-1 font-semibold text-peringatan">!</span>Profil "{{ defaults.profileName }}"
      belum memiliki konfigurasi spot {{ form.quote }}. Isi fee secara manual atau
      <RouterLink to="/settings" class="text-aksen underline underline-offset-2">tambahkan di Pengaturan</RouterLink>.
    </p>
    <p v-else-if="defaults.profileName" class="text-sm text-teks/70">Profil aktif: {{ defaults.profileName }}</p>
    <p v-else class="text-sm text-teks/70">Tanpa profil: isi fee beli dan fee jual secara manual.</p>

    <div class="grid gap-4 sm:grid-cols-2">
      <NumberField
        v-model="form.bid"
        label="Bid"
        field-key="bid"
        :prefix="prefix"
        :suffix="suffix"
        placeholder="0,95"
        :error="issueOf('bid')"
      />
      <NumberField
        v-model="form.ask"
        label="Ask"
        field-key="ask"
        :prefix="prefix"
        :suffix="suffix"
        placeholder="1"
        :error="issueOf('ask')"
      />
    </div>

    <fieldset class="rounded-lg border border-white/10 p-4">
      <legend class="px-2 text-sm font-semibold">Fee</legend>
      <div class="grid gap-4 sm:grid-cols-2">
        <NumberField
          v-model="form.feeBuy"
          label="Fee Beli"
          field-key="feeBuyPct"
          suffix="%"
          placeholder="0,1"
          :hint="feeBuyHint"
          :error="issueOf('feeBuy')"
        />
        <NumberField
          v-model="form.feeSell"
          label="Fee Jual"
          field-key="feeSellPct"
          suffix="%"
          placeholder="0,1"
          :hint="feeSellHint"
          :error="issueOf('feeSell')"
        />
      </div>
    </fieldset>
  </form>
</template>