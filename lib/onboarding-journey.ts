// Visual planning only; dates are conditional planning scenarios, never predicted body composition or a calorie prescription.
export const REVIEW_INTERVAL_DAYS = 28

export function parseJourneyWeight(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null
  if (typeof value === "string" && !/^\d+(?:[.,]\d+)?$/.test(value.trim())) return null
  const n = Number(typeof value === "string" ? value.trim().replace(",", ".") : value)
  return Number.isFinite(n) && n > 0 && n <= 500 ? n : null
}

// Original S-curve, transformed to the actual weight endpoints instead of fixed coordinates.
// The curve is an illustration of goal direction, not a time-series forecast.
const GRAPH = { left: 40, right: 330, top: 38, bottom: 166 } as const

export function weightGoalChart(current: unknown, target: unknown) {
  const start = parseJourneyWeight(current)
  const goal = parseJourneyWeight(target)
  if (start === null || goal === null) return null
  const low = Math.min(start, goal)
  const high = Math.max(start, goal)
  const padding = Math.max((high - low) * .12, .5)
  const rawStep = (high - low + 2 * padding) / 4
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  const step = [1, 2, 2.5, 5, 10].map(n => n * magnitude).find(n => n >= rawStep) ?? rawStep
  const min = Math.max(0, Math.floor((low - padding) / step) * step)
  const max = Math.ceil((high + padding) / step) * step
  const y = (value: number) => GRAPH.top + (max - value) / (max - min) * (GRAPH.bottom - GRAPH.top)
  const startY = y(start)
  const goalY = y(goal)
  const point = (x: number, originalY: number) => {
    const tx = GRAPH.left + (x - 10) / 400 * (GRAPH.right - GRAPH.left)
    const ty = startY + (198 - originalY) / 200 * (goalY - startY)
    return `${tx.toFixed(2)} ${ty.toFixed(2)}`
  }
  // Preserve the four cubic segments of the original quiz chart and reflect
  // them automatically when start is above the goal.
  const curve = `M ${point(10,198)} C ${point(50,193)}, ${point(80,175)}, ${point(115,155)} C ${point(160,130)}, ${point(195,105)}, ${point(240,80)} C ${point(285,55)}, ${point(315,35)}, ${point(355,18)} C ${point(380,5)}, ${point(395,0)}, ${point(410,-2)}`
  const area = `${curve} L ${GRAPH.right} ${GRAPH.bottom} L ${GRAPH.left} ${GRAPH.bottom} Z`
  const tickCount = Math.round((max - min) / step)
  const ticks = Array.from({length: tickCount + 1}, (_, i) => {
    const weight = Number((max - i * step).toFixed(8))
    return { weight, y: y(weight) }
  })
  return { start, goal, startY, goalY, equal: start === goal, min, max, ticks, curve, area }
}

function formatChartWeight(weight: number) {
  return weight.toLocaleString("pt-BR", {maximumFractionDigits: 2})
}

// All content below is generated from validated numbers and constant labels.
// Each SVG is rendered in its own image, keeping gradient IDs isolated.
export function goalCurveSvg(current: unknown, target: unknown, estimatedDate?: Date): string | null {
  const chart = weightGoalChart(current, target)
  if (!chart) return null
  const label = formatChartWeight(chart.goal) + " kg"
  const endLabel = estimatedDate && Number.isFinite(estimatedDate.getTime()) ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" }).format(estimatedDate) : "Meta informada"
  const bubbleWidth = Math.max(70, label.length * 7.5 + 16)
  const bubbleX = GRAPH.right - bubbleWidth - 15
  const bubbleY = Math.max(2, chart.goalY - 46 - (chart.start > chart.goal ? 24 : 0))
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 358 208" font-family="system-ui, -apple-system, sans-serif">
    <defs>
      <linearGradient id="curve" x1="40" y1="0" x2="330" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#f97316"/><stop offset="28%" stop-color="#fbbf24"/><stop offset="55%" stop-color="#b5f23d"/><stop offset="78%" stop-color="#4ade80"/><stop offset="100%" stop-color="#22d3ee"/>
      </linearGradient>
      <linearGradient id="area" x1="0" x2="0" y1="38" y2="166" gradientUnits="userSpaceOnUse"><stop stop-color="#b5f23d" stop-opacity=".15"/><stop offset="100%" stop-color="#b5f23d" stop-opacity="0"/></linearGradient>
      <filter id="glow" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="2.6"/></filter>
    </defs>
    ${chart.ticks.map(({weight,y})=>`<line x1="40" x2="342" y1="${y}" y2="${y}" stroke="#344151" stroke-opacity=".65" stroke-width=".8"/><text x="31" y="${y+3.6}" fill="#aab7c8" font-size="10" text-anchor="end">${formatChartWeight(weight)}</text>`).join("")}
    <text x="8" y="11" fill="#9aa9bc" font-size="9">kg</text>
    <path d="${chart.area}" fill="url(#area)"/>
    <line x1="40" x2="342" y1="${chart.goalY}" y2="${chart.goalY}" stroke="#22d3ee" stroke-width=".8" stroke-dasharray="3 5" opacity=".35"/>
    <path d="${chart.curve}" stroke="url(#curve)" stroke-width="6" fill="none" opacity=".3" filter="url(#glow)" stroke-linecap="round"/>
    <path d="${chart.curve}" stroke="url(#curve)" stroke-width="3.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="40" cy="${chart.startY}" r="7" fill="#f97316" opacity=".15"/><circle cx="40" cy="${chart.startY}" r="4" fill="#fbbf24" stroke="#121b27" stroke-width="1.6"/>
    <circle cx="330" cy="${chart.goalY}" r="9" fill="#22d3ee" opacity=".16"/><circle cx="330" cy="${chart.goalY}" r="5" fill="#f1ffff" stroke="#22d3ee" stroke-width="1.5"/>
    <rect x="${bubbleX}" y="${bubbleY}" width="${bubbleWidth}" height="37" rx="8" fill="#263442" stroke="#40576a"/>
    <text x="${bubbleX + bubbleWidth / 2}" y="${bubbleY+13}" fill="#aab7c8" font-size="9" text-anchor="middle">Meta</text>
    <text x="${bubbleX + bubbleWidth / 2}" y="${bubbleY+28}" fill="#f4f6fa" font-size="13" font-weight="700" text-anchor="middle">${label}</text>
    <line x1="40" y1="177" x2="342" y2="177" stroke="#344151"/>
    <text x="40" y="192" font-size="10" fill="#aab7c8">Hoje</text>
    <text x="184" y="192" text-anchor="middle" font-size="10" fill="#aab7c8">Trajeto ilustrativo</text>
    <text x="342" y="192" text-anchor="end" font-size="10" fill="#aab7c8">${endLabel}</text>
  </svg>`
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


// A conservative planning scenario for approaching a weight reference. It is
// independent of calorie targets and must not be interpreted as the expected
// speed of fat loss or muscle gain. Recomposition has no reliable weight
// trajectory; the date there is explicitly an evaluation horizon.
export function goalPlanningScenario(input: {
  current: unknown; target: unknown; direction: string; age: unknown; height: unknown
  experience?: unknown; weightUnit?: unknown
}, now = new Date()) {
  const current = parseJourneyWeight(input.current), target = parseJourneyWeight(input.target)
  const age = Number(input.age), rawHeight = parseJourneyWeight(input.height)
  if (current === null || target === null || !rawHeight || !Number.isFinite(age) || age < 18 || age > 80 ||
      !Number.isFinite(now.getTime()) || (input.weightUnit && input.weightUnit !== "kg")) return null
  const meters = rawHeight > 3 ? rawHeight / 100 : rawHeight
  if (meters < 1.2 || meters > 2.2) return null
  const initialBMI = current / (meters * meters), targetBMI = target / (meters * meters)
  if (initialBMI < 18.5 || initialBMI >= 40 || targetBMI < 18.5 || targetBMI >= 40 ||
      Math.abs(target - current) / current > .20) return null
  const recomposition = input.direction === "Recomposição corporal"
  const gain = input.direction === "Ganho muscular" && target > current
  const reduction = input.direction === "Redução de gordura" && target < current
  if (!recomposition && !gain && !reduction) return null
  const advanced = /advanced|avan[cç]ad/i.test(String(input.experience ?? ""))
  const weightGap = Math.abs(target-current)
  // Scenarios intentionally slower for muscle-focused change and advanced users;
  // no rate is shown or used to prescribe intake or exercise.
  const scenarioRate = current * (reduction ? .004 : advanced ? .0015 : .0025)
  const weeks = Math.max(recomposition ? 16 : 8, Math.ceil(weightGap * .8 / scenarioRate))
  if (weeks > 104) return null
  const parts = new Intl.DateTimeFormat("en-CA", {timeZone: "America/Sao_Paulo", year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now)
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value)
  const date = new Date(Date.UTC(get("year"),get("month")-1,get("day")+weeks*7,12))
  const label = new Intl.DateTimeFormat("pt-BR", {timeZone:"America/Sao_Paulo",day:"2-digit",month:"long",year:"numeric"}).format(date)
  return {date, label, kind: recomposition ? "recomposition" as const : "weight" as const}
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
