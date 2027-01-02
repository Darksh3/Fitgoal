// Planning preferences are separate from the prescribed plan.
export const WEEKDAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"] as const
// The quiz stores the user's actual weekday selection, Monday=0 through Sunday=6.
// The two historical frequency fields remain unchanged and do NOT imply weekdays.
export function quizTrainingWeekdays(quiz: unknown): number[] | null {
  if (!quiz || typeof quiz !== "object" || Array.isArray(quiz)) return null
  const {trainingWeekdays, trainingDays, trainingDaysPerWeek} = quiz as Record<string, unknown>
  if (!Array.isArray(trainingWeekdays) || trainingWeekdays.length < 1 || trainingWeekdays.length > 7 ||
      Array.from(trainingWeekdays).some(day => typeof day !== "number" || !Number.isInteger(day) || day < 0 || day > 6) ||
      new Set(trainingWeekdays).size !== trainingWeekdays.length) return null
  const counts = [trainingDays, trainingDaysPerWeek].filter(value => value !== undefined && value !== null)
  // A count must exist and agree with the explicitly selected days. Never
  // turn an old frequency-only record, a malformed count, or a mismatch into a schedule.
  if (!counts.length || counts.some(value => (typeof value !== "number" && typeof value !== "string") ||
      !/^[1-7]$/.test(String(value)) || Number(value) !== trainingWeekdays.length)) return null
  return [...trainingWeekdays].sort((a,b) => a-b)
}

export type WeekSlots = (string | null)[]
export type WorkoutWeek = { version: 1; slots: WeekSlots }
export type WorkoutDayView = { day?: string; title?: string; focus?: string; duration?: string; exercises?: readonly { name?: string; sets?: string; reps?: string; rest?: string; description?: string }[] }

function clean(value: unknown) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR") : ""
}

export function workoutDayOptions(days: readonly WorkoutDayView[]) {
  const occurrences = new Map<string, number>()
  return days.map((day, index) => {
    const base = JSON.stringify([clean(day.day), clean(day.title), clean(day.focus)])
    const occurrence = (occurrences.get(base) ?? 0) + 1
    occurrences.set(base, occurrence)
    const title = (typeof day.title === "string" && day.title.trim()) || (typeof day.day === "string" && day.day.trim()) || `Ficha ${index + 1}`
    const focus = typeof day.focus === "string" ? day.focus.trim() : ""
    return { key: JSON.stringify([base, occurrence]), index, title, focus: focus && clean(focus) !== clean(title) ? focus : "", day }
  })
}
export function emptyWeek(): WeekSlots { return Array.from({length: 7}, () => null) }

export function validWeek(value: unknown, days: readonly WorkoutDayView[]): WorkoutWeek | null {
  if (!value || typeof value !== "object" || !Array.isArray(days) || !days.length || days.length > 7 || Array.from(days).some(day => !day || typeof day !== "object" || Array.isArray(day))) return null
  const {version, slots} = value as Partial<WorkoutWeek>
  if (version !== 1 || !Array.isArray(slots) || slots.length !== 7) return null
  const expected = new Set(workoutDayOptions(days).map(item => item.key))
  const selected = slots.filter(slot => slot !== null)
  if (selected.length !== expected.size || new Set(selected).size !== expected.size ||
      selected.some(slot => typeof slot !== "string" || !expected.has(slot))) return null
  return {version: 1, slots: [...slots]}
}

/** Initial schedule only, published atomically with the validated workout.
 * Existing records, valid or stale, are never overwritten by generation. */
export function initialWorkoutWeek(existing: unknown, quiz: unknown, days: readonly WorkoutDayView[]): WorkoutWeek | null {
  if (existing !== null && existing !== undefined) return null
  const weekdays = quizTrainingWeekdays(quiz)
  if (!weekdays || !Array.isArray(days) || days.length !== weekdays.length ||
      Array.from(days).some(day => !day || typeof day !== "object" || Array.isArray(day))) return null
  const slots = emptyWeek()
  const options = workoutDayOptions(days)
  // Preserve generated ficha order; calendar dates are user-selected preferences.
  weekdays.forEach((weekday, index) => { slots[weekday] = options[index].key })
  return validWeek({version: 1, slots}, days)
}

/** An explicit invalid/mismatched quiz selection is different from a legacy
 * quiz without weekdays. Existing and stale manual weeks are handled by validWeek. */
export function workoutQuizWeekMismatch(existing: unknown, quiz: unknown, days: readonly WorkoutDayView[]): boolean {
  if ((existing !== null && existing !== undefined) || !quiz || typeof quiz !== "object" || !days.length ||
      !Object.prototype.hasOwnProperty.call(quiz, "trainingWeekdays")) return false
  const selected = quizTrainingWeekdays(quiz)
  return !selected || selected.length !== days.length
}

// Moving an already assigned ficha swaps the two days; no ficha is duplicated.
export function assignWeekSlot(slots: WeekSlots, weekday: number, key: string | null): WeekSlots {
  if (weekday < 0 || weekday > 6 || !Number.isInteger(weekday) || slots.length !== 7) return [...slots]
  const next = [...slots]
  if (key !== null) {
    const previous = slots.indexOf(key)
    if (previous !== -1 && previous !== weekday) next[previous] = slots[weekday]
  }
  next[weekday] = key
  return next
}
export function localDay(date = new Date()) {
  const day = (date.getDay() + 6) % 7
  const key = [date.getFullYear(), String(date.getMonth() + 1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-")
  return { day, key }
}
export function todayWorkout(days: readonly WorkoutDayView[], week: unknown, weekday: number) {
  const schedule = validWeek(week, days)
  if (!schedule) return {status: "unconfigured" as const}
  const key = schedule.slots[weekday]
  if (!key) return {status: "rest" as const}
  const option = workoutDayOptions(days).find(item => item.key === key)
  return option ? {status: "training" as const, option} : {status: "unconfigured" as const}
}

export function exerciseCheckKey(dayKey: string, exercise: NonNullable<WorkoutDayView["exercises"]>[number], index: number) {
  // Changing the prescribed exercise or dosage invalidates its previous check.
  return JSON.stringify([dayKey,index,clean(exercise.name),clean(exercise.sets),clean(exercise.reps),clean(exercise.rest)])
}
