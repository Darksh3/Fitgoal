export const PREPARATION_LEASE_MS = 4 * 60_000
export const MAX_PREPARATION_ATTEMPTS = 3
export function planState(user: any) {
  const diet = [user?.dietPlan, user?.plans?.dietPlan].some(p => Array.isArray(p?.meals) && p.meals.length && p.meals.some((m:any)=>Array.isArray(m?.foods)&&m.foods.length>0))
  const workout = [user?.workoutPlan, user?.plans?.workoutPlan].some(p => Array.isArray(p?.days) && p.days.length)
  return { diet, workout, ready: diet && workout }
}
export function preparationScope(user: any): "diet" | "workout" | "both" | null {
  const { diet, workout } = planState(user)
  return diet && workout ? null : diet ? "workout" : workout ? "diet" : "both"
}
export function canClaimPreparation(job: any, now: number) {
  if (!job) return true
  return !["done","review","cancelled"].includes(job.status) &&
    Number(job.attempts || 0) < MAX_PREPARATION_ATTEMPTS &&
    Number(job.leaseUntil || 0) <= now && Number(job.retryAfter || 0) <= now
}
export function activePreparationAccount(user: any, now: number) {
  const raw = user?.subscriptionExpiresAt ?? user?.expirationDate
  const expiry = raw?.toMillis?.() ?? (raw ? new Date(raw).getTime() : NaN)
  return user?.subscriptionStatus === "active" && Number.isFinite(expiry) && expiry > now &&
    (user?.hasPaid === true || !!user?.trialActivatedAt) && user?.quizData && typeof user.quizData === "object"
}
