<script setup lang="ts">
import { computed } from 'vue'
import DraftBar from '@/components/DraftBar.vue'
import ResultArea from '@/components/ResultArea.vue'
import SpreadForm from '@/components/SpreadForm.vue'
import SpreadResult from '@/components/SpreadResult.vue'
import { useAutoCalc } from '@/composables/useAutoCalc'
import { useProfilesStore } from '@/stores/profiles'
import { useSpreadStore } from '@/stores/spread'
import { analyzeSpreadForm, evaluateSpreadForm } from '@/utils/spreadForm'

const spread = useSpreadStore()
const profiles = useProfilesStore()

/** Galat per kolom langsung diperbarui; hasil menunggu jeda hitung otomatis. */
const analysis = computed(() => analyzeSpreadForm(spread.form, profiles.activeCrypto))
const { evaluation, pending } = useAutoCalc(() => evaluateSpreadForm(analysis.value))
</script>

<template>
  <section>
    <DraftBar :label="spread.label" :stale="spread.stale" @reset="spread.reset()" />

    <div class="grid gap-6 lg:grid-cols-2">
      <SpreadForm :key="spread.form.quote" :form="spread.form" :analysis="analysis" />
      <ResultArea
        :evaluation="evaluation"
        :stale="pending"
        empty-hint="Isi Bid dan Ask (serta fee bila belum ada profil) untuk melihat spread dan harga impas."
      >
        <template #default="{ result }">
          <SpreadResult :result="result" />
        </template>
      </ResultArea>
    </div>
  </section>
</template>