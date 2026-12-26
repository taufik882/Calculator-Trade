<script setup lang="ts">
import { computed } from 'vue'
import AnalysisForm from '@/components/AnalysisForm.vue'
import AnalysisResult from '@/components/AnalysisResult.vue'
import DraftBar from '@/components/DraftBar.vue'
import ResultArea from '@/components/ResultArea.vue'
import { useAutoCalc } from '@/composables/useAutoCalc'
import { useAnalysisStore } from '@/stores/analysis'
import { useMarketStore } from '@/stores/market'
import { useProfilesStore } from '@/stores/profiles'
import { analyzeAnalysisForm, evaluateAnalysisForm } from '@/utils/analysisForm'
import type { SpotContext } from '@/utils/spotCepat'

const market = useMarketStore()
const profiles = useProfilesStore()
const store = useAnalysisStore()

const context = computed<SpotContext>(() => ({
  mode: market.spotMode,
  profile: market.spotMode === 'saham' ? profiles.activeSaham : profiles.activeCrypto,
}))

/** Galat dan peringatan per kolom langsung diperbarui; hasil menunggu jeda hitung otomatis. */
const analysis = computed(() => analyzeAnalysisForm(store.activeForm, context.value))
const { evaluation, pending } = useAutoCalc(() => evaluateAnalysisForm(analysis.value))
</script>

<template>
  <section>
    <DraftBar :label="store.activeLabel" :stale="store.activeStale" @reset="store.resetActive()" />

    <div class="grid gap-6 lg:grid-cols-2">
      <AnalysisForm
        :key="market.spotMode"
        :form="store.activeForm"
        :analysis="analysis"
        :mode="market.spotMode"
        @copy-from-spot="store.copyFromSpot()"
      />
      <ResultArea
        :evaluation="evaluation"
        :stale="pending"
        empty-hint="Isi modal, stop loss, level entry, dan level TP untuk membandingkan skenario pada PoV 1 dan PoV 2."
      >
        <template #default="{ result, warnings }">
          <AnalysisResult :result="result" :warnings="warnings" />
        </template>
      </ResultArea>
    </div>
  </section>
</template>