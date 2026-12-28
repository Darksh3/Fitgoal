import { getExerciseCountRange, countWorkoutExercises, workoutExerciseKind, parseTreadmillMinutes, WORKOUT_COMPLEMENT_GUIDANCE, withinNutritionTarget, NUTRITION_TARGET_TOLERANCE, DIET_FEEDBACK_TOLERANCE, MEAL_COMPOSITION_GUIDANCE, mealCulinaryErrors, hasValidFoodQuantity, type NutritionTotals } from "@/lib/plan-optimization-rules"
import { verifiedDietFeedbackReceipt, dietPlanDigest } from "@/lib/diet-feedback-receipt"
import { getNutritionGoalMode } from "@/lib/calorieCalculator"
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

export function effectiveDietForRepair(plan: any, raw: any) {
  if (!hasActiveDietOverlay(plan, raw)) return plan
  const changes = manualChanges(raw)
  return { ...plan, meals: plan.meals.map((meal: any, index: number) => ({
    ...meal,
    foods: [
      ...visibleMealFoods(meal.foods, index, changes.removedFoods).map(({food}) => food),
      ...changes.addedFoods.filter(item => item.mealIndex === index).map(item => {
        const { mealIndex, ...food } = item as typeof item & { quantity?: string }
        return hasValidFoodQuantity(food.name, food.quantity)
          ? food : { ...food, quantity: "Não informada (ajuste manual)", __unmeasuredManual: true }
      }),
    ],
  })) }
}

export function buildDietFeedbackAudit(userData: any, plan = selectDietForAudit(userData), uid?: string) {
  const q = userData?.quizData ?? {}
  const changes = manualChanges(userData?.manualDietAdjustments)
  const hasMeals = Array.isArray(plan?.meals) && plan.meals.length > 0
  const meals = hasMeals ? plan.meals.map((meal: any, index: number) => {
    const foods = visibleMealFoods(meal?.foods, index, changes.removedFoods).map(({ food }) => food)
    // A legacy manual addition may have nutrients but no measured quantity;
    // report it as such. Do not invent a portion or count it twice.
    const added = changes.addedFoods.filter(item => item.mealIndex === index).map(item => ({
      ...item, quantity: (item as typeof item & {quantity?: string}).quantity ?? "Não informada (ajuste manual)",
    }))
    return {
      name: meal?.name ?? null, time: meal?.time ?? null,
      foods: [...foods, ...added],
      actualMacros: Array.isArray(meal?.foods)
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
  const receipt = verifiedDietFeedbackReceipt(uid, f?.optimizationReceipt, target, f?.actualMacros)
  const tolerance = receipt?.planHash === dietPlanDigest(plan) && !hasActiveDietOverlay(plan,userData?.manualDietAdjustments)
    ? DIET_FEEDBACK_TOLERANCE : NUTRITION_TARGET_TOLERANCE
  const matchesTargets = Object.fromEntries(nutrientKeys.map(k => [k,
    actual[k] === null || target[k] === null ? null : withinNutritionTarget(actual[k]!, target[k]!, tolerance),
  ]))
  const generationMatchesCurrent = Object.fromEntries(nutrientKeys.map(k => [k,
    actual[k] === null || recorded[k] === null ? null : round(actual[k]!) === round(recorded[k]!),
  ]))
  const differencesFromTarget = Object.fromEntries(nutrientKeys.map(k => [k,
    actual[k] === null || target[k] === null ? null : round(actual[k]! - target[k]!),
  ]))
  // The model interprets the comparison, but does not perform the arithmetic.
  const differencesFromTargetPercent = Object.fromEntries(nutrientKeys.map(k => [k,
    actual[k] === null || target[k] === null || target[k]! <= 0 ? null : round(100 * (actual[k]! - target[k]!) / target[k]!),
  ])) as ViewNutrition
  const matchesFeedbackTargets = Object.fromEntries(nutrientKeys.map(k => [k,
    actual[k] === null || target[k] === null ? null : withinNutritionTarget(actual[k]!, target[k]!, DIET_FEEDBACK_TOLERANCE),
  ]))
  const labels = {calories:"Calorias",protein:"Proteínas",carbs:"Carboidratos",fats:"Gorduras"}
  const format = (value: number) => value.toLocaleString("pt-BR",{maximumFractionDigits:1})
  const comparisonSummary = nutrientKeys.map(k => {
    const a = actual[k], t = target[k], delta = differencesFromTargetPercent[k]
    if (a === null || t === null) return `${labels[k]}: sem dados suficientes`
    const unit = k === "calories" ? "kcal" : "g"
    return `${labels[k]}: ${format(a)} de ${format(t)} ${unit}${delta === null ? "" : ` (${delta > 0 ? "+" : ""}${format(delta)}%)`}`
  }).join("; ") + "."
  const complete = nutrientKeys.every(k => actual[k] !== null && Number.isFinite(actual[k])) && hasMeals
  return {
    // Only these effective foods, not the obsolete meal summaries, go to the AI.
    dietPlan: hasMeals ? { meals: meals.map((m: any) => ({ ...m, actualMacros: rounded(m.actualMacros) })), supplements } : null,
    actualMacros: rounded(actual),
    realDietTotals: complete ? rounded(actual) as NutritionTotals : null,
    foodTotals: rounded(foodTotals), supplementTotals: rounded(supplementTotals),
    supplementAccepted: accepts ?? null, supplementConflict,
    scientificTarget: target.calories, scientificTargets: target,
    generationRecordedMacros: recorded, generationMatchesCurrent, matchesTargets, differencesFromTarget, differencesFromTargetPercent, matchesFeedbackTargets, comparisonSummary,
    targetTolerancePercent:tolerance*100, feedbackOptimizationTolerancePercent:DIET_FEEDBACK_TOLERANCE*100,
    hasActiveManualAdjustments: hasActiveDietOverlay(plan, userData?.manualDietAdjustments),
    emptyMeals: meals.filter((m: any) => m.foods.length === 0).map((m: any) => m.name),
    culinaryIssues: meals.flatMap((m: any) => mealCulinaryErrors(m)),
    generatedAt: f?.generatedAt ?? null,
    generationFlags: { valuesMatch: f?.valuesMatch ?? null, macrosMatch: f?.macrosMatch ?? null },
  }
}

// Preserve the factual comparison even when the model misses an edited meal.
export function dietRepairFeedback(audit: ReturnType<typeof buildDietFeedbackAudit>): string | null {
  if (!audit.realDietTotals || audit.supplementConflict ||
      nutrientKeys.some(k => audit.scientificTargets[k] === null)) return null
  if (!audit.emptyMeals.length && !audit.culinaryIssues.length &&
      !Object.values(audit.matchesFeedbackTargets).includes(false)) return null
  return [
    "Reorganizar a dieta atual a partir das porções realmente registradas (incluindo edições manuais), nunca dos totais antigos da geração.",
    audit.comparisonSummary,
    audit.emptyMeals.length ? `Recompor as refeições vazias: ${audit.emptyMeals.join(", ")}; usar alimentos compatíveis com o horário e as preferências.` : "",
    ...audit.culinaryIssues,
    "Recalcular o dia e conferir o saldo de macros e a pertinência antes da confirmação; uma divergência causada por edição não justifica por si só alterar a meta.",
  ].filter(Boolean).join(" ").slice(0, 1800)
}

// A change to the goal during recovery must be supported independently of the
// missing food. Compare recorded measurements, not visual estimates.
export function hasRecordedEvolution(quiz: any, previous: any, assessedAt: number): boolean {
  const weight = Number(quiz?.currentWeight ?? quiz?.weight)
  const before = Number(previous?.recordedWeight?.value)
  const unit = quiz?.weightUnit
  const date = previous?.date?.toDate?.() ?? previous?.date
  const timestamp = date instanceof Date ? date.getTime() : typeof date === "string" ? Date.parse(date) : NaN
  return ["kg", "lbs", "lb"].includes(unit) && unit === previous?.recordedWeight?.unit &&
    Number.isFinite(weight) && weight > 0 && Number.isFinite(before) && before > 0 &&
    weight !== before && Number.isFinite(timestamp) && assessedAt - timestamp >= 7 * 86400000
}

// This is an uncalibrated visual hypothesis from a general-purpose model, not
// a measurement, clinical interval, goal, or input to the calorie calculator.
export function canShowVisualBodyFat(quiz: any, photos: any[]): boolean {
  const age = Number(quiz?.age)
  if (!Number.isFinite(age) || age < 18 || !Array.isArray(quiz?.healthConditions) ||
      quiz.healthConditions.some((v: unknown) => typeof v !== "string" || v.trim())) return false
  const angles = new Set(photos.map(p => p?.photoType))
  return angles.has("front") && (angles.has("side-left") || angles.has("side-right") || angles.has("back"))
}

export function parseVisualBodyFatRange(raw: unknown, quiz: any, photos: any[]): {min:number;max:number} | null {
  if (!canShowVisualBodyFat(quiz, photos) || !raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const {min,max} = raw as {min:unknown;max:unknown}
  // Coarse ranges only, deliberately not interpreted as confidence intervals.
  if (typeof min !== "number" || typeof max !== "number" ||
      !Number.isInteger(min) || !Number.isInteger(max) || min % 5 || max % 5 ||
      min < 5 || max > 60 || max-min < 10 || max-min > 25) return null
  return {min,max}
}

export function buildWorkoutFeedbackAudit(workoutPlan: any, workoutTime: string) {
  if (!Array.isArray(workoutPlan?.days) || !workoutPlan.days.length) return null
  const range = getExerciseCountRange(workoutTime)
  const days = workoutPlan.days.map((day: any, index: number) => {
    const exercises = Array.isArray(day?.exercises) ? day.exercises : null
    const counts = exercises ? countWorkoutExercises(exercises) : null
    const sets: number[] | null = exercises?.filter((exercise: any) => workoutExerciseKind(exercise) !== "treadmill").map((exercise: any) =>
      typeof exercise?.sets === "number" || typeof exercise?.sets === "string" && /^\d+$/.test(exercise.sets.trim())
        ? Number(exercise.sets) : NaN) ?? null
    const treadmillTimes = exercises?.filter((exercise: any) => workoutExerciseKind(exercise) === "treadmill").map((exercise: any) => parseTreadmillMinutes(exercise.reps)) ?? null
    return {
      index, name: day?.title || day?.day || null,
      exerciseCount: exercises?.length ?? null,
      principalExerciseCount: counts?.principal ?? null, coreExerciseCount: counts?.core ?? null, treadmillCount: counts?.treadmill ?? null,
      treadmillMinutes: treadmillTimes && treadmillTimes.every((n: number | null) => n !== null) ? treadmillTimes.reduce((a: number, b: number | null) => a + (b ?? 0), 0) : null,
      withinExerciseCountRange: counts ? counts.principal >= range.min && counts.principal <= range.max : null,
      totalSets: sets && sets.every(n => Number.isSafeInteger(n) && n > 0) ? sets.reduce((a, b) => a + b, 0) : null,
    }
  })
  return {
    prescribedExerciseRange: { min: range.min, max: range.max }, rangeAppliesTo: "principal", days,
    totalExercises: days.every((d: any) => d.exerciseCount !== null) ? days.reduce((n: number, d: any) => n + d.exerciseCount, 0) : null,
    totalSets: days.every((d: any) => d.totalSets !== null) ? days.reduce((n: number, d: any) => n + d.totalSets, 0) : null,
  }
}

export type NutritionPhase = "recomposicao" | "cutting" | "bulking" | "manter" | "dados_insuficientes"
export type NutritionStrategy = {
  phase: NutritionPhase
  rationale: string
  monitoring: string
  macroTargets: NutritionTotals | null
  macroRationale: string | null
  weightGoalReview?: {recommended:true; rationale:string; discussion:string}
}
const phases: NutritionPhase[] = ["recomposicao", "cutting", "bulking", "manter", "dados_insuficientes"]
const boundedText = (v: unknown, limit: number) => typeof v === "string" && v.trim().length >= 12 && v.length <= limit ? v.trim() : null

export function parseNutritionStrategy(raw: any): NutritionStrategy | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !phases.includes(raw.phase)) return null
  const rationale = boundedText(raw.rationale, 1200)
  const monitoring = boundedText(raw.monitoring, 800)
  if (!rationale || !monitoring) return null
  const t = raw.macroTargets
  const valid = raw.phase === "recomposicao" && t && typeof t === "object" && !Array.isArray(t) &&
    nutrientKeys.every(k => typeof t[k] === "number" && Number.isFinite(t[k]) && t[k] > 0)
  const macroRationale = boundedText(raw.macroRationale, 1000)
  const w=raw.weightGoalReview
  const weightRationale=w && boundedText(w.rationale,1000)
  const discussion=w && boundedText(w.discussion,800)
  const weightGoalReview=w?.recommended===true&&weightRationale&&discussion ? {rationale:weightRationale,discussion} : null
  return {
    phase: raw.phase, rationale, monitoring,
    macroTargets: valid && macroRationale ? Object.fromEntries(nutrientKeys.map(k => [k, t[k]])) as NutritionTotals : null,
    macroRationale: valid ? macroRationale : null,
    ...(weightGoalReview ? {weightGoalReview:{recommended:true as const,...weightGoalReview}} : {}),
  }
}

export function activeReviewedPhase(userData: any): NutritionPhase | null {
  const active = userData?.nutritionPhaseStrategy
  const c = userData?.scientificCalculations
  if (!active || !["cutting", "bulking", "recomposicao"].includes(active.phase) || !c ||
      c.targetSource !== "nutrition-professional-review" || !active.target ||
      !nutrientKeys.every(k => typeof active.target[k] === "number" &&
        active.target[k] === (k === "calories" ? c.finalCalories : c[k]))) return null
  return active.phase
}

export function needsPhaseReview(strategy: NutritionStrategy | null, quiz: any, userData?: any): boolean {
  const active = activeReviewedPhase(userData)
  if (active && strategy?.phase === active) return false
  if (active && strategy && ["cutting", "bulking", "recomposicao"].includes(strategy.phase)) return true
  const current = getNutritionGoalMode(quiz)
  return strategy?.phase === "cutting" ? current !== "perda-de-peso" :
    strategy?.phase === "bulking" ? current !== "ganho-de-massa" :
    strategy?.phase === "recomposicao" ? current !== "recomposicao" : false
}

// Only an energy-neutral, bounded adjustment in an existing adult recomposition
// plan is eligible for direct confirmation. This is a conservative product
// guard, not a clinical prescription. Adult AMDR: National Academies DRIs,
// https://www.ncbi.nlm.nih.gov/sites/books/NBK545442/ (carbs 45–65%, fat 20–35%, protein 10–35%).
export function validateRecompositionMacroTarget(strategy: NutritionStrategy | null, quiz: any, c: any): NutritionTotals | null {
  const t = strategy?.macroTargets
  if (strategy?.phase !== "recomposicao" || !t || !strategy.macroRationale ||
      getNutritionGoalMode(quiz) !== "recomposicao" ||
      !Number.isFinite(Number(quiz?.age)) || Number(quiz.age) < 18 ||
      !Array.isArray(quiz.healthConditions) || quiz.healthConditions.some((v: unknown) => typeof v !== "string" || v.trim()) ||
      quiz.allergies !== "nao" || (Array.isArray(quiz.dietaryRestrictions) ? quiz.dietaryRestrictions.length : quiz.dietaryRestrictions) ||
      !c || ["nutrition-professional-review","recomposition-macro-adjustment"].includes(c.targetSource) || typeof c.finalCalories !== "number" || t.calories !== c.finalCalories) return null
  const keys = ["protein", "carbs", "fats"] as const
  if (keys.some(k => typeof c[k] !== "number" || !Number.isFinite(c[k]) || c[k] <= 0 ||
      !withinNutritionTarget(t[k], c[k], DIET_FEEDBACK_TOLERANCE)) || keys.every(k => t[k] === c[k])) return null
  const energy = (v: any) => 4 * v.protein + 4 * v.carbs + 9 * v.fats
  // Preserve macro-derived energy as well as the declared calorie target,
  // allowing only minor rounding (one gram of carbohydrate equivalent).
  const e = energy(t)
  if (Math.abs(e - energy(c)) > 4 || Math.abs(e - t.calories) > t.calories * .02) return null
  const p = 4*t.protein/e, carbs = 4*t.carbs/e, fat = 9*t.fats/e
  if (p < .10 || p > .35 || carbs < .45 || carbs > .65 || fat < .20 || fat > .35) return null
  return t
}

export function nutritionStrategyPrompt(quiz: any, c: any): string {
  return `
ESTRATÉGIA NUTRICIONAL E OBJETIVO DE LONGO PRAZO:
- Modo do quiz: ${getNutritionGoalMode(quiz)}; fase registrada: ${quiz?.phase ?? "não definida"}. Ganhar massa e perder gordura juntos corresponde à recomposição quando não há fase explícita. Se activeReviewedNutritionStrategy estiver informado, ele descreve a fase revisada que está vigente; não confunda essa fase temporária com o objetivo original do quiz. Não trate a meta de peso/prazo como autorização para um déficit ou superávit agressivo.
- Avalie se faz sentido manter a estratégia, continuar recomposição, ou discutir uma fase temporária de foco em ganho de massa (bulking) ou perda de gordura (cutting). Use objetivos, rotina, histórico documentado de evolução, resposta ao treino e plano atual; não decida por aparência, estimativa de gordura em foto, biotipo ou prazo isolado. Se faltam dados de evolução ou segurança, explicite isso e prefira manter ou "dados_insuficientes". Não defina déficit/superávit, peso a perder/ganhar, prazo rígido ou nova meta calórica pela fotografia. A eventual fase diferente é proposta para revisão, não ordem automática. Preserve o objetivo de longo prazo e critérios de acompanhamento.
- Para recomposição já em curso, se houver uma razão concreta sustentada pelos dados não visuais do plano/quiz para alterar as metas de macros, pode propor macroTargets contendo calories, protein, carbs, fats. As calorias devem permanecer exatamente as registradas; cada macro pode variar até 8% da meta registrada, com energia dos macros preservada, valores compatíveis com faixas gerais adultas e suplementação inalterada. Isso não é uma licença para mudar metas para encaixar uma dieta que falhou. Não sugira ajuste se não houver motivo, se houver contraindicação, menor de idade, alergia/restrição desconhecida ou meta/consumo desconhecido. Se o plano foi editado, separe a recuperação da dieta da revisão de metas: a diferença causada por remover alimentos não é evidência de necessidade de mudar a meta; somente uma evolução documentada, independente da foto e das edições, pode justificar redistribuição simultânea de macros. Se ajuste maior ou nova energia for necessário, solicite revisão. A decisão efetiva é feita pelo servidor e exige prévia e confirmação do usuário.
- Metas registradas neste momento (pode haver dados ausentes): ${JSON.stringify({calories:c?.finalCalories??null,protein:c?.protein??null,carbs:c?.carbs??null,fats:c?.fats??null})}.
- Examine a meta de peso e o prazo registrados à luz do objetivo de longo prazo, medidas ou evolução autodeclarada, rotina, adesão e histórico; uma recomposição pode justificar discutir a meta em vez de perseguir um prazo rígido. Se houver conflito concreto respaldado por dados não visuais, use weightGoalReview: {"recommended":true,"rationale":"por que vale reavaliar a meta registrada, com evidências e incertezas","discussion":"o que discutir na revisão e quais indicadores acompanhar"}. Não proponha números de peso, ritmo de perda/ganho, prazo ou metas calóricas novos, não faça recomendação por aparência nem trate peso como medida de qualidade do físico. Se faltarem dados para saber, indique as informações necessárias; retorne null se não houver motivo.
- Adicione apenas o metadado nutritionStrategy, separado das listas de ajustes: {"phase":"recomposicao|cutting|bulking|manter|dados_insuficientes","rationale":"justificativa dos dados disponíveis","monitoring":"critérios de acompanhamento e quando reavaliar sem prometer mudança corporal","macroTargets":null,"macroRationale":null,"weightGoalReview":null}. Para pequeno ajuste de macros pertinente use objeto macroTargets com os quatro números e explique a necessidade em macroRationale; caso contrário, mantenha null. Não escreva "scientificTargets" ou outros nomes internos ao cliente.
`
}

export const ACTIONABLE_FEEDBACK_GUIDANCE = `
DIRETRIZES PARA AJUSTES APLICÁVEIS:
- Priorize clareza, pertinência e ações concretas. Não use frases como "vale avaliar com um nutricionista/treinador" como substituto de uma proposta verificável. Quando uma revisão profissional for realmente necessária (por exemplo, informação clínica, alteração de meta nutricional individual ou dados insuficientes), explique uma vez, com motivo e dados que faltam. Não repita encaminhamentos em cada item.
- Na dieta, use exclusivamente os totais recalculados em actualMacros e os totais de cada refeição. generationRecordedMacros e generationFlags descrevem somente o histórico da geração; nunca trate essa marcação como prova da dieta atual. Compare os quatro indicadores atuais com scientificTargets. As diferenças absolutas e percentuais exatas já foram calculadas pelo servidor em differencesFromTarget e differencesFromTargetPercent; matchesTargets e matchesFeedbackTargets indicam as margens vigentes e de otimização, respectivamente. Nunca estime ou recalcule os percentuais, nem confunda gramas com porcentagem. A comparação numérica é exibida pelo aplicativo na análise em lote, portanto em sobreDieta explique o significado e prioridades qualitativas, sem repetir a tabela ou inventar percentuais. Ao indicar uma diferença numérica em uma sugestão, use exclusivamente o valor calculado para o nutriente correspondente. Null significa desconhecido; não preencha com zero ou estimativa inventada. Se houver conflito de suplementos ou dados fora das metas, explique quais dados precisam ser conferidos antes da aplicação.
- Quando houver dados válidos e motivo para ajuste alimentar, indique a refeição de origem e destino (se pertinente), nome do alimento existente, alteração concreta de composição/porção ou alternativa de alimento compatível, e justifique seu efeito na distribuição, variedade ou praticidade. As quantidades propostas são sugestões sujeitas ao recálculo de composição e à validação no servidor, não números garantidos. Mantenha as metas diárias validadas, a suplementação registrada e o número de refeições; somente quando o formato em lote incluir nutritionStrategy, esse metadado separado pode propor uma redistribuição de metas de macros energeticamente neutra, baseada em informações não visuais. Não prescreva novas calorias, déficit/superávit ou doses de suplemento com base na foto. Nunca sugira restrições excessivas ou mudanças baseadas só na aparência.
- Na otimização de dieta, a IA pode reformular todas as refeições, trocar alimentos e realocar energia e macros de forma coerente com as recomendações e as respostas do quiz, mantendo as metas diárias validadas e a estrutura de refeições. A otimização por feedback aceita até ±8% de cada meta diária válida, sem acumular diferenças em relação à dieta anterior; geração e substituição de refeição continuam com ±5%. Isso é uma margem de validação, não uma meta a perseguir ou autorização de alterar as metas. Analise a pertinência de todas as propostas antes de indicá-las; descreva o benefício concreto comparando o plano atual com a mudança, considere cada ângulo disponível apenas como observação qualitativa e use dados do quiz, rotina e evolução para fundamentar mudanças nutricionais. Não restrinja as mudanças a pequenas correções no cardápio original nem recomende trocas sem justificativa. Não confunda isso com o botão de substituir uma refeição, que preserva seus macros. Só sugira alimentos que respeitem as preferências e restrições informadas.
- No treino, se o objetivo for reduzir o total de séries de uma sessão, a ação deve diminuir séries efetivamente; não troque exercícios por outros com o mesmo volume. Prefira indicar os isoladores existentes e as séries antes/depois, preservando os movimentos principais. Se mencionar uma faixa de séries por sessão, confira a soma após as mudanças. Para core, conte dias distintos, nunca dois exercícios no mesmo dia como duas sessões; não peça simultaneamente aumentar a frequência e evitar incluir em outros dias. Separe sugestões de redução de volume, inclusão, manutenção e progressão, em vez de misturá-las no mesmo item.
- No treino, cite o dia, o exercício atual, séries/repetições registrados e o ajuste específico (reduzir séries, substituir, remover ou incluir), justificando com a estrutura semanal e os objetivos. Identifique quais exercícios preservar e evite recomendações conflitantes. Respeite o intervalo de exercícios PRINCIPAIS por sessão informado nos dados; não trate a contagem dentro do intervalo como erro por si só. ${WORKOUT_COMPLEMENT_GUIDANCE} O core e a esteira não exigem substituir um exercício principal para encaixar na contagem. A necessidade deve decorrer do plano, do quiz e da rotina, não da aparência nas fotos. Se o cliente selecionou mais de 60 minutos, não imponha teto de 60 minutos de musculação; estime seu tempo com exercícios, séries e descansos, usando o intervalo de 8–12 exercícios principais quando for o cadastrado. Para esteira pertinente, indique explicitamente o dia e quantos minutos adicionais de caminhada confortável, sem contar esse tempo no limite de musculação. Não altere a frequência semanal nem sugira aumento de carga/volume por foto. Não transforme revisão de técnica, dor, progressão de carga/repetições ao longo do tempo, alternância de exercícios por semana, periodização não suportada ou cardio não representável em alteração automática de exercício; coloque orientações de acompanhamento nas dicas, não na lista de mudanças aplicáveis.
- Nas listas de ajustes, inclua somente mudanças concretas que tenham evidência e possam ser preparadas como prévia; se os dados impedirem uma proposta, explique o impedimento no texto de avaliação ou dicas. Uma solicitação de revisão de meta não é autorização para aplicá-la. Não force quantidade de sugestões, não invente problemas e mantenha o plano quando for coerente. Cada alteração passa por validação e confirmação do cliente.
${MEAL_COMPOSITION_GUIDANCE}
`
