/** Stable question IDs; only actually rendered screens are tracked in this flow. */
export const PREMIUM_FLOW_VERSION = "premium-v1" as const
export const PREMIUM_STEP_IDS = [1,2,3,4,5,6,7,8,9,10,11,15,16,19,20,21,22,23,24,25,26,27,28,30] as const
export const PREMIUM_STEP_LABELS: Record<number, string> = {
  1:"Perfil", 2:"Tipo corporal", 3:"Objetivos", 4:"Variação de peso",
  5:"Referência corporal", 6:"Áreas de foco", 7:"Tipo de alimentação",
  8:"Doces", 9:"Álcool", 10:"Hidratação", 11:"Idade e medidas",
  15:"Experiência", 16:"Preferências de movimento", 19:"Experiências anteriores",
  20:"Objetivos adicionais", 21:"Equipamentos", 22:"Tempo disponível",
  23:"Dias de treino", 24:"Preferências alimentares", 25:"Restrições",
  26:"Detalhes das restrições", 27:"Suplementos", 28:"Contato", 30:"Revisão e conclusão",
}
const oneOf = (value: unknown, choices: readonly string[]) =>
  typeof value === "string" && choices.includes(value) ? value : undefined

/** Store a minimal, enum-validated marketing profile only after submission. No free text. */
export function premiumProfileAnswers(input: unknown): Record<string, string> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {}
  const p = input as Record<string, unknown>
  const out: Record<string, string> = {}
  const assign = (id: number, value?: string) => { if (value) out[String(id)] = value }
  assign(1, oneOf(p.gender, ["homem","mulher"]))
  assign(2, oneOf(p.bodyType, ["ectomorfo","mesomorfo","endomorfo"]))
  const allowedGoals = ["perder-peso","ganhar-massa","melhorar-saude","aumentar-resistencia"]
  const goals = Array.isArray(p.goal) ? p.goal : [p.goal]
  const validGoals = allowedGoals.filter(g => goals.includes(g))
  assign(3, validGoals.join(", "))
  assign(11, oneOf(p.ageBand, ["18–24","25–34","35–44","45–54","55+","18-24","25-34","35-44","45-54"]))
  assign(15, oneOf(p.experience, ["beginner","intermediate","advanced","iniciante","intermediario","avancado"]))
  assign(22, oneOf(p.workoutTime, ["15-30","30-45","45-60","60+"]))
  const days = typeof p.trainingDays === "number" || typeof p.trainingDays === "string" ? String(p.trainingDays) : ""
  assign(23, oneOf(days, ["1","2","3","4","5","6","7"]))
  return out
}

/** Derive aggregate categories from the persisted profile rather than trusting client values. */
export function storedQuizProfileAnswers(value: unknown): Record<string,string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const q = value as Record<string, unknown>
  const age = typeof q.age === "number" || typeof q.age === "string" ? Number(q.age) : NaN
  const ageBand = Number.isFinite(age) && age >= 18
    ? age < 25 ? "18–24" : age < 35 ? "25–34" : age < 45 ? "35–44" : age < 55 ? "45–54" : "55+"
    : undefined
  return premiumProfileAnswers({
    gender:q.gender, bodyType:q.bodyType, goal:q.goal, ageBand,
    experience:q.strengthTraining || q.experience, trainingDays:q.trainingDays || q.trainingDaysPerWeek,
    workoutTime:q.workoutTime,
  })
}

type Session = {
  flowVersion?: unknown
  completed?: unknown
  stepTimestamps?: Record<string, unknown>
  updatedAt?: unknown
  createdAt?: unknown
  lastStep?: unknown
}
export const QUIZ_IDLE_MS = 30 * 60 * 1000
const round1 = (n: number) => Math.round(n * 10) / 10

/** Cohort-specific funnel: conditional/grouped screens do not generate fictional views or drops. */
export function calculateOnboardingFunnel(allSessions: Session[], flow: "premium-v1" | "legacy", now = Date.now()) {
  const premium = flow === PREMIUM_FLOW_VERSION
  const ids: readonly number[] = premium ? PREMIUM_STEP_IDS : Array.from({length:30}, (_,i)=>i+1)
  const sessions = allSessions.filter(s => premium ? s.flowVersion === PREMIUM_FLOW_VERSION : !s.flowVersion || s.flowVersion === "legacy")
  const rows = sessions.map(s => {
    const timestamps = s.stepTimestamps || {}
    const visited = ids.filter(id => typeof timestamps[String(id)] === "number" && Number.isFinite(timestamps[String(id)]))
    const lastTime = Math.max(
      typeof s.updatedAt === "string" ? Date.parse(s.updatedAt) || 0 : 0,
      ...visited.map(id => Number(timestamps[String(id)])), 0
    )
    const furthest = visited[visited.length - 1]
    return {s, timestamps, visited, furthest, active: s.completed !== true && lastTime > now - QUIZ_IDLE_MS}
  })
  const totalStarted = sessions.length
  const totalCompleted = sessions.filter(s => s.completed === true).length
  const activeSessions = rows.filter(r => r.active).length
  const steps = ids.map(step => {
    const reached = rows.filter(r => r.visited.includes(step))
    const dropped = reached.filter(r => r.furthest === step && r.s.completed !== true && !r.active)
    const timeDiffs = reached.flatMap(r => {
      const next = r.visited.find(id => id > step)
      if (!next) return []
      const diff = Number(r.timestamps[String(next)]) - Number(r.timestamps[String(step)])
      return diff > 0 && diff < 300000 ? [diff] : []
    })
    const avgTimeMs = timeDiffs.length ? Math.round(timeDiffs.reduce((a,b)=>a+b,0)/timeDiffs.length) : 0
    return { step, label:premium ? PREMIUM_STEP_LABELS[step] : undefined, reached: reached.length, dropped:dropped.length,
      dropRate: reached.length ? round1(dropped.length / reached.length * 100) : 0, avgTimeMs, avgTimeSec:Math.round(avgTimeMs/1000) }
  })
  const observedSteps = steps.filter(s=>s.reached > 0)
  return {summary:{totalStarted,totalCompleted,activeSessions,
    completionRate:totalStarted ? round1(totalCompleted/totalStarted*100) : 0,
    avgDropRate:observedSteps.length ? round1(observedSteps.reduce((a,s)=>a+s.dropRate,0)/observedSteps.length) : 0,
    flowVersion:flow}, steps}
}
