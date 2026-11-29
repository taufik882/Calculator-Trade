import { executeEntries } from './execution'
import type { Execution, ExecutionInput } from './execution'
import { computeRisk } from './risk'
import type { RiskResult } from './risk'
import type { Dec } from '@/engine/shared/decimal'

/**
 * Satu rencana spot lengkap: eksekusi entry (Tahap 3) lalu risiko dan target (Tahap 4).
 * Menerima bobot yang sudah dihitung, sehingga Partial Fill Matrix cukup memanggilnya
 * dengan irisan `prices` dan `weights` (E_1 sampai E_k) tanpa menormalisasi ulang bobot.
 */
export interface PlanInput extends ExecutionInput {
  stopLoss: Dec
  feeSellPct: Dec
  takeProfits: readonly Dec[]
  splits: readonly Dec[]
}

export interface PlanResult {
  execution: Execution
  risk: RiskResult
}

export function evaluatePlan(input: PlanInput): PlanResult {
  const execution = executeEntries(input)
  const risk = computeRisk({
    totalUnits: execution.totalUnits,
    totalCost: execution.totalCost,
    stopLoss: input.stopLoss,
    takeProfits: input.takeProfits,
    splits: input.splits,
    unitStep: input.unitStep,
    feeSellPct: input.feeSellPct,
  })
  return { execution, risk }
}