<script setup lang="ts">
import { computed } from 'vue'
import DraftBar from '@/components/DraftBar.vue'
import FuturesForm from '@/components/FuturesForm.vue'
import FuturesResult from '@/components/FuturesResult.vue'
import ResultArea from '@/components/ResultArea.vue'
import { useAutoCalc } from '@/composables/useAutoCalc'
import { useFuturesStore } from '@/stores/futures'
import { useProfilesStore } from '@/stores/profiles'
import { analyzeFuturesForm, evaluateFuturesForm } from '@/utils/futuresForm'

const futures = useFuturesStore()
const profiles = useProfilesStore()

/** Galat dan peringatan per kolom langsung diperbarui; hasil menunggu jeda hitung otomatis. */
const analysis = computed(() => analyzeFuturesForm(futures.form, profiles.activeCrypto))
const { evaluation, pending } = useAutoCalc(() => evaluateFuturesForm(analysis.value))
</script>

<template>
  <section>
    <DraftBar :label="futures.label" :stale="futures.stale" @reset="futures.reset()" />

    <div class="grid gap-6 lg:grid-cols-2">
      <FuturesForm :form="futures.form" :analysis="analysis" />
      <ResultArea
        :evaluation="evaluation"
        :stale="pending"
        empty-hint="Isi Saldo Tersedia, Leverage, ukuran posisi, serta harga entry, Stop Loss, dan Take Profit untuk melihat hasil."
      >
        <template #default="{ result, warnings }">
          <FuturesResult :result="result" :warnings="warnings" />
        </template>
      </ResultArea>
    </div>
  </section>
</template>