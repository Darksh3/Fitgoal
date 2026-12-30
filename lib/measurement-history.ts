// Measurement history is self-reported. Dates and numeric values are validated;
// no physiological inference or nutritional prescription is made by this module.
export const MEASUREMENT_FIELDS = ["weight", "height", "chest", "waist", "hips", "leftArm", "rightArm", "leftThigh", "rightThigh", "neck", "calf"] as const
export type MeasurementField = typeof MEASUREMENT_FIELDS[number]
export type MeasurementValues = Record<MeasurementField, string> & { date: string }
export type MeasurementRecord = MeasurementValues & { id: string }
export const MEASUREMENT_PAGE_SIZE = 50
export const MEASUREMENT_CONTEXT_LIMIT = 20

const MAX_VALUES: Record<MeasurementField, number> = {
  weight: 1000, height: 350, chest: 500, waist: 500, hips: 500,
  leftArm: 500, rightArm: 500, leftThigh: 500, rightThigh: 500, neck: 500, calf: 500,
}
const asObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
function parseNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (typeof value !== "string" || !/^\d{1,4}(?:[.,]\d{1,3})?$/.test(value.trim())) return null
  const n = Number(value.trim().replace(",", "."))
  return Number.isFinite(n) ? n : null
}

export function measurementToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now)
  const part = (type: string) => parts.find(p => p.type === type)?.value
  return `${part("year")}-${part("month")}-${part("day")}`
}

export function validMeasurementDate(value: unknown, today = measurementToday()): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-01" || value > today) return false
  const d = new Date(value + "T00:00:00Z")
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value
}
export function emptyMeasurements(date = measurementToday()): MeasurementValues {
  return { ...Object.fromEntries(MEASUREMENT_FIELDS.map(key => [key, ""])) as Record<MeasurementField, string>, date }
}
export function formatMeasurementDate(date: string): string {
  // yyyy-mm-dd is the recorded calendar day, not a UTC timestamp.
  return validMeasurementDate(date) ? date.split("-").reverse().join("/") : "Data inválida"
}
export function validMeasurementId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.length <= 128 && !id.includes("/") && id !== "." && id !== ".." && !/^__.*__$/.test(id)
}

function normalizedMeasurementValue(field: MeasurementField, raw: unknown): string {
  const n = parseNumber(raw)
  return n === null || n <= 0 || n > MAX_VALUES[field] ? "" : String(n)
}

export function validateMeasurementInput(raw: unknown, today = measurementToday()):
  { success: true; values: MeasurementValues } | { success: false; error: string } {
  const item = asObject(raw)
  if (!validMeasurementDate(item.date, today)) return { success: false, error: "Informe uma data válida, que não esteja no futuro." }
  const values = emptyMeasurements(item.date)
  for (const field of MEASUREMENT_FIELDS) {
    const v = item[field]
    if (v === undefined || v === null || (typeof v === "string" && !v.trim())) continue
    const normalized = normalizedMeasurementValue(field, v)
    if (!normalized) return { success: false, error: "Confira os valores das medidas. Use números positivos nos campos preenchidos." }
    values[field] = normalized
  }
  if (!MEASUREMENT_FIELDS.some(field => values[field])) {
    return { success: false, error: "Preencha pelo menos uma medida." }
  }
  return { success: true, values }
}

export function sanitizeMeasurementRecord(id: string, raw: unknown, today = measurementToday()): MeasurementRecord {
  const item = asObject(raw)
  const values = emptyMeasurements(validMeasurementDate(item.date, today) ? item.date : "")
  for (const field of MEASUREMENT_FIELDS) values[field] = normalizedMeasurementValue(field, item[field])
  return { id, ...values }
}

export type MeasurementTrend = {
  field: MeasurementField
  unit: "kg" | "cm"
  first: { date: string; value: number }
  latest: { date: string; value: number }
  change: number
  days: number
}
export function measurementContextFromRecords(raw: MeasurementRecord[], today = measurementToday(), fromDate?: string) {
  const eligible = raw.map(record => sanitizeMeasurementRecord(record.id, record, today))
    .filter(record => record.date && (!fromDate || record.date >= fromDate) && MEASUREMENT_FIELDS.some(field => record[field]))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MEASUREMENT_CONTEXT_LIMIT)
  // Multiple records on one day are not separate evidence of evolution.
  // Retain the first reported value per field for that day, never average it.
  const byDate = new Map<string, Partial<Record<MeasurementField, number>>>()
  for (const record of eligible) {
    const existing = byDate.get(record.date) ?? {}
    for (const field of MEASUREMENT_FIELDS) {
      if (existing[field] === undefined && record[field]) existing[field] = Number(record[field])
    }
    byDate.set(record.date, existing)
  }
  const records = Array.from(byDate, ([date, values]) => ({ date, values }))
  const trends: MeasurementTrend[] = []
  for (const field of MEASUREMENT_FIELDS) {
    const withField = records.filter(record => typeof record.values[field] === "number")
    if (withField.length < 2) continue
    const latest = withField[0], first = withField[withField.length - 1]
    const days = (Date.parse(latest.date) - Date.parse(first.date)) / 86400000
    if (days < 7) continue
    const a = first.values[field]!, b = latest.values[field]!
    trends.push({ field, unit: field === "weight" ? "kg" : "cm", first: { date: first.date, value: a },
      latest: { date: latest.date, value: b }, change: Math.round((b - a) * 1000) / 1000, days })
  }
  return { status: records.length ? "available" : "no_records", source: "Autodeclarado pelo cliente no histórico de medidas; não validado clinicamente.",
    units: { weight: "kg", allOtherFields: "cm" }, records, trends } as const
}
export type MeasurementContext = ReturnType<typeof measurementContextFromRecords> | {
  status: "unavailable"; source: "Histórico indisponível"; records: []; trends: [];
}

export function parseDeclaredBodyFat(raw: unknown): number | null {
  const n = parseNumber(raw)
  if (n === null) return null
  // The saved quiz accepts 18 or 0.18 to mean 18%.
  const pct = n > 1 ? n : n * 100
  return pct > 0 && pct <= 100 ? Math.round(pct * 100) / 100 : null
}

const boundedText = (value: unknown) => typeof value === "string" ? value.trim().slice(0, 1000) : ""
export function relevantProgressProfile(userData: unknown) {
  const data = asObject(userData), quiz = asObject(data.quizData), personal = asObject(data.personalData)
  const age = parseNumber(quiz.age)
  const profileAge = parseNumber(personal.age)
  const profileHeight = parseNumber(personal.height)
  // If a newer profile reports a minor's age, do not permit optional BF
  // display or adult-only auto-adjustment just because the quiz says adult.
  const adult = age !== null && age >= 18 && (profileAge === null || profileAge >= 18)
  return {
    adult,
    profileAge: profileAge !== null && profileAge > 0 && profileAge < 125 ? profileAge : null,
    profileHeightCm: profileHeight !== null && profileHeight > 0 && profileHeight <= 350 ? profileHeight : null,
    bodyFat: {
      source: "Campos preenchidos pelo próprio cliente em Meus dados; não confirmado por avaliação clínica ou pelas fotografias.",
      currentPercent: adult ? parseDeclaredBodyFat(quiz.currentBF) : null,
      targetPercent: adult ? parseDeclaredBodyFat(quiz.targetBF) : null,
    },
    restrictionsFromProfile: { medicalConditions: boundedText(personal.medicalConditions), allergies: boundedText(personal.allergies) },
  }
}

export const MEASUREMENT_ANALYSIS_GUIDANCE = `
HISTÓRICO DE MEDIDAS E PERFIL REGISTRADO:
- Use as medidas com data registradas pelo próprio cliente, em kg para peso e cm para as demais. A história atual tem prioridade sobre valores narrados em análises antigas; registros podem ter sido corrigidos ou excluídos.
- Cite apenas valores existentes e datas. Em comparações, use o mesmo campo e unidade em dias distintos; não conte duplicatas no mesmo dia como evolução. Tendências prontas são diferenças entre os registros mais antigo e mais recente disponíveis no recorte, não garantia de mudança corporal. Não extrapole nem invente dados ausentes.
- Se houver medidas recentes, diferencie o último peso medido pelo cliente do peso registrado no quiz que fundamentou o plano atual; não substitua silenciosamente as metas ou cálculos do plano. Sem medidas recentes, use o quiz como contexto e explicite quando necessário.
- Mudanças nas circunferências e no peso, mesmo conjuntamente, não provam ganho de massa muscular ou perda de gordura. Medidas podem variar com técnica, hidratação e outros fatores. Não derive percentual de gordura pelas circunferências, não diagnostique, não classifique o corpo e não prescreva metas de gordura.
- Idade e altura declaradas em Meus dados, quando presentes, contextualizam a avaliação; divergências com o quiz pedem confirmação. Não as confunda com medições datadas.
- BF atual e BF meta em Meus dados são informações declaradas pelo cliente, não estimativas visuais. Uma meta declarada é informação para avaliar/solicitar revisão, não recomendação, comprovação ou autorização para mudar calorias, macros ou metas corporais.
- Considere condições de saúde e alergias declaradas tanto no quiz quanto em Meus dados; se contraditórias ou incompletas, solicite confirmação e não ignore uma restrição registrada.
- Se o histórico estiver vazio ou indisponível, siga com os demais dados e reconheça a limitação; nunca invente progresso. Propostas de revisão devem respeitar as validações do servidor, não somente aparência, peso, medidas ou prazo.
`
