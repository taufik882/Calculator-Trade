<script setup lang="ts">
import { computed } from 'vue'
import DraftBar from '@/components/DraftBar.vue'
import ResultArea from '@/components/ResultArea.vue'
import SpotCepatForm from '@/components/SpotCepatForm.vue'
import SpotCepatResult from '@/components/SpotCepatResult.vue'
import { useAutoCalc } from '@/composables/useAutoCalc'
import { useMarketStore } from '@/stores/market'
import { useProfilesStore } from '@/stores/profiles'
import { useSpotStore } from '@/stores/spot'
import { analyzeSpotForm, evaluateSpotCepat } from '@/utils/spotCepat'
import type { SpotContext } from '@/utils/spotCepat'

const market = useMarketStore()
const profiles = useProfilesStore()
const spot = useSpotStore()

const context = computed<SpotContext>(() => ({
  mode: market.spotMode,
  profile: market.spotMode === 'saham' ? profiles.activeSaham : profiles.activeCrypto,
}))

/** Galat dan peringatan per kolom langsung diperbarui; hasil menunggu jeda hitung otomatis. */
const analysis = computed(() => analyzeSpotForm(spot.activeForm, context.value))
const { evaluation, pending } = useAutoCalc(() => evaluateSpotCepat(analysis.value))
</script>

<template>
  <section>
    <DraftBar :label="spot.activeLabel" :stale="spot.activeStale" @reset="spot.resetActive()" />

    <div class="grid gap-6 lg:grid-cols-2">
      <SpotCepatForm :key="market.spotMode" :form="spot.activeForm" :analysis="analysis" :mode="market.spotMode" />
      <ResultArea
        :evaluation="evaluation"
        :stale="pending"
        empty-hint="Isi Modal Alokasi, Stop Loss, harga entry, dan harga TP untuk melihat hasil."
      >
        <template #default="{ result, warnings }">
          <SpotCepatResult :result="result" :warnings="warnings" />
        </template>
      </ResultArea>
    </div>
  </section>
</template>