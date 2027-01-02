import { randomUUID } from "node:crypto"

// Longer than the generator's 100s function limit and in-process activation
// deadlines. After a crash/forced termination only the lease eventually expires.
export const PLAN_GENERATION_LEASE_MS = 4 * 60_000
export type PlanGenerationScope = "diet" | "workout" | "both"
export class PlanGenerationConflict extends Error {
  readonly code = "PLAN_CHANGED"
}
type Lease = { ref: any; owner: string }
type Clock = () => number

/** One server-only lease per authenticated UID for ALL scopes. */
export async function acquirePlanGenerationLease(db: any, uid: string, scope: PlanGenerationScope, clock: Clock = Date.now): Promise<Lease | null> {
  const ref = db.collection("planGenerationLocks").doc(uid)
  const owner = randomUUID()
  const acquired = await db.runTransaction(async (tx: any) => {
    const existing = (await tx.get(ref)).data()
    const now = clock()
    if (typeof existing?.owner === "string" && Number(existing.expiresAt) > now) return false
    tx.set(ref, { owner, scope, expiresAt: now + PLAN_GENERATION_LEASE_MS })
    return true
  })
  return acquired ? { ref, owner } : null
}

/** Call in the publication transaction before any writes. An expired or
 * replaced worker can never publish, even if it resumes after a long pause. */
export async function assertPlanGenerationLease(tx: any, lease: Lease, clock: Clock = Date.now): Promise<void> {
  const current = (await tx.get(lease.ref)).data()
  if (current?.owner !== lease.owner || !(Number(current.expiresAt) > clock())) {
    throw new PlanGenerationConflict("A autorização de geração expirou ou foi substituída.")
  }
}

/** Fenced release: an older worker must never clear a successor's lease. */
export async function releasePlanGenerationLease(db: any, lease: Lease): Promise<void> {
  await db.runTransaction(async (tx: any) => {
    const current = (await tx.get(lease.ref)).data()
    if (current?.owner !== lease.owner) return
    tx.set(lease.ref, { owner: null, expiresAt: 0 })
  })
}
