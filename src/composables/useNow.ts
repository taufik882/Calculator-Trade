import { onScopeDispose, ref } from 'vue'

/** Jam reaktif yang diperbarui berkala, dipakai untuk penanda usia draf. */
export function useNow(intervalMs = 60_000) {
  const now = ref(Date.now())
  const timer = setInterval(() => {
    now.value = Date.now()
  }, intervalMs)
  onScopeDispose(() => clearInterval(timer))
  return now
}