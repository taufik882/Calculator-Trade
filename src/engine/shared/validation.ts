/** Tingkat keparahan: galat menahan hasil, peringatan tidak menahan hasil. */
export type Severity = 'error' | 'warning'

/**
 * Temuan validasi untuk satu kolom. `field` adalah kunci kolom yang dipakai UI
 * untuk menampilkan pesan tepat di bawah kolom terkait.
 */
export interface ValidationIssue {
  field: string
  severity: Severity
  message: string
}

/** True bila ada temuan berstatus galat, yaitu hasil tidak boleh ditampilkan. */
export function hasBlockingIssue(issues: readonly ValidationIssue[]): boolean {
  return issues.some((issue) => issue.severity === 'error')
}