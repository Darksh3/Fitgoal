/** Shared contract: the only durations offered by the quiz and Hal. */
export const WORKOUT_TIME_OPTIONS = {
  "15-30": "15–30 min",
  "30-45": "30–45 min",
  "45-60": "45–60 min",
  "60+": "Mais de 60 min",
} as const
export type WorkoutTimeOption = keyof typeof WORKOUT_TIME_OPTIONS
export const isWorkoutTimeOption = (value: unknown): value is WorkoutTimeOption =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(WORKOUT_TIME_OPTIONS, value)

export const normalizeTimeMessage = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
/** Temporary availability is not a persistent profile change. */
export function isTemporaryWorkoutTime(text: string): boolean {
  const s = normalizeTimeMessage(text).replace(/\b(?:a partir de hoje|de hoje em diante)\b/g, "")
  return /\b(?:hoje|amanha|temporari[oa]mente|temporari[oa]|desta vez|essa vez|nesta semana|essa semana|esta semana|so dessa vez|apenas hoje|so hoje|nos proximos dias)\b|\b(?:por|durante) (?:\d+|uma?|duas?) (?:dias?|semanas?|meses?)\b/.test(s)
}
export function isWorkoutTimeChangeRequest(text: string): boolean {
  const s = normalizeTimeMessage(text)
  if (isTemporaryWorkoutTime(s) || /\b(?:nao (?:quero|preciso|pretendo|vou)|sem (?:mudar|alterar|trocar))\b/.test(s)) return false
  const workout = /trein|academia|musculacao/.test(s)
  const time = /tempo|duracao|disponibil|trein(?:o|amento) mais (?:curto|rapido|longo)|minut|\b\d+\s*(?:min\b|h(?=\b|\d)|hora)|\b(?:meia|uma) hora\b|\b(?:15|30|45|60)\s*[-–]\s*(?:30|45|60)\b/.test(s)
  const change = /alter|mud|ajust|diminu|aument|reduz|encurt|prolong|adapt|(?:mais|menos) tempo|mais (?:curto|rapido|longo)|agora|a partir|daqui em diante|(?:so|apenas) (?:tenho|posso|consigo)|(?:tenho|terei|vou ter|consigo|posso)\b/.test(s)
  return workout && time && change
}
/** A clearly stated range is preserved. A stated maximum within a range is
 * proposed as its existing option, never silently applied. At boundaries use
 * the shorter range; unsupported/ambiguous numbers require manual selection. */
export function workoutTimeFromMessage(text: string): WorkoutTimeOption | null {
  const s = normalizeTimeMessage(text).replace(/[–—]/g, "-")
  if (isTemporaryWorkoutTime(s)) return null
  const ranges = Array.from(s.matchAll(/\b(15|30|45)\s*(?:-|a|ate)\s*(30|45|60)\b/g)).map(m => m[1] + "-" + m[2])
  if (ranges.length) {
    const option = ranges[0]
    const other = s.replace(/\b(15|30|45)\s*(?:-|a|ate)\s*(30|45|60)\b/g, "")
    return isWorkoutTimeOption(option) && ranges.length === 1 && !/\d+\s*(?:min|h\b|hora)/.test(other) ? option : null
  }
  if (/\b(?:mais de (?:60\s*(?:min|minutos?)|(?:1|uma)\s*(?:h|hora))|60\+)/.test(s)) return /\b(?:ou|entre)\b/.test(s) ? null : "60+"
  if (/\b(?:ou|entre)\b/.test(s) || /\d+\s*(?:-|a|ate)\s*\d+/.test(s)) return null
  const hours = Array.from(s.matchAll(/\b(\d+|uma|duas|meia)\s*(?:h(?:oras?)?(?=\b|\d))(?:\s*(\d{1,2})(?:\s*min(?:utos?)?)?)?/g))
  const mins = Array.from(s.matchAll(/\b(\d{1,3})\s*min(?:utos?)?\b/g))
  let minutes: number | undefined
  if (hours.length === 1) {
    const h = hours[0]
    const rest = s.replace(h[0], "")
    if (/\d+/.test(rest) || (mins.length && !h[0].includes(mins[0][0]))) return null
    minutes = (({uma:60,duas:120,meia:30} as Record<string,number>)[h[1]] ?? Number(h[1])*60) + Number(h[2] || 0)
    if (/\be meia\b/.test(rest)) minutes += 30
  } else if (!hours.length && mins.length === 1 && !/\d+/.test(s.replace(mins[0][0], ""))) minutes = Number(mins[0][1])
  else if (/^\d{1,3}$/.test(s)) minutes = Number(s)
  if (minutes === undefined || minutes < 15 || minutes > 180) return null
  return minutes <= 30 ? "15-30" : minutes <= 45 ? "30-45" : minutes <= 60 ? "45-60" : "60+"
}
export function isWorkoutTimeCancel(text: string) {
  return /^(?:cancelar?|cancele|nao|nao quero|deixa pra la|desisti|manter(?: o)? treino(?: atual)?)[.!]?$/i.test(normalizeTimeMessage(text))
}
export function parseWorkoutTimeConfirmation(value: unknown): { option: WorkoutTimeOption; confirmation: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const body = value as Record<string, unknown>
  return Object.keys(body).length === 2 && isWorkoutTimeOption(body.option) &&
    typeof body.confirmation === "string" && /^[a-f0-9]{32}$/.test(body.confirmation)
    ? { option: body.option, confirmation: body.confirmation } : null
}
