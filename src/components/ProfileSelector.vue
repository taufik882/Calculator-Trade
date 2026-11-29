<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useProfilesStore } from '@/stores/profiles'
import type { ProfileType } from '@/types/profile'

/**
 * Pemilih profil aktif di header untuk satu tipe. Bila belum ada profil bertipe itu,
 * menampilkan tautan ke Pengaturan. Pilihan "Tanpa profil" melepas profil aktif,
 * sehingga semua kolom fee diisi manual.
 */
const props = defineProps<{ type: ProfileType }>()

const store = useProfilesStore()

const profiles = computed(() => (props.type === 'saham' ? store.sahamProfiles : store.cryptoProfiles))
const activeId = computed(() => store.activeProfileIds[props.type] ?? '')
const label = computed(() => (props.type === 'saham' ? 'Profil broker saham' : 'Profil exchange crypto'))
const addLabel = computed(() => (props.type === 'saham' ? 'Tambah profil broker' : 'Tambah profil exchange'))

function onChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  store.setActiveProfile(props.type, value === '' ? null : value)
}
</script>

<template>
  <div class="flex items-center">
    <select
      v-if="profiles.length > 0"
      :value="activeId"
      :aria-label="label"
      class="min-h-11 max-w-44 truncate rounded-md border border-white/15 bg-latar px-3 text-sm outline-none focus:border-aksen"
      @change="onChange"
    >
      <option value="">Tanpa profil</option>
      <option v-for="profile in profiles" :key="profile.id" :value="profile.id">
        {{ profile.name }}
      </option>
    </select>
    <RouterLink
      v-else
      to="/settings"
      class="inline-flex min-h-11 items-center text-sm text-aksen underline underline-offset-2"
    >
      {{ addLabel }}
    </RouterLink>
  </div>
</template>