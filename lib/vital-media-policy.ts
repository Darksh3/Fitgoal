import { resolveDemoVariant } from "./exercise-demo-variants"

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
  [["crucifixo reto com halteres", "crucifixo com halteres"], ["dumbbell fly", "dumbbell chest fly"]],
  [["peck deck"], ["lever seated fly", "lever pec deck fly", "lever chest fly", "machine chest fly", "pec deck fly", "pec deck"]],
  [["crossover na polia", "cross over na polia", "cross over", "crossover"], ["cable standing fly", "cable crossover", "cable cross-over", "cable chest fly"]],
  [["remada curvada com barra"], ["barbell bent over row", "barbell bent-over row"]],
  [["remada unilateral com halter", "remada unilateral com halteres"], ["dumbbell one arm bent-over row", "dumbbell one arm row", "dumbbell single arm row", "dumbbell bent over one arm row"]],
  [["remada baixa na polia"], ["cable seated row", "cable low seated row"]],
  [["puxada frontal com pegada aberta", "puxada na polia alta com pegada aberta", "puxada na polia alta", "puxada alta", "puxada frontal na polia alta"], ["cable pulldown", "cable wide grip lat pulldown", "cable wide-grip pulldown", "cable lat pulldown"]],
  [["puxada na polia com pegada supinada"], ["cable underhand pulldown", "cable reverse grip pulldown"]],
  [["barra fixa com pegada aberta"], ["wide grip pull-up", "wide-grip pull-up"]],
  [["elevação lateral com halteres"], ["dumbbell lateral raise"]],
  [["elevação frontal com halteres"], ["dumbbell front raise"]],
  [["desenvolvimento militar com barra", "desenvolvimento militar em pé com barra"], ["barbell military press", "barbell standing overhead press", "barbell standing military press", "barbell standing shoulder press"]],
  [["desenvolvimento com halteres"], ["dumbbell shoulder press"]],
  [["crucifixo inverso na máquina"], ["lever reverse fly", "lever reverse pec deck fly"]],
  [["face pull na polia", "face pull"], ["cable face pull", "cable standing rear delt row (with rope)", "cable rope face pull"]],
  [["rosca direta com barra"], ["barbell curl"]],
  [["rosca martelo com halteres"], ["dumbbell hammer curl", "dumbbell standing hammer curl"]],
  [["rosca martelo na polia com corda"], ["cable rope hammer curl", "cable hammer curl (with rope)"]],
  [["rosca scott com barra", "rosca scott com barra reta"], ["barbell preacher curl", "barbell scott curl"]],
  [["rosca scott com halteres"], ["dumbbell preacher curl"]],
  [["tríceps na polia com corda"], ["cable rope pushdown", "cable triceps rope pushdown"]],
  [["tríceps na polia com barra reta"], ["cable straight bar pushdown", "cable pushdown"]],
  [["agachamento com barra", "agachamento livre com barra"], ["barbell squat", "barbell back squat", "barbell full squat"]],
  [["leg press 45 graus", "leg press 45"], ["sled 45 degrees leg press", "sled 45° leg press", "sled 45 degree leg press", "45 degree leg press"]],
  [["agachamento hack"], ["sled hack squat", "hack squat"]],
  [["cadeira flexora"], ["lever seated leg curl"]],
  [["stiff com halteres"], ["dumbbell stiff leg deadlift", "dumbbell stiff-legged deadlift"]],
  [["levantamento terra romeno com barra"], ["barbell romanian deadlift"]],
  [["levantamento terra romeno com halteres"], ["dumbbell romanian deadlift"]],
  [["elevação pélvica com barra", "hip thrust com barra"], ["barbell hip thrust"]],
  [["panturrilha em pé na máquina"], ["lever standing calf raise"]],
  [["panturrilha sentada na máquina", "elevação de panturrilha sentada na máquina"], ["lever seated calf raise"]],
  [["prancha abdominal", "prancha"], ["front plank", "bodyweight plank", "plank", "forearm plank", "bodyweight front plank"]],
  [["prancha lateral"], ["side plank"]],
  [["dead bug"], ["dead bug"]],
  [["pallof press na polia"], ["cable pallof press"]],
  [["agachamento frontal", "agachamento frontal com barra"], ["barbell front squat", "barbell clean-grip front squat", "front squat"]],
  [["barra fixa assistida"], ["assisted pull-up", "lever assisted pull-up"]],
  [["barra fixa supinada"], ["chin-up", "bodyweight chin-up"]],
  [["barra fixa neutra"], ["pull up (neutral grip)", "neutral grip pull-up"]],
  [["puxada na polia com triângulo"], ["cable lateral pulldown with v-bar", "cable v-bar pulldown"]],
  [["rosca scott barra W pegada fechada"], ["ez barbell close grip preacher curl"]],
  [["puxada na barra fixa", "barra fixa", "barra fixa pronada"], ["pull-up", "bodyweight pull-up", "body weight pull-up", "pull up"]],
  [["flexão de braços", "flexão de braço", "flexão de braços tradicional"], ["push-up", "bodyweight push-up", "push up"]],
  [["remada baixa na máquina", "remada sentada na máquina"], ["lever seated row", "machine seated row", "lever low row"]],
  [["pullover com halteres", "pullover com halter"], ["dumbbell pullover", "dumbbell pull over"]],
  [["pullover com barra"], ["barbell pullover"]],
  [["tríceps francês em pé com halteres", "tríceps francês em pé com halter"], ["dumbbell standing triceps extension", "dumbbell standing overhead triceps extension", "dumbbell overhead triceps extension"]],
  [["tríceps francês sentado com halter"], ["dumbbell seated triceps extension", "dumbbell seated overhead triceps extension"]],
  [["tríceps francês em pé com barra"], ["barbell standing overhead triceps extension"]],
  [["tríceps francês sentado com barra"], ["barbell seated overhead triceps extension"]],
  [["tríceps francês na polia com corda"], ["cable overhead triceps extension (rope attachment)", "cable rope overhead triceps extension", "cable low pulley overhead triceps extension (rope)"]],
  [["encolhimento com halteres"], ["dumbbell shrug", "dumbbell standing shrug"]],
  [["encolhimento com barra"], ["barbell shrug"]],
  [["extensão de pernas", "cadeira extensora", "extensão de pernas na máquina"], ["lever leg extension", "machine leg extension", "leg extension"]],
  [["mesa flexora", "leg curl deitado"], ["lever lying leg curl", "machine lying leg curl", "lying leg curl"]],
  [["leg press horizontal"], ["lever horizontal leg press", "machine horizontal leg press", "horizontal leg press"]],
  [["agachamento búlgaro com halteres"], ["dumbbell bulgarian split squat", "dumbbell single leg split squat", "dumbbell rear foot elevated split squat"]],
  [["agachamento búlgaro com peso corporal"], ["bodyweight bulgarian split squat", "bulgarian split squat (bodyweight)", "bodyweight rear foot elevated split squat"]],
  [["abdução de quadril na máquina", "cadeira abdutora"], ["lever seated hip abduction", "machine hip abduction", "lever hip abduction"]],
  [["panturrilha em pé com peso corporal"], ["bodyweight standing calf raise", "standing calf raise (bodyweight)", "bodyweight calf raise"]],
  [["panturrilha em pé com halteres"], ["dumbbell standing calf raise", "dumbbell calf raise"]],
  [["panturrilha em pé com barra"], ["barbell standing calf raise"]],
  [["desenvolvimento sentado com barra"], ["barbell seated overhead press", "barbell seated shoulder press", "barbell seated military press"]],
  [["desenvolvimento em pé com halteres"], ["dumbbell standing overhead press", "dumbbell standing shoulder press"]],
  [["desenvolvimento sentado com halteres"], ["dumbbell seated shoulder press", "dumbbell seated overhead press"]],
  [["rosca scott com barra W"], ["ez barbell preacher curl", "ez bar preacher curl"]],
  [["agachamento com salto", "agachamento salto"], ["jump squat", "bodyweight jump squat", "squat jump"]],
  [["abdominal na máquina", "abdominal máquina"], ["lever seated crunch", "machine abdominal crunch", "lever crunch"]],
  [["elevação de quadril no chão sem peso", "ponte de glúteos sem peso"], ["low glute bridge on floor", "bodyweight glute bridge", "glute bridge", "glute bridge on floor"]],
  [["elevação de quadril no chão com barra"], ["barbell glute bridge"]],
  [["elevação lateral na polia"], ["cable lateral raise"]],
  [["elevação frontal na polia"], ["cable front raise"]],
  [["elevação frontal com barra"], ["barbell front raise"]],
  [["supino reto no smith"], ["smith bench press"]],
  [["supino inclinado no smith"], ["smith incline bench press"]],
]
const canonical = new Set(groups.flatMap(([, candidates]) => candidates.map(normalizeVitalName)))
const aliases = new Map(groups.flatMap(([names, candidates]) => names.map(name => [normalizeVitalName(name), candidates] as const)))
export const REMOTE_WINDOW_MS = 31 * 24 * 60 * 60 * 1000
export const REMOTE_DAY_MS = 24 * 60 * 60 * 1000
export const REMOTE_PRODUCTION_LIMIT = 230
export const REMOTE_PREVIEW_LIMIT = 15
export const REMOTE_USER_DAY_LIMIT = 20

export function vitalCandidates(name: string, description = ""): string[] {
  const variant = resolveDemoVariant(name, description)
  if (variant === null) return []
  const n = normalizeVitalName(variant?.label ?? name)
  return [...new Set([n, ...(aliases.get(n) ?? []).map(normalizeVitalName)])].filter(Boolean)
}
export function canTryVitalExercise(name: string, description = ""): boolean {
  const variant = resolveDemoVariant(name, description)
  if (variant === null) return false
  const n = normalizeVitalName(variant?.label ?? name)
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
export function matchVitalExercise(catalog: VitalEntry[], name: string, description = ""): VitalEntry | undefined {
  // Candidates are ordered equivalent names for the same disclosed movement/variant.
  // Never guess a provider ID and never choose between duplicate exact provider names.
  for (const candidate of vitalCandidates(name, description)) {
    const matches = catalog.filter(e => normalizeVitalName(e.name) === candidate)
    if (matches.length > 1) return undefined
    if (matches.length === 1) return matches[0]
  }
  return undefined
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
export function currentPlanExercise(profile: any, name: string, description: unknown = undefined, now = Date.now()): { name: string; description: string } | undefined {
  const expires = profile?.subscriptionExpiresAt
  const ms = typeof expires?.toMillis === "function" ? expires.toMillis() :
    typeof expires === "number" ? expires : typeof expires === "string" ? Date.parse(expires) : NaN
  if (!Number.isFinite(ms) || ms <= now) return undefined
  const plan = Array.isArray(profile?.workoutPlan?.days) && profile.workoutPlan.days.length ? profile.workoutPlan : profile?.plans?.workoutPlan
  if (!Array.isArray(plan?.days)) return undefined
  const matches = plan.days.flatMap((d: any) => Array.isArray(d?.exercises) ? d.exercises : [])
    .filter((e: any) => typeof e?.name === "string" && normalizeVitalName(e.name) === normalizeVitalName(name))
    .map((e: any) => ({ name: e.name as string, description: typeof e.description === "string" ? e.description : "" }))
  if (!matches.length) return undefined
  // A client may select a duplicate label only by its actual persisted description.
  if (typeof description === "string") return matches.find((e: {description:string}) => e.description === description)
  return matches.every((e: {description:string}) => e.description === matches[0].description) ? matches[0] : undefined
}
export function isCurrentPlanExercise(profile: any, name: string, now = Date.now()): boolean {
  return Boolean(currentPlanExercise(profile, name, undefined, now))
}
