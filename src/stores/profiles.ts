import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { CURRENT_SCHEMA_VERSION, ProfileSchema } from '@/types/profile'
import type {
  ActiveProfileIds,
  CryptoProfile,
  Profile,
  ProfileDraft,
  ProfileIssue,
  ProfileType,
  SahamProfile,
} from '@/types/profile'
import { getLocalStorage, loadStoredData, saveStoredData } from './profileStorage'
import type { LoadStatus } from './profileStorage'

export type SaveResult = { ok: true; profile: Profile } | { ok: false; issues: ProfileIssue[] }

/** Membuat ID unik berbentuk "p_" diikuti kode acak. Tidak memakai crypto.randomUUID agar tetap jalan di HTTP. */
export function createProfileId(existing: ReadonlySet<string>, random: () => number = Math.random): string {
  for (;;) {
    const id = `p_${random().toString(36).slice(2, 8).padEnd(6, '0')}`
    if (!existing.has(id)) return id
  }
}

function toIssues(error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] }): ProfileIssue[] {
  return error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), message: issue.message }))
}

/**
 * Store profil dan pemilih profil aktif. Seluruh perubahan divalidasi dengan skema,
 * lalu disimpan ke localStorage. Profil aktif yang dihapus kembali menjadi null
 * (CP-9), dan UI meminta pengguna memilih ulang.
 */
export const useProfilesStore = defineStore('profiles', () => {
  const storage = getLocalStorage()
  const loaded = loadStoredData(storage)

  const profiles = ref<Profile[]>(loaded.data.profiles)
  const activeProfileIds = ref<ActiveProfileIds>(loaded.data.activeProfileIds)
  const loadStatus = ref<LoadStatus>(loaded.status)
  const loadMessage = ref<string | null>(loaded.message)
  const canPersist = ref(loaded.canPersist)
  /** True bila penulisan terakhir gagal (penyimpanan penuh, ditolak, atau tidak tersedia). */
  const saveFailed = ref(false)

  const sahamProfiles = computed(() =>
    profiles.value.filter((profile): profile is SahamProfile => profile.type === 'saham'),
  )
  const cryptoProfiles = computed(() =>
    profiles.value.filter((profile): profile is CryptoProfile => profile.type === 'crypto'),
  )
  const activeSaham = computed(
    () => sahamProfiles.value.find((profile) => profile.id === activeProfileIds.value.saham) ?? null,
  )
  const activeCrypto = computed(
    () => cryptoProfiles.value.find((profile) => profile.id === activeProfileIds.value.crypto) ?? null,
  )

  function persist(): void {
    if (!canPersist.value) return
    saveFailed.value = !saveStoredData(storage, {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      activeProfileIds: activeProfileIds.value,
      profiles: profiles.value,
    })
  }

  function addProfile(draft: ProfileDraft): SaveResult {
    const id = createProfileId(new Set(profiles.value.map((profile) => profile.id)))
    const result = ProfileSchema.safeParse({ ...draft, id })
    if (!result.success) return { ok: false, issues: toIssues(result.error) }

    profiles.value.push(result.data)
    // Asumsi: profil pertama pada suatu tipe langsung menjadi profil aktif.
    if (activeProfileIds.value[result.data.type] === null) {
      activeProfileIds.value[result.data.type] = result.data.id
    }
    persist()
    return { ok: true, profile: result.data }
  }

  function updateProfile(id: string, draft: ProfileDraft): SaveResult {
    const index = profiles.value.findIndex((profile) => profile.id === id)
    const existing = profiles.value[index]
    if (!existing) return { ok: false, issues: [{ path: 'id', message: 'Profil tidak ditemukan.' }] }
    if (draft.type !== existing.type) {
      return { ok: false, issues: [{ path: 'type', message: 'Tipe profil tidak dapat diubah.' }] }
    }

    const result = ProfileSchema.safeParse({ ...draft, id })
    if (!result.success) return { ok: false, issues: toIssues(result.error) }

    profiles.value[index] = result.data
    persist()
    return { ok: true, profile: result.data }
  }

  /** Menghapus profil. Bila profil itu aktif, pilihan aktif pada tipenya menjadi null. */
  function removeProfile(id: string): boolean {
    const target = profiles.value.find((profile) => profile.id === id)
    if (!target) return false

    profiles.value = profiles.value.filter((profile) => profile.id !== id)
    if (activeProfileIds.value[target.type] === id) activeProfileIds.value[target.type] = null
    persist()
    return true
  }

  /** Mengatur profil aktif. Null melepas pilihan; ID harus ada dan bertipe sesuai. */
  function setActiveProfile(type: ProfileType, id: string | null): boolean {
    if (id !== null && !profiles.value.some((profile) => profile.id === id && profile.type === type)) {
      return false
    }
    activeProfileIds.value[type] = id
    persist()
    return true
  }

  function dismissLoadMessage(): void {
    loadMessage.value = null
  }

  return {
    profiles,
    activeProfileIds,
    loadStatus,
    loadMessage,
    canPersist,
    saveFailed,
    sahamProfiles,
    cryptoProfiles,
    activeSaham,
    activeCrypto,
    addProfile,
    updateProfile,
    removeProfile,
    setActiveProfile,
    dismissLoadMessage,
  }
})