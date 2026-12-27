import { allowedFoodsForDiet, foodFromCatalog, type CatalogFood } from "@/lib/verified-food-catalog"
import { parseNutritionNumber, validateAndCalculateDiet, type NutritionTotals } from "@/lib/plan-optimization-rules"

const keys = ["calories", "protein", "carbs", "fats"] as const
const normalize = (value: unknown) => typeof value === "string"
  ? value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ")
  : ""
const nutrients = (food: any): number[] | null => {
  const values = keys.map(key => parseNutritionNumber(food?.[key]))
  return values.every((n): n is number => n !== null && Number.isFinite(n) && n >= 0) ? values : null
}
const asTotals = (values: number[]): NutritionTotals => ({
  calories: values[0], protein: values[1], carbs: values[2], fats: values[3],
})

function referenceCatalog(quiz: any): readonly CatalogFood[] {
  // Never increase portions automatically for declared allergies or unknown
  // restrictive diets. The original AI path remains subject to its validation.
  if (quiz?.allergies === "sim" || String(quiz?.allergyDetails || "").trim() ||
      (Array.isArray(quiz?.foodRestrictions) ? quiz.foodRestrictions.length > 0 : !!quiz?.foodRestrictions)) return []
  return allowedFoodsForDiet(quiz?.diet === "onivora" ? "nao-sigo" : quiz?.diet)
}

export function referenceFoodPrompt(quiz: any): string {
  const available = referenceCatalog(quiz)
  if (!available.length) return ""
  const rows = available.map(({ name, calories, protein, carbs, fats }) =>
    `${name}: ${calories} kcal, P ${protein}g, C ${carbs}g, G ${fats}g`).join("\n")
  return `REFERÊNCIAS TACO (por 100g da preparação indicada; não são uma lista obrigatória de alimentos):
${rows}
Se escolher um desses alimentos por ser adequado ao quiz, use exatamente o nome acima e informe a quantidade em gramas inteiras (ex.: "100g"). Não substitua preferências pela lista de referência. O servidor pode ajustar porções desses alimentos e recalcular os nutrientes a partir da referência. Outros alimentos continuam permitidos quando compatíveis com todas as restrições; não os inclua apenas para fechar números. Cada item do array foods conta como um alimento. Respeite o máximo de cinco e a regra especial da ceia.`
}

type Portion = {
  meal: number; index: number; entry: CatalogFood; original: number
  min: number; max: number; grams: number; perGram: number[]
}
type BalanceResult = {
  plan: any
  matched: number
  adjusted: number
  errors?: string[]
  status: "not_applicable" | "reference_only" | "balanced" | "infeasible"
}

// Rebalance only portions of foods already selected by the AI. The original
// ingredient identities, meal structure and quantity limits are preserved.
// This is a bounded numerical search, not a substitute for clinical review.
export function balanceDietPortions(
  input: any, expectedNames: readonly string[], targets: NutritionTotals, quiz: any,
): BalanceResult {
  const unchanged: BalanceResult = { plan: input, matched: 0, adjusted: 0, status: "not_applicable" }
  const catalog = referenceCatalog(quiz)
  if (!catalog.length || !Array.isArray(input?.meals) || input.meals.length !== expectedNames.length ||
      keys.some(key => !Number.isFinite(targets[key]) || targets[key] < 0) || targets.calories <= 0) return unchanged
  if (input.meals.some((meal: any, index: number) =>
    normalize(meal?.name) !== normalize(expectedNames[index]) ||
    !Array.isArray(meal?.foods) || !meal.foods.length ||
    meal.foods.length > (normalize(expectedNames[index]) === "ceia" ? 2 : 5))) return unchanged

  const entries = new Map(catalog.map(entry => [normalize(entry.name), entry]))
  const plan = structuredClone(input)
  const portions: Portion[] = []
  const mealTotals: number[] = plan.meals.map(() => 0)
  const totals = [0, 0, 0, 0]
  for (let meal = 0; meal < plan.meals.length; meal++) {
    for (let index = 0; index < plan.meals[meal].foods.length; index++) {
      const food = plan.meals[meal].foods[index]
      const entry = entries.get(normalize(food?.name))
      const amount = typeof food?.quantity === "string" ? food.quantity.trim().match(/^(\d+)\s*g$/i) : null
      if (entry && amount) {
        const original = Number(amount[1])
        const maxGrams = entry.row === 7 ? 60 : 500
        if (!Number.isSafeInteger(original) || original < 1 || original > maxGrams) {
          return { ...unchanged, errors: [`Refeição ${meal + 1}: porção de ${entry.name} fora dos limites da referência.`] }
        }
        const verified = foodFromCatalog(entry, original)
        const updated = { ...food, ...verified, ...(food.fat != null ? { fat: verified.fats } : {}) }
        plan.meals[meal].foods[index] = updated
        // Do not adjust evening snack portions. Keep seeds within +/-50% of the
        // AI portion, with existing catalog quantity limits as hard bounds.
        const fixed = normalize(expectedNames[meal]) === "ceia"
        portions.push({
          meal, index, entry, original, grams: original,
          min: fixed ? original : Math.max(1, Math.ceil(original * 0.5)),
          max: fixed ? original : Math.min(maxGrams, Math.floor(original * 1.5)),
          perGram: keys.map(key => entry[key] / 100),
        })
      }
      const values = nutrients(plan.meals[meal].foods[index])
      if (!values) return unchanged
      for (let k = 0; k < 4; k++) totals[k] += values[k]
      mealTotals[meal] += values[0]
    }
  }
  if (!portions.length) return unchanged
  const base: BalanceResult = { plan, matched: portions.length, adjusted: 0, status: "reference_only" }
  // Validate every unchanged item's reported values and every verified item.
  // Never repair malformed or arithmetically inconsistent unknown foods.
  if (!validateAndCalculateDiet(plan, expectedNames.length, asTotals(totals)).isValid) return unchanged
  if (expectedNames.some((name, i) => normalize(name) === "ceia" && (mealTotals[i] < 200 || mealTotals[i] > 450))) return unchanged
  if (validateAndCalculateDiet(plan, expectedNames.length, targets).isValid) return base

  const target = keys.map(key => targets[key])
  const tolerances = [Math.max(targets.calories * 0.02, 0.001), 5, 5, 5]
  const weights = tolerances.map(t => 1 / (t * t))
  const residual = totals.map((value, k) => value - target[k])
  // Do not worsen the original soft 700 kcal guidance outside lunch.
  // A whole-meal energy cap here is conservative when a liquid meal is present.
  const caps = mealTotals.map((value, i) => normalize(expectedNames[i]) === "almoco" ? Infinity : Math.max(700, value))
  const within = () => residual.every((value, k) => Math.abs(value) <= tolerances[k] - 0.00001)

  // Bounded integer coordinate descent on four normalized nutritional errors.
  // At most 30 foods x 400 sweeps; no external requests or random behavior.
  for (let sweep = 0; sweep < 400 && !within(); sweep++) {
    let moved = false
    for (const portion of portions) {
      const a = portion.perGram
      const denominator = a.reduce((sum, value, k) => sum + weights[k] * value * value, 0)
      if (!denominator) continue
      const energyRoom = a[0] > 0 ? Math.floor((caps[portion.meal] - mealTotals[portion.meal]) / a[0] + 1e-8) : Infinity
      const lower = portion.min - portion.grams
      const upper = Math.max(0, Math.min(portion.max - portion.grams, energyRoom))
      const optimum = -a.reduce((sum, value, k) => sum + weights[k] * value * residual[k], 0) / denominator
      const delta = Math.max(lower, Math.min(upper, Math.round(optimum)))
      if (!delta) continue
      const before = residual.reduce((sum, value, k) => sum + weights[k] * value * value, 0)
      const after = residual.reduce((sum, value, k) => sum + weights[k] * (value + a[k] * delta) ** 2, 0)
      if (after >= before - 1e-10) continue
      portion.grams += delta
      for (let k = 0; k < 4; k++) residual[k] += a[k] * delta
      mealTotals[portion.meal] += a[0] * delta
      moved = true
      if (within()) break
    }
    if (!moved) break
  }

  if (!within()) return { ...base, status: "infeasible" }
  const adjusted = structuredClone(plan)
  const changedMeals = new Set<number>()
  let changed = 0
  for (const portion of portions) {
    if (portion.grams === portion.original) continue
    const food = adjusted.meals[portion.meal].foods[portion.index]
    const verified = foodFromCatalog(portion.entry, portion.grams)
    adjusted.meals[portion.meal].foods[portion.index] = {
      ...food, ...verified, ...(food.fat != null ? { fat: verified.fats } : {}),
    }
    changed++
    changedMeals.add(portion.meal)
  }
  // Existing alternative suggestions may no longer have equivalent portions.
  for (const i of changedMeals) {
    const meal = adjusted.meals[i]
    if (Array.isArray(meal.alternatives)) {
      meal.alternatives = meal.alternatives.map((alternative: any) => alternative && typeof alternative === "object"
        ? { ...alternative, notes: "Equivalência nutricional a revisar após ajuste das porções." } : alternative)
    }
  }
  if (!validateAndCalculateDiet(adjusted, expectedNames.length, targets).isValid) return { ...base, status: "infeasible" }
  return { plan: adjusted, matched: portions.length, adjusted: changed, status: "balanced" }
}
