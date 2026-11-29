import { D } from './decimal'
import type { Dec } from './decimal'

/**
 * Hasil bagi dibulatkan ke 25 desimal sebelum floor (CP-17). Bobot atau pecahan seperti
 * 1/3 tidak dapat dinyatakan tepat sehingga perkalian dapat menghasilkan 99,99999... untuk
 * nilai yang secara matematis tepat 100. Pembulatan ini hanya menyerap derau di bawah
 * 1e-25 dan tidak mengubah hasil pada kasus nyata.
 */
export const FLOOR_GUARD_DECIMALS = 25

export function floorWithGuard(value: Dec): Dec {
  return value.toDecimalPlaces(FLOOR_GUARD_DECIMALS, D.ROUND_HALF_UP).floor()
}