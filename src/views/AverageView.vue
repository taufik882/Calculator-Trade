<script setup lang="ts">
import { computed } from 'vue'
import AverageForm from '@/components/AverageForm.vue'
import AverageResult from '@/components/AverageResult.vue'
import DraftBar from '@/components/DraftBar.vue'
import ResultArea from '@/components/ResultArea.vue'
import { useAutoCalc } from '@/composables/useAutoCalc'
import { useAverageStore } from '@/stores/average'
import { useMarketStore } from '@/stores/market'
import { useProfilesStore } from '@/stores/profiles'
import { analyzeAverageForm, evaluateAverageForm } from '@/utils/averageForm'
import type { SpotContext } from '@/utils/spotCepat'

const market = useMarketStore()
const profiles = useProfilesStore()
const average = useAverageStore()

const context = computed<SpotContext>(() => ({
  mode: market.spotMode,
  profile: market.spotMode === 'saham' ? profiles.activeSaham : profiles.activeCrypto,
}))

/** Galat dan peringatan per kolom langsung diperbarui; hasil menunggu jeda hitung otomatis. */
const analysis = computed(() => analyzeAverageForm(average.activeForm, context.value))
const { evaluation, pending } = useAutoCalc(() => evaluateAverageForm(analysis.value))
</script>

<template>
  <section>
    <DraftBar :label="average.activeLabel" :stale="average.activeStale" @reset="average.resetActive()" />

    <div class="grid gap-6 lg:grid-cols-2">
      <AverageForm :key="market.spotMode" :form="average.activeForm" :analysis="analysis" :mode="market.spotMode" />
      <ResultArea
        :evaluation="evaluation"
        :stale="pending"
        empty-hint="Isi posisi lama, harga rata-rata lama, serta harga dan dana entry tambahan untuk melihat harga rata-rata baru."
      >
        <template #default="{ result, warnings }">
          <AverageResult :result="result" :warnings="warnings" />
        </template>
      </ResultArea>
    </div>
  </section>
</template>