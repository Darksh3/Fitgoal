// Visual planning only. No caloric recommendation, predicted weight or target-achievement date.
export const REVIEW_INTERVAL_DAYS = 28

export function parseJourneyWeight(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null
  if (typeof value === "string" && !/^\d+(?:[.,]\d+)?$/.test(value.trim())) return null
  const n = Number(typeof value === "string" ? value.trim().replace(",", ".") : value)
  return Number.isFinite(n) && n > 0 && n <= 500 ? n : null
}

export function weightGoalChart(current: unknown, target: unknown) {
  const start = parseJourneyWeight(current)
  const goal = parseJourneyWeight(target)
  if (start === null || goal === null) return null
  const padding = Math.max(Math.abs(start - goal) * .25, 2)
  const min = Math.max(0, Math.min(start, goal) - padding)
  const max = Math.max(start, goal) + padding
  const y = (value: number) => 16 + (max - value) / (max - min) * 100
  return { start, goal, startY: y(start), goalY: y(goal), equal: start === goal }
}

// Use the calendar date in Brazil, not the deployment server's local timezone.
// The date is an invitation to reassess 28 days after the proposed start.
export function planningReviewDate(now: Date = new Date()): string {
  if (!Number.isFinite(now.getTime())) return ""
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now)
  const read = (type: string) => Number(parts.find(part => part.type === type)?.value)
  const day = new Date(Date.UTC(read("year"), read("month") - 1, read("day") + REVIEW_INTERVAL_DAYS, 12))
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "long", year: "numeric" }).format(day)
}

export function goalDirection(goals: readonly string[]) {
  const gain = goals.includes("ganhar-massa")
  const reduce = goals.includes("perder-peso")
  if (gain && reduce) return "Recomposição corporal"
  if (gain) return "Ganho muscular"
  if (reduce) return "Redução de gordura"
  if (goals.includes("melhorar-saude")) return "Saúde e bem-estar"
  if (goals.includes("aumentar-resistencia")) return "Condicionamento"
  return "Seu objetivo pessoal"
}

export function trainingEquipmentLabel(values: readonly string[]) {
  const names = { gym: "Academia completa", dumbbells: "Halteres", bodyweight: "Peso corporal" } as const
  return values.filter((value): value is keyof typeof names => Object.hasOwn(names, value)).map(value => names[value]).join(" · ")
}

export function workoutTimeLabel(value: string) {
  return ({ "15-30": "15–30 min", "30-45": "30–45 min", "45-60": "45–60 min", "60+": "60+ min" } as Record<string, string>)[value] || ""
}
