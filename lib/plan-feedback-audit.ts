import { getExerciseCountRange, withinNutritionTarget, type NutritionTotals } from "@/lib/plan-optimization-rules"
import { mealNutrition, nutritionNumber, sumNutrition, visibleMealFoods, type ManualDietAdjustments, type ViewNutrition } from "@/lib/client-plan-view"

const nutrientKeys = ["calories", "protein", "carbs", "fats"] as const
const unknownTotals = (): ViewNutrition => ({ calories: null, protein: null, carbs: null, fats: null })
const round = (n: number) => Number(n.toFixed(1))
const rounded = (totals: ViewNutrition): ViewNutrition =>
  Object.fromEntries(nutrientKeys.map(k => [k, totals[k] === null ? null : round(totals[k])])) as ViewNutrition

export function selectDietForAudit(userData: any) {
  // Same precedence as the diet dashboard; never reuse a stale generation summary.
  return [userData?.dietPlan, userData?.plans?.dietPlan].find(p => Array.isArray(p?.meals) && p.meals.length > 0) ?? null
}

function manualChanges(raw: any): ManualDietAdjustments {
  return {
    addedFoods: Array.isArray(raw?.addedFoods) ? raw.addedFoods.filter((f: any) => f && typeof f === "object") : [],
    removedFoods: Array.isArray(raw?.removedFoods) ? raw.removedFoods.filter((f: any) => f && typeof f === "object") : [],
  }
}

export function hasActiveDietOverlay(plan: any, raw: any): boolean {
  const changes = manualChanges(raw)
  return changes.addedFoods.length > 0 || (Array.isArray(plan?.meals) && plan.meals.some((meal: any, index: number) =>
    Array.isArray(meal?.foods) && visibleMealFoods(meal.foods, index, changes.removedFoods).length !== meal.foods.length))
}

export function buildDietFeedbackAudit(userData: any, plan = selectDietForAudit(userData)) {
  const q = userData?.quizData ?? {}
  const changes = manualChanges(userData?.manualDietAdjustments)
  const hasMeals = Array.isArray(plan?.meals) && plan.meals.length > 0
  const meals = hasMeals ? plan.meals.map((meal: any, index: number) => {
    const foods = visibleMealFoods(meal?.foods, index, changes.removedFoods).map(({ food }) => food)
    // A legacy manual addition may have nutrients but no measured quantity;
    // report it as such. Do not invent a portion or count it twice.
    const added = changes.addedFoods.filter(item => item.mealIndex === index).map(item => ({
      ...item, quantity: "Não informada (ajuste manual)",
    }))
    return {
      name: meal?.name ?? null, time: meal?.time ?? null,
      foods: [...foods, ...added],
      actualMacros: Array.isArray(meal?.foods) && (foods.length || added.length)
        ? mealNutrition(meal, index, changes) : unknownTotals(),
    }
  }) : []
  const foodTotals = hasMeals ? sumNutrition(meals.map((meal: any) => meal.actualMacros)) : unknownTotals()
  const accepts = q.wantsSupplement || q.supplement
  const supplements = Array.isArray(plan?.supplements) ? plan.supplements : []
  const supplementConflict = (accepts === "nao" && supplements.length > 0) ||
    (accepts === "sim" && !supplements.length) || (supplements.length > 0 && accepts !== "sim")
  const supplementTotals = plan && (Array.isArray(plan.supplements) || accepts === "nao")
    ? sumNutrition(supplements) : unknownTotals()
  // Totals reflect what is actually recorded on the displayed plan, rather
  // than guessing a supplement or silently removing an incompatible one.
  // The conflict is reported separately and must be resolved before adoption.
  const actual = sumNutrition([foodTotals, supplementTotals])
  const c = userData?.scientificCalculations
  const f = userData?.finalResults
  const target: ViewNutrition = {
    calories: nutritionNumber(c?.finalCalories) ?? nutritionNumber(f?.scientificTarget),
    protein: nutritionNumber(c?.protein), carbs: nutritionNumber(c?.carbs), fats: nutritionNumber(c?.fats),
  }
  const recorded = Object.fromEntries(nutrientKeys.map(k => [k, nutritionNumber(f?.actualMacros?.[k])])) as ViewNutrition
  const matchesTargets = Object.fromEntries(nutrientKeys.map(k => [k,
    actual[k] === null || target[k] === null ? null : withinNutritionTarget(actual[k]!, target[k]!),
  ]))
  const generationMatchesCurrent = Object.fromEntries(nutrientKeys.map(k => [k,
    actual[k] === null || recorded[k] === null ? null : round(actual[k]!) === round(recorded[k]!),
  ]))
  const differencesFromTarget = Object.fromEntries(nutrientKeys.map(k => [k,
    actual[k] === null || target[k] === null ? null : round(actual[k]! - target[k]!),
  ]))
  const complete = nutrientKeys.every(k => actual[k] !== null && Number.isFinite(actual[k])) && (actual.calories ?? 0) > 0
  return {
    // Only these effective foods, not the obsolete meal summaries, go to the AI.
    dietPlan: hasMeals ? { meals: meals.map((m: any) => ({ ...m, actualMacros: rounded(m.actualMacros) })), supplements } : null,
    actualMacros: rounded(actual),
    realDietTotals: complete ? rounded(actual) as NutritionTotals : null,
    foodTotals: rounded(foodTotals), supplementTotals: rounded(supplementTotals),
    supplementAccepted: accepts ?? null, supplementConflict,
    scientificTarget: target.calories, scientificTargets: target,
    generationRecordedMacros: recorded, generationMatchesCurrent, matchesTargets, differencesFromTarget,
    hasActiveManualAdjustments: hasActiveDietOverlay(plan, userData?.manualDietAdjustments),
    generatedAt: f?.generatedAt ?? null,
    generationFlags: { valuesMatch: f?.valuesMatch ?? null, macrosMatch: f?.macrosMatch ?? null },
  }
}

export function buildWorkoutFeedbackAudit(workoutPlan: any, workoutTime: string) {
  if (!Array.isArray(workoutPlan?.days) || !workoutPlan.days.length) return null
  const range = getExerciseCountRange(workoutTime)
  const days = workoutPlan.days.map((day: any, index: number) => {
    const exercises = Array.isArray(day?.exercises) ? day.exercises : null
    const sets: number[] | null = exercises?.map((exercise: any) =>
      typeof exercise?.sets === "number" || typeof exercise?.sets === "string" && /^\d+$/.test(exercise.sets.trim())
        ? Number(exercise.sets) : NaN) ?? null
    return {
      index, name: day?.title || day?.day || null,
      exerciseCount: exercises?.length ?? null,
      withinExerciseCountRange: exercises ? exercises.length >= range.min && exercises.length <= range.max : null,
      totalSets: sets && sets.every(n => Number.isSafeInteger(n) && n > 0) ? sets.reduce((a, b) => a + b, 0) : null,
    }
  })
  return {
    prescribedExerciseRange: { min: range.min, max: range.max }, days,
    totalExercises: days.every((d: any) => d.exerciseCount !== null) ? days.reduce((n: number, d: any) => n + d.exerciseCount, 0) : null,
    totalSets: days.every((d: any) => d.totalSets !== null) ? days.reduce((n: number, d: any) => n + d.totalSets, 0) : null,
  }
}

export const ACTIONABLE_FEEDBACK_GUIDANCE = `
DIRETRIZES PARA AJUSTES APLICÁVEIS:
- Priorize clareza, pertinência e ações concretas. Não use frases como "vale avaliar com um nutricionista/treinador" como substituto de uma proposta verificável. Quando uma revisão profissional for realmente necessária (por exemplo, informação clínica, alteração de meta nutricional individual ou dados insuficientes), explique uma vez, com motivo e dados que faltam. Não repita encaminhamentos em cada item.
- Na dieta, use exclusivamente os totais recalculados em actualMacros e os totais de cada refeição. generationRecordedMacros e generationFlags descrevem somente o histórico da geração; nunca trate essa marcação como prova da dieta atual. Compare os quatro indicadores atuais com scientificTargets e informe diferenças conhecidas. Null significa desconhecido; não preencha com zero ou estimativa inventada. Se houver conflito de suplementos ou dados fora das metas, explique quais dados precisam ser conferidos antes da aplicação.
- Quando houver dados válidos e motivo para ajuste alimentar, indique a refeição de origem e destino (se pertinente), nome do alimento existente, alteração concreta de composição/porção ou alternativa de alimento compatível, e justifique seu efeito na distribuição, variedade ou praticidade. As quantidades propostas são sugestões sujeitas ao recálculo de composição e à validação no servidor, não números garantidos. Mantenha as metas diárias validadas, a suplementação registrada e o número de refeições; não prescreva novas metas, déficit/superávit ou doses de suplemento com base na foto. Nunca sugira restrições excessivas ou mudanças baseadas só na aparência.
- Na otimização de dieta, a distribuição por refeição pode mudar quando pertinente, mantendo as metas diárias. Não confunda isso com o botão de substituir uma refeição, que preserva seus macros. Só sugira alimentos que respeitem as preferências e restrições informadas.
- No treino, cite o dia, o exercício atual, séries/repetições registrados e o ajuste específico (reduzir séries, substituir, remover ou incluir), justificando com a estrutura semanal e os objetivos. Identifique quais exercícios preservar e evite recomendações conflitantes. Respeite o intervalo de exercícios por sessão informado nos dados; não trate a contagem dentro do intervalo como erro por si só. Não altere a frequência semanal nem sugira aumento de carga/volume por foto. Não transforme revisão de técnica, dor, periodização não suportada ou cardio não representável em alteração automática de exercício; coloque orientações de acompanhamento nas dicas, não na lista de mudanças aplicáveis.
- Nas listas de ajustes, inclua somente mudanças concretas que tenham evidência e possam ser preparadas como prévia; se os dados impedirem uma proposta, explique o impedimento no texto de avaliação ou dicas. Uma solicitação de revisão de meta não é autorização para aplicá-la. Não force quantidade de sugestões, não invente problemas e mantenha o plano quando for coerente. Cada alteração passa por validação e confirmação do cliente.
`
