<script setup lang="ts">
import { useProfilesStore } from '@/stores/profiles'

/** Banner status penyimpanan: pesan pemulihan data saat memuat dan kegagalan menyimpan. */
const store = useProfilesStore()
</script>

<template>
  <div class="flex flex-col gap-2">
    <div
      v-if="store.loadMessage"
      role="status"
      class="flex items-start justify-between gap-3 rounded-lg border border-peringatan/40 bg-permukaan px-3 py-2 text-sm"
    >
      <p class="py-1.5">
        <span aria-hidden="true" class="mr-1.5 font-semibold text-peringatan">!</span>{{ store.loadMessage }}
      </p>
      <button
        type="button"
        class="min-h-11 shrink-0 rounded-md px-3 text-sm hover:text-aksen"
        @click="store.dismissLoadMessage()"
      >
        Tutup
      </button>
    </div>
    <p
      v-if="store.saveFailed"
      role="alert"
      class="rounded-lg border border-rugi/40 bg-permukaan px-3 py-2 text-sm text-rugi"
    >
      <span aria-hidden="true" class="mr-1.5 font-semibold">!</span>Perubahan profil tidak dapat disimpan di
      peramban ini (penyimpanan penuh, ditolak, atau tidak tersedia). Profil tetap berlaku sampai halaman
      ditutup.
    </p>
  </div>
</template>