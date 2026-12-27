import { solveLinearProgram } from "@/lib/diet-linear-solver"
import { allowedFoodsForDiet, foodFromCatalog, type CatalogFood } from "@/lib/verified-food-catalog"
import { parseNutritionNumber, validateAndCalculateDiet, type NutritionTotals } from "@/lib/plan-optimization-rules"

const keys = ["calories", "protein", "carbs", "fats"] as const
const normalize = (value: unknown) => typeof value === "string"
  ? value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[,–—-]/g, " ").trim().replace(/\s+/g, " ")
  : ""
// Only deliberately mapped, equivalent descriptions. No fuzzy matching of
// varieties, raw/cooked foods, different cuts or different cooking methods.
const aliases: Record<number, string[]> = {
  1: ["arroz integral cozido"],
  3: ["arroz branco cozido", "arroz tipo 1 cozido", "arroz branco cozido tipo 1"],
  7: ["aveia em flocos", "flocos de aveia crus"],
  52: ["pão integral de forma", "pão de forma integral", "pão de trigo integral de forma"],
  53: ["pão de trigo francês"],
  64: ["abóbora cabotian cozida", "abóbora japonesa cozida"],
  86: ["mandioquinha cozida", "batata baroa cozida"],
  129: ["aipim cozido", "macaxeira cozida"],
  182: ["banana prata"],
  225: ["mamão formosa"],
  226: ["mamão papaya", "mamão papaia"],
  179: ["banana nanica"],
  260: ["azeite de oliva extra virgem", "azeite extravirgem", "azeite extra virgem"],
  301: ["merluza filé assado"],
  408: ["peito de frango cozido sem pele", "frango peito sem pele cozido"],
  410: ["peito de frango grelhado sem pele", "frango peito sem pele grelhado"],
  461: ["queijo minas tipo frescal"],
  463: ["queijo mussarela", "queijo mozarela"],
  488: ["ovo cozido", "ovo de galinha cozido", "ovo de galinha inteiro cozido"],
  490: ["ovo de galinha inteiro frito"],
  561: ["feijão carioca cozido"],
  567: ["feijão preto cozido"],
}
const gramQuantity = (v: unknown): number | null => {
  if (typeof v !== "string") return null
  const m = v.trim().match(/^(\d+(?:[.,]0+)?)\s*(?:g|gramas?)$/i)
  if (!m) return null
  const grams = Number(m[1].replace(",", "."))
  return Number.isSafeInteger(grams) ? grams : null
}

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
Se escolher um desses alimentos por ser adequado ao quiz, use preferencialmente o nome acima, mantendo a variedade e o preparo, e informe a quantidade em gramas inteiras (ex.: "100g"). Não substitua preferências pela lista de referência. O servidor pode ajustar porções desses alimentos e recalcular os nutrientes a partir da referência. Outros alimentos continuam permitidos quando compatíveis com todas as restrições; não os inclua apenas para fechar números. Cada item do array foods conta como um alimento. Respeite o máximo de cinco e a regra especial da ceia.`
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
  input: any, expectedNames: readonly string[], targets: NutritionTotals, quiz: any, mealDistribution?: readonly number[],
): BalanceResult {
  const unchanged: BalanceResult = { plan: input, matched: 0, adjusted: 0, status: "not_applicable" }
  const catalog = referenceCatalog(quiz)
  if (!catalog.length || !Array.isArray(input?.meals) || input.meals.length !== expectedNames.length ||
      keys.some(key => !Number.isFinite(targets[key]) || targets[key] < 0) || targets.calories <= 0) return unchanged
  if (input.meals.some((meal: any, index: number) =>
    normalize(meal?.name) !== normalize(expectedNames[index]) ||
    !Array.isArray(meal?.foods) || !meal.foods.length ||
    meal.foods.length > (normalize(expectedNames[index]) === "ceia" ? 2 : 5))) return unchanged

  const entries = new Map<string, CatalogFood>()
  for (const entry of catalog) {
    for (const name of [entry.name, ...(aliases[entry.row] || [])]) entries.set(normalize(name), entry)
  }
  const plan = structuredClone(input)
  const portions: Portion[] = []
  const mealTotals: number[] = plan.meals.map(() => 0)
  const totals = [0, 0, 0, 0]
  for (let meal = 0; meal < plan.meals.length; meal++) {
    for (let index = 0; index < plan.meals[meal].foods.length; index++) {
      const food = plan.meals[meal].foods[index]
      const entry = entries.get(normalize(food?.name))
      const amount = gramQuantity(food?.quantity)
      if (entry && amount !== null) {
        const original = amount
        const maxGrams = entry.maxGrams ?? 500
        if (!Number.isSafeInteger(original) || original < 1 || original > maxGrams) {
          return { ...unchanged, errors: [`Refeição ${meal + 1}: porção de ${entry.name} fora dos limites da referência.`] }
        }
        const verified = foodFromCatalog(entry, original)
        const updated = { ...food, ...verified, ...(food.fat != null ? { fat: verified.fats } : {}) }
        plan.meals[meal].foods[index] = updated
        // Keep evening snack fixed. Explore bounded changes around the AI portions;
        // use tighter ranges for energy-dense items and retain hard limits.
        const fixed = normalize(expectedNames[meal]) === "ceia"
        portions.push({
          meal, index, entry, original, grams: original,
          min: fixed ? original : Math.max(1, Math.ceil(original * 0.4)),
          max: fixed ? original : Math.min(maxGrams, Math.max(original, Math.floor(original * (entry.calories >= 300 ? 1.5 : 2))), 
            entry.fats >= 80 ? Math.max(original, 20) : entry.fats >= 40 ? Math.max(original, 40) : maxGrams),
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
  for (let i = 0; i < expectedNames.length; i++) {
    const breadGrams = portions.filter(p => p.meal === i && [48, 52, 53, 54].includes(p.entry.row))
      .reduce((sum, p) => sum + p.original, 0)
    const oatGrams = portions.filter(p => p.meal === i && p.entry.row === 7)
      .reduce((sum, p) => sum + p.original, 0)
    if (breadGrams > 70 || oatGrams > 60) return { ...base, errors: [`Refeição ${i + 1}: quantidade total de pão ou aveia acima do limite.`] }
  }
  if (validateAndCalculateDiet(plan, expectedNames.length, targets).isValid) return base

  const target = keys.map(key => targets[key])
  const tolerances = [Math.max(targets.calories * 0.02, 0.001), 5, 5, 5]
  // Minimize the relative movement from the portions selected by the AI.
  // The variables are additions above each minimum and absolute deviations.
  // Other foods are fixed, including their reported nutrient composition.
  const n = portions.length
  const lowerTotals = totals.map((value, k) => value + portions.reduce(
    (sum, p) => sum + (p.min - p.original) * p.perGram[k], 0))
  const lowerMealTotals = mealTotals.map((value, i) => value + portions.reduce(
    (sum, p) => sum + (p.meal === i ? (p.min - p.original) * p.perGram[0] : 0), 0))
  const strictCaps = mealTotals.map((v, i) => normalize(expectedNames[i]) === "almoco" ? Infinity : Math.max(700, v))
  // 700 kcal is soft guidance, not an absolute whole-meal limit. When
  // necessary, use the established meal distribution instead of an arbitrary cap.
  const flexibleCaps = strictCaps.map((v, i) => {
    const share = mealDistribution?.[i]
    return Number.isFinite(share) && share! > 0
      ? Math.max(v, targets.calories * share! * 1.15) : v
  })
  const tryBalance = (caps: number[], band: number, buffer: boolean): number[] | null => {
    const a: number[][] = [], b: number[] = [], actualLimits: number[] = []
    const add = (coeff: number[], limit: number, roundingMargin = 0) => {
      a.push(coeff); b.push(limit - (buffer ? roundingMargin : 0)); actualLimits.push(limit)
    }
    const blank = () => Array(2 * n).fill(0) as number[]
    for (let j = 0; j < n; j++) {
      const p = portions[j], start = p.original - p.min
      let row = blank(); row[j] = 1
      add(row, p.max - p.min)
      row = blank(); row[j] = 1; row[n + j] = -1
      add(row, start)
      row = blank(); row[j] = -1; row[n + j] = -1
      add(row, -start)
    }
    for (let k = 0; k < 4; k++) {
      const row = blank()
      for (let j = 0; j < n; j++) row[j] = portions[j].perGram[k]
      add(row, target[k] + tolerances[k] * band - lowerTotals[k])
      add(row.map(v => -v), lowerTotals[k] - target[k] + tolerances[k] * band)
    }
    for (let i = 0; i < caps.length; i++) {
      if (!Number.isFinite(caps[i])) continue
      const row = blank()
      for (let j = 0; j < n; j++) if (portions[j].meal === i) row[j] = portions[j].perGram[0]
      const room = caps[i] - lowerMealTotals[i]
      const margin = portions.reduce((sum, p) => sum + (p.meal === i && p.min < p.max ? p.perGram[0] / 2 : 0), 0)
      add(row, room, Math.min(Math.max(0, room), margin))
    }
    // Both limits apply to the sum of recognized items of the same type.
    for (let i = 0; i < caps.length; i++) {
      for (const [rows, limit] of [[[48, 52, 53, 54], 70], [[7], 60]] as const) {
        const indices = portions.map((p, j) => p.meal === i && (rows as readonly number[]).includes(p.entry.row) ? j : -1).filter(j => j >= 0)
        if (!indices.length) continue
        const row = blank()
        for (const j of indices) row[j] = 1
        const room = limit - indices.reduce((sum, j) => sum + portions[j].min, 0)
        add(row, room, Math.min(Math.max(0, room), indices.filter(j => portions[j].min < portions[j].max).length / 2))
      }
    }
    const objective = blank()
    for (let j = 0; j < n; j++) objective[n + j] = -1 / portions[j].original
    const solution = solveLinearProgram(a, b, objective)
    if (!solution) return null
    // Rounding never bypasses the exact original tolerances or portion bounds.
    for (const round of [Math.round, Math.floor, Math.ceil]) {
      const grams = portions.map((p, j) => Math.max(p.min, Math.min(p.max, round(p.min + solution[j]))))
      const x = grams.map((g, j) => g - portions[j].min)
      const deviations = grams.map((g, j) => Math.abs(g - portions[j].original))
      const lhs = [...x, ...deviations]
      // Nutrient limits are checked against the true bands below; all other
      // constraints (portion, relative deviation, meal and bread caps) stay hard.
      if (a.some((row, i) => (i < 3 * n || i >= 3 * n + 8) &&
          row.reduce((sum, v, j) => sum + v * lhs[j], 0) > actualLimits[i] + 1e-7)) continue
      const final = totals.map((value, k) => value + portions.reduce(
        (sum, p, j) => sum + (grams[j] - p.original) * p.perGram[k], 0))
      if (final.every((v, k) => Math.abs(v - target[k]) <= tolerances[k] - 1e-7)) return grams
    }
    return null
  }
  let grams: number[] | null = null
  // Favor the original meal cap and a small rounding buffer where feasible.
  for (const caps of [strictCaps, flexibleCaps]) {
    for (const band of [0.8, 0.95, 1]) {
      grams = tryBalance(caps, band, true) ?? tryBalance(caps, band, false)
      if (grams) break
    }
    if (grams) break
  }
  if (!grams) return { ...base, status: "infeasible" }
  portions.forEach((p, j) => { p.grams = grams![j] })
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
