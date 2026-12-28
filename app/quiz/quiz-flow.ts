// Canonical quiz IDs are stable for analytics; grouped screens use their first ID.
export const QUIZ_FLOW_VERSION = "premium-v1" as const
export const QUIZ_CANONICAL_TOTAL = 30
export const QUIZ_VISIBLE_STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 15, 16, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 30] as const

export function getQuizSteps(allergies: string): number[] {
  return QUIZ_VISIBLE_STEPS.filter((step) => step !== 26 || allergies !== "nao")
}

export function getAdjacentQuizStep(step: number, allergies: string, direction: 1 | -1): number {
  const steps = getQuizSteps(allergies)
  const index = steps.indexOf(step)
  if (index === -1) return step
  return steps[index + direction] ?? step
}

export function getQuizPhase(step: number): string {
  if (step <= 6) return "Perfil e objetivos"
  if (step <= 10) return "Hábitos"
  if (step === 11) return "Suas medidas"
  if (step <= 23) return "Treino e rotina"
  if (step <= 27) return "Alimentação"
  return "Seu acesso"
}

export function getQuizAgeBand(age: number): string | undefined {
  if (!Number.isFinite(age) || age < 18) return undefined
  if (age < 25) return "18–24"
  if (age < 35) return "25–34"
  if (age < 45) return "35–44"
  if (age < 55) return "45–54"
  return "55+"
}
