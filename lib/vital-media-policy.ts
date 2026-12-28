export function normalizeVitalName(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
}

// A candidate is only accepted when the catalog has exactly that normalized name.
// These names are hypotheses to check against the provider, never IDs inferred from movement similarity.
const groups: readonly (readonly [string[], string[]])[] = [
  [["supino reto com barra"], ["barbell bench press", "barbell flat bench press"]],
  [["supino reto com halteres"], ["dumbbell bench press", "dumbbell flat bench press"]],
  [["supino inclinado com barra"], ["barbell incline bench press"]],
  [["supino inclinado com halteres"], ["dumbbell incline bench press"]],
  [["supino declinado com barra"], ["barbell decline bench press"]],
  [["crucifixo reto com halteres"], ["dumbbell fly", "dumbbell chest fly"]],
  [["peck deck"], ["lever pec deck fly", "lever chest fly", "machine chest fly"]],
  [["crossover na polia", "cross over na polia"], ["cable crossover", "cable cross-over"]],
  [["remada curvada com barra"], ["barbell bent over row", "barbell bent-over row"]],
  [["remada unilateral com halter", "remada unilateral com halteres"], ["dumbbell one arm row", "dumbbell single arm row"]],
  [["remada baixa na polia"], ["cable seated row", "cable low seated row"]],
  [["puxada frontal com pegada aberta", "puxada na polia alta com pegada aberta"], ["cable wide grip lat pulldown", "cable wide-grip pulldown"]],
  [["puxada na polia com pegada supinada"], ["cable underhand pulldown", "cable reverse grip pulldown"]],
  [["barra fixa com pegada aberta"], ["wide grip pull-up", "wide-grip pull-up"]],
  [["elevação lateral com halteres"], ["dumbbell lateral raise"]],
  [["elevação frontal com halteres"], ["dumbbell front raise"]],
  [["desenvolvimento militar com barra"], ["barbell military press", "barbell standing overhead press"]],
  [["desenvolvimento com halteres"], ["dumbbell shoulder press"]],
  [["crucifixo inverso na máquina"], ["lever reverse fly", "lever reverse pec deck fly"]],
  [["face pull na polia"], ["cable face pull"]],
  [["rosca direta com barra"], ["barbell curl"]],
  [["rosca martelo com halteres"], ["dumbbell hammer curl"]],
  [["rosca martelo na polia com corda"], ["cable rope hammer curl"]],
  [["rosca scott com barra"], ["barbell preacher curl"]],
  [["rosca scott com halteres"], ["dumbbell preacher curl"]],
  [["tríceps na polia com corda"], ["cable rope pushdown", "cable triceps rope pushdown"]],
  [["tríceps na polia com barra reta"], ["cable straight bar pushdown", "cable pushdown"]],
  [["agachamento com barra", "agachamento livre com barra"], ["barbell squat", "barbell back squat"]],
  [["leg press 45 graus", "leg press 45"], ["sled 45 degrees leg press", "sled 45° leg press", "sled 45 degree leg press"]],
  [["agachamento hack"], ["sled hack squat", "hack squat"]],
  [["cadeira flexora"], ["lever seated leg curl"]],
  [["stiff com halteres"], ["dumbbell stiff leg deadlift", "dumbbell stiff-legged deadlift"]],
  [["levantamento terra romeno com barra"], ["barbell romanian deadlift"]],
  [["levantamento terra romeno com halteres"], ["dumbbell romanian deadlift"]],
  [["elevação pélvica com barra", "hip thrust com barra"], ["barbell hip thrust"]],
  [["panturrilha em pé na máquina"], ["lever standing calf raise"]],
  [["panturrilha sentada na máquina"], ["lever seated calf raise"]],
  [["prancha abdominal", "prancha"], ["front plank", "bodyweight plank", "plank"]],
  [["prancha lateral"], ["side plank"]],
  [["dead bug"], ["dead bug"]],
  [["pallof press na polia"], ["cable pallof press"]],
]
const canonical = new Set(groups.flatMap(([, candidates]) => candidates.map(normalizeVitalName)))
const aliases = new Map(groups.flatMap(([names, candidates]) => names.map(name => [normalizeVitalName(name), candidates] as const)))
export const REMOTE_WINDOW_MS = 31 * 24 * 60 * 60 * 1000
export const REMOTE_DAY_MS = 24 * 60 * 60 * 1000
export const REMOTE_PRODUCTION_LIMIT = 230
export const REMOTE_PREVIEW_LIMIT = 15
export const REMOTE_USER_DAY_LIMIT = 20

export function vitalCandidates(name: string): string[] {
  const n = normalizeVitalName(name)
  return [...new Set([n, ...(aliases.get(n) ?? []).map(normalizeVitalName)])].filter(Boolean)
}
export function canTryVitalExercise(name: string): boolean {
  const n = normalizeVitalName(name)
  // Only curated names and recognizably English exercise labels, not arbitrary guesses.
  return aliases.has(n) || canonical.has(n) || /^(barbell|dumbbell|cable|lever|sled|machine|bodyweight) /.test(n)
}
export type VitalEntry = { exerciseId: string; name: string }
export function parseVitalCatalog(input: unknown): VitalEntry[] {
  const wrapper = input as { exercises?: unknown; data?: unknown }
  const raw = Array.isArray(input) ? input : wrapper?.exercises ?? wrapper?.data
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 1500) throw Error("Invalid catalog")
  const result: VitalEntry[] = []
  const ids = new Set<string>()
  for (const x of raw) {
    if (!x || typeof x.exerciseId !== "string" || !/^\d{4,8}$/.test(x.exerciseId) ||
        typeof x.name !== "string" || !x.name.trim() || x.name.length > 180 || ids.has(x.exerciseId)) {
      throw Error("Invalid catalog entry")
    }
    ids.add(x.exerciseId)
    result.push({ exerciseId: x.exerciseId, name: x.name })
  }
  return result
}
export function matchVitalExercise(catalog: VitalEntry[], name: string): VitalEntry | undefined {
  const candidates = new Set(vitalCandidates(name))
  const matches = catalog.filter(e => candidates.has(normalizeVitalName(e.name)))
  return matches.length === 1 ? matches[0] : undefined
}

export type QuotaEntry = { at: number; uid: string }
export function reserveVitalQuota(entries: unknown, uid: string, now: number, limit: number): QuotaEntry[] | null {
  if (!Array.isArray(entries) || entries.length > 500 || !entries.every(e => e && Number.isFinite(e.at) &&
      e.at <= now + 60_000 && typeof e.uid === "string" && e.uid.length > 0 && e.uid.length <= 128)) {
    throw Error("Invalid quota ledger")
  }
  const current = (entries as QuotaEntry[]).filter(e => e.at > now - REMOTE_WINDOW_MS)
  if (current.length >= limit || current.filter(e => e.uid === uid && e.at > now - REMOTE_DAY_MS).length >= REMOTE_USER_DAY_LIMIT) return null
  return [...current, { at: now, uid }]
}
export function isCurrentPlanExercise(profile: any, name: string, now = Date.now()): boolean {
  const expires = profile?.subscriptionExpiresAt
  const ms = typeof expires?.toMillis === "function" ? expires.toMillis() :
    typeof expires === "number" ? expires : typeof expires === "string" ? Date.parse(expires) : NaN
  if (!Number.isFinite(ms) || ms <= now) return false
  const plan = Array.isArray(profile?.workoutPlan?.days) && profile.workoutPlan.days.length ? profile.workoutPlan : profile?.plans?.workoutPlan
  return Array.isArray(plan?.days) && plan.days.some((d: any) => Array.isArray(d?.exercises) &&
    d.exercises.some((e: any) => typeof e?.name === "string" && normalizeVitalName(e.name) === normalizeVitalName(name)))
}
