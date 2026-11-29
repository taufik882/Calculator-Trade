<script setup lang="ts">
import { computed, ref } from 'vue'
import ProfileForm from '@/components/ProfileForm.vue'
import { useProfilesStore } from '@/stores/profiles'
import type { Profile, ProfileType } from '@/types/profile'
import { describeProfile } from '@/utils/profileForm'

const store = useProfilesStore()

/** Profil yang sedang ditambah atau diubah. Null berarti tampil daftar. */
const editing = ref<{ type: ProfileType; profile?: Profile } | null>(null)
const confirmingId = ref<string | null>(null)

const groups = computed(() => [
  {
    type: 'saham' as const,
    title: 'Broker Saham',
    addLabel: 'Tambah Broker',
    empty: 'Belum ada broker saham.',
    profiles: store.sahamProfiles as Profile[],
  },
  {
    type: 'crypto' as const,
    title: 'Exchange Crypto',
    addLabel: 'Tambah Exchange',
    empty: 'Belum ada exchange crypto.',
    profiles: store.cryptoProfiles as Profile[],
  },
])

const isActive = (profile: Profile) => store.activeProfileIds[profile.type] === profile.id

function startAdd(type: ProfileType) {
  confirmingId.value = null
  editing.value = { type }
}

function startEdit(profile: Profile) {
  confirmingId.value = null
  editing.value = { type: profile.type, profile }
}

function remove(profile: Profile) {
  store.removeProfile(profile.id)
  confirmingId.value = null
}
</script>

<template>
  <section class="mx-auto max-w-3xl">
    <ProfileForm
      v-if="editing"
      :key="editing.profile?.id ?? `baru-${editing.type}`"
      :type="editing.type"
      :profile="editing.profile"
      @saved="editing = null"
      @cancel="editing = null"
    />

    <template v-else>
      <h2 class="text-lg font-semibold">Pengaturan Profil</h2>
      <p class="mt-1 text-sm text-teks/70">
        Profil menyimpan parameter bawaan seperti fee. Semua nilai tetap dapat diubah pada setiap
        perhitungan, dan aplikasi dapat dipakai tanpa profil.
      </p>

      <section v-for="group in groups" :key="group.type" class="mt-6" :aria-label="group.title">
        <div class="flex items-center justify-between gap-3">
          <h3 class="font-semibold">{{ group.title }}</h3>
          <button
            type="button"
            class="min-h-11 rounded-md border border-white/15 px-4 text-sm hover:border-aksen hover:text-aksen"
            @click="startAdd(group.type)"
          >
            {{ group.addLabel }}
          </button>
        </div>

        <p v-if="group.profiles.length === 0" class="mt-2 text-sm text-teks/60">{{ group.empty }}</p>
        <ul v-else class="mt-2 flex flex-col gap-2">
          <li
            v-for="profile in group.profiles"
            :key="profile.id"
            class="rounded-lg border border-white/10 bg-permukaan p-3"
          >
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="font-medium">
                  {{ profile.name }}
                  <span
                    v-if="isActive(profile)"
                    class="ml-2 rounded border border-aksen px-1.5 py-0.5 text-xs font-normal text-aksen"
                    >Aktif</span
                  >
                </p>
                <p class="text-sm text-teks/70">{{ describeProfile(profile) }}</p>
              </div>
              <div class="flex gap-2">
                <button
                  type="button"
                  class="min-h-11 rounded-md border border-white/15 px-4 text-sm hover:border-aksen hover:text-aksen"
                  :aria-label="`Ubah ${profile.name}`"
                  @click="startEdit(profile)"
                >
                  Ubah
                </button>
                <button
                  type="button"
                  class="min-h-11 rounded-md border border-white/15 px-4 text-sm hover:border-rugi hover:text-rugi"
                  :aria-label="`Hapus ${profile.name}`"
                  @click="confirmingId = profile.id"
                >
                  Hapus
                </button>
              </div>
            </div>

            <div
              v-if="confirmingId === profile.id"
              role="alert"
              class="mt-3 flex flex-wrap items-center gap-3 border-t border-white/10 pt-3 text-sm"
            >
              <p>Hapus profil "{{ profile.name }}"? Tindakan ini tidak dapat dibatalkan.</p>
              <button
                type="button"
                class="min-h-11 rounded-md bg-rugi px-4 font-semibold text-latar"
                @click="remove(profile)"
              >
                Ya, hapus
              </button>
              <button
                type="button"
                class="min-h-11 rounded-md border border-white/15 px-4"
                @click="confirmingId = null"
              >
                Batal
              </button>
            </div>
          </li>
        </ul>
      </section>
    </template>
  </section>
</template>