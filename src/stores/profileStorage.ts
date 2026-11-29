import { CURRENT_SCHEMA_VERSION, ProfileSchema } from '@/types/profile'
import type { ActiveProfileIds, Profile, StoredData } from '@/types/profile'
import type { StorageLike } from '@/types/storage'

/** Satu kunci localStorage untuk seluruh data profil (PRD bagian 12). */
export const STORAGE_KEY = 'kalkulator-trading'
/** Salinan data mentah yang rusak, disimpan agar tidak hilang saat berkas utama ditimpa. */
export const BACKUP_KEY = 'kalkulator-trading:backup'

/**
 * Hasil pemuatan:
 * - empty: belum ada data tersimpan (pemakaian pertama).
 * - ok: data valid dimuat apa adanya.
 * - recovered: data rusak sebagian atau seluruhnya, dipulihkan dari bagian yang valid.
 * - unsupported: data dibuat versi aplikasi yang lebih baru, tidak boleh ditimpa.
 */
export type LoadStatus = 'empty' | 'ok' | 'recovered' | 'unsupported'

export interface LoadResult {
  data: StoredData
  status: LoadStatus
  /** Pesan untuk pengguna bila status recovered atau unsupported. */
  message: string | null
  droppedProfiles: number
  /** False bila menyimpan akan merusak data yang lebih baru. */
  canPersist: boolean
}

/** Migrasi dari versi n ke n + 1. Belum ada migrasi karena skema baru berada pada versi 1. */
export type Migration = (data: Record<string, unknown>) => Record<string, unknown>
export type MigrationMap = Record<number, Migration>
export const MIGRATIONS: MigrationMap = {}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Menjalankan migrasi berurutan dari `fromVersion` ke `toVersion`. Mengembalikan null
 * bila ada langkah yang tidak tersedia atau gagal, sehingga pemanggil memperlakukan
 * data sebagai rusak alih-alih memakai data setengah termigrasi.
 */
export function runMigrations(
  data: Record<string, unknown>,
  fromVersion: number,
  toVersion: number,
  migrations: MigrationMap,
): Record<string, unknown> | null {
  let current = data
  for (let version = fromVersion; version < toVersion; version++) {
    const migrate = migrations[version]
    if (!migrate) return null
    try {
      current = { ...migrate(current), schemaVersion: version + 1 }
    } catch {
      return null
    }
  }
  return current
}

export function createEmptyData(): StoredData {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    activeProfileIds: { saham: null, crypto: null },
    profiles: [],
  }
}

/** localStorage bila dapat diakses, null bila tidak (mode privat, kebijakan peramban, atau Node). */
export function getLocalStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function backup(storage: StorageLike, raw: string): void {
  try {
    storage.setItem(BACKUP_KEY, raw)
  } catch {
    // Cadangan bersifat upaya terbaik; kegagalan tidak boleh menghentikan pemuatan.
  }
}

function recovered(
  data: StoredData,
  droppedProfiles: number,
  message: string,
): LoadResult {
  return { data, status: 'recovered', message, droppedProfiles, canPersist: true }
}

/** Profil aktif hanya sah bila menunjuk profil yang ada dan bertipe sesuai. */
function normalizeActiveIds(raw: unknown, profiles: readonly Profile[]): ActiveProfileIds {
  const source = isPlainObject(raw) ? raw : {}
  const pick = (type: Profile['type']): string | null => {
    const id = source[type]
    return typeof id === 'string' && profiles.some((p) => p.id === id && p.type === type) ? id : null
  }
  return { saham: pick('saham'), crypto: pick('crypto') }
}

/**
 * Memuat data profil. Tidak pernah melempar galat: data rusak menghasilkan data kosong
 * atau sebagian (PRD bagian 12), dan data mentah yang rusak dicadangkan lebih dulu.
 */
export function loadStoredData(storage: StorageLike | null): LoadResult {
  const empty = (): LoadResult => ({
    data: createEmptyData(),
    status: 'empty',
    message: null,
    droppedProfiles: 0,
    canPersist: true,
  })
  if (!storage) return empty()

  let raw: string | null
  try {
    raw = storage.getItem(STORAGE_KEY)
  } catch {
    return empty()
  }
  if (raw === null) return empty()

  const corrupt = (): LoadResult => {
    backup(storage, raw)
    return recovered(
      createEmptyData(),
      0,
      'Data profil tersimpan rusak dan tidak dapat dibaca. Aplikasi dimulai dengan profil kosong, salinan data lama disimpan sebagai cadangan.',
    )
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return corrupt()
  }
  if (!isPlainObject(parsed)) return corrupt()

  const version = parsed.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return corrupt()

  if (version > CURRENT_SCHEMA_VERSION) {
    // Data milik versi aplikasi yang lebih baru: dibaca saja, tidak boleh ditimpa.
    return {
      data: createEmptyData(),
      status: 'unsupported',
      message:
        'Data profil dibuat oleh versi aplikasi yang lebih baru. Perubahan profil tidak akan disimpan sampai halaman dimuat ulang dengan versi terbaru.',
      droppedProfiles: 0,
      canPersist: false,
    }
  }

  const migrated =
    version === CURRENT_SCHEMA_VERSION
      ? parsed
      : runMigrations(parsed, version, CURRENT_SCHEMA_VERSION, MIGRATIONS)
  if (!migrated || !Array.isArray(migrated.profiles)) return corrupt()

  const seen = new Set<string>()
  const profiles: Profile[] = []
  let dropped = 0
  for (const item of migrated.profiles) {
    const result = ProfileSchema.safeParse(item)
    if (!result.success || seen.has(result.data.id)) {
      dropped++
      continue
    }
    seen.add(result.data.id)
    profiles.push(result.data)
  }

  const data: StoredData = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    activeProfileIds: normalizeActiveIds(migrated.activeProfileIds, profiles),
    profiles,
  }

  if (dropped > 0) {
    backup(storage, raw)
    return recovered(
      data,
      dropped,
      `${dropped} profil tidak valid dilewati saat memuat data. Salinan data lama disimpan sebagai cadangan.`,
    )
  }
  return { data, status: 'ok', message: null, droppedProfiles: 0, canPersist: true }
}

/** Menyimpan data profil. Mengembalikan false bila penyimpanan tidak tersedia atau ditolak. */
export function saveStoredData(storage: StorageLike | null, data: StoredData): boolean {
  if (!storage) return false
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}