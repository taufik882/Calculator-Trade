<script setup lang="ts">
import { computed } from 'vue'
import ResultTable from '@/components/ResultTable.vue'
import ScenarioAccordion from '@/components/ScenarioAccordion.vue'
import type { AnalysisFormResult } from '@/utils/analysisForm'
import { buildAuditTable, buildMatrixTable, scenarioLabel } from '@/utils/analysisTables'

/**
 * Bagian 2 (audit harga dan bobot) dan Bagian 3 (Partial Fill Matrix) Spot Analisis, masing-masing
 * sebagai akordeon per skenario rincian (PRD bagian 5.5). Akordeon terbuka sejak awal pada layar lebar
 * dan tertutup pada HP.
 */
const props = defineProps<{ result: AnalysisFormResult }>()

const startOpen =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(min-width: 1024px)').matches
    : true

const audits = computed(() =>
  props.result.detail.map((key) => ({ key, label: scenarioLabel(key), table: buildAuditTable(props.result, key) })),
)
const matrices = computed(() =>
  props.result.detail.map((key) => ({ key, label: scenarioLabel(key), table: buildMatrixTable(props.result, key) })),
)
</script>

<template>
  <div class="flex flex-col gap-4">
    <section aria-label="Bagian 2: Audit harga dan bobot" class="flex flex-col gap-2">
      <h3 class="text-sm font-semibold">Bagian 2: Audit harga dan bobot</h3>
      <ScenarioAccordion v-for="item in audits" :key="item.key" :title="item.label" :open="startOpen">
        <ResultTable
          :caption="`Audit harga dan bobot skenario ${item.label}`"
          :columns="item.table.columns"
          :rows="item.table.rows"
        />
      </ScenarioAccordion>
    </section>

    <section aria-label="Bagian 3: Partial Fill Matrix" class="flex flex-col gap-2">
      <h3 class="text-sm font-semibold">Bagian 3: Partial Fill Matrix</h3>
      <p class="text-xs text-teks/60">
        Simulasi bila hanya k level pertama yang terisi. Bobot tetap dari skenario terisi penuh dan tidak dihitung
        ulang, sehingga dana pada level yang belum terisi tidak dipakai.
      </p>
      <ScenarioAccordion v-for="item in matrices" :key="item.key" :title="item.label" :open="startOpen">
        <ResultTable
          :caption="`Partial Fill Matrix skenario ${item.label}`"
          :columns="item.table.columns"
          :rows="item.table.rows"
        />
        <p v-if="item.table.deltaText" class="mt-2 text-sm font-medium">{{ item.table.deltaText }}</p>
      </ScenarioAccordion>
    </section>
  </div>
</template>