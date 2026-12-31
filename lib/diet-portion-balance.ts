import { solveLinearProgram } from "@/lib/diet-linear-solver"
import { allowedFoodsForProfile, foodRestrictionProfile, restrictedDietErrors, foodFromCatalog, type CatalogFood } from "@/lib/verified-food-catalog"
import { parseNutritionNumber, validateAndCalculateDiet, NUTRITION_TARGET_TOLERANCE, withinNutritionTarget, getMealFoodLimit, isRicePortion, explicitFoodWeightGrams, mealCompositionErrors, dailyDietPracticalityErrors, isYogurtPortion, MAX_YOGURT_GRAMS_PER_MEAL, MAX_YOGURT_GRAMS_PER_DAY, MAX_RICE_GRAMS_PER_MEAL, type NutritionTotals } from "@/lib/plan-optimization-rules"

const keys = ["calories", "protein", "carbs", "fats"] as const
const normalize = (value: unknown) => typeof value === "string"
  ? value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[,‐‑–—-]/g, " ").trim().replace(/\s+/g, " ")
  : ""
// Only deliberately mapped, equivalent descriptions. No fuzzy matching of
// varieties, raw/cooked foods, different cuts or different cooking methods.
const aliases: Record<number, string[]> = {
  1: ["arroz integral cozido"],
  3: ["arroz branco cozido", "arroz tipo 1 cozido", "arroz branco cozido tipo 1"],
  7: ["aveia em flocos", "flocos de aveia crus"],
  88: ["batata doce cozida"],
  163: ["abacate in natura"],
  164: ["abacaxi in natura"],
  239: ["morango in natura", "morangos crus"],
  157: ["tomate cru com semente"],
  459: ["leite integral em pó", "leite em pó integral"],
  456: ["leite desnatado em pó", "leite em pó desnatado"],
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
// A household measure is accepted only when the same item has an explicit
// integer gram weight. Never infer grams from counts, volume, or serving size.
const gramQuantity = (v: unknown): number | null => {
  if (typeof v !== "string") return null
  const value = v.trim().toLowerCase()
  const measured = /^(\d+(?:[.,]0+)?)\s*(?:g|gramas?)$/i
  const household = /^(\d+(?:[.,]\d+)?)\s*(?:unidades?|fatias?|colher(?:es)?(?: de (?:sopa|chá))?|xícaras?|porç(?:ão|ões)|pedaços?)$/i
  let m = value.match(measured)
  if (!m) {
    const parts = value.match(/^([^()]+)\s*\(([^()]+)\)$/)
    if (parts) {
      const before = parts[1].trim(), inside = parts[2].trim()
      if (household.test(inside)) m = before.match(measured)
      else if (household.test(before)) m = inside.match(measured)
    }
  }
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
  return allowedFoodsForProfile(quiz)
}

export function referenceFoodPrompt(quiz: any): string {
  const available = referenceCatalog(quiz)
  if (!available.length) return ""
  const rows = available.map(({ id, name, calories, protein, carbs, fats }) =>
    `${id} | ${name} | ${calories} / ${protein} / ${carbs} / ${fats}`).join("\n")
  return `REFERÊNCIAS TACO — ID | nome exato e preparo | kcal / proteína / carboidratos / gorduras por 100g:
${rows}
${foodRestrictionProfile(quiz).active ? "Com restrições registradas, esta é a lista obrigatória de preparações verificáveis." : "Não são uma lista obrigatória."} Priorize a escolha do quiz e use referências verificadas para as principais fontes de energia e macros quando forem compatíveis com o perfil e o preparo desejado.
Para cada alimento dessa tabela, prefira retornar o próprio ID em name (ex.: "taco-3" quando a preparação escolhida é essa); o servidor resolve para o nome legível. Também é aceito name exato da linha e catalogId igual ao ID da linha (campo opcional já usado nas referências). Use quantity com gramas inteiras da preparação comestível. Não use somente unidades, colheres ou xícaras para itens da tabela. O servidor recalcula os nutrientes a partir do peso real informado e pode ajustar porções dentro dos limites.
${foodRestrictionProfile(quiz).active ? "Não use alimentos fora desta tabela neste perfil com restrições." : "Para alimentos fora da tabela, mantenha name e quantity específicos, não informe catalogId e use a composição real do alimento correspondente."} Não associe ID de preparação/variedade diferente nem escolha itens da tabela apenas para fechar números.
Mantenha as restrições e preferências. Respeite a regra de composição das refeições (até seis itens apenas no almoço/jantar, cinco nos demais, dois na ceia).`

}

// Restricted profiles have a single source of truth: the catalog ID.
// Do not let the model supply a second name, composition, recipe, or swap.
export function restrictedDietResponseFormat(quiz: any, names: readonly string[]) {
  const ids = referenceCatalog(quiz).map(food => food.id)
  return {
    type: "json_schema" as const,
    json_schema: {
      name: "restricted_diet_selection",
      strict: true,
      schema: {
        type: "object", additionalProperties: false, required: ["meals"],
        properties: { meals: { type: "array", items: {
          type: "object", additionalProperties: false, required: ["name", "foods"],
          properties: {
            name: { type: "string", enum: [...names] },
            foods: { type: "array", items: {
              type: "object", additionalProperties: false, required: ["id", "grams"],
              properties: { id: { type: "string", enum: ids }, grams: { type: "integer" } },
            } },
          },
        } } },
      },
    },
  }
}

export function restrictedDietSelectionPrompt(quiz: any) {
  const rows = referenceCatalog(quiz).map(f =>
    `${f.id} | ${f.name} | ${f.calories} / ${f.protein} / ${f.carbs} / ${f.fats} | máximo ${f.maxGrams ?? 500}g`).join("\n")
  return `CATÁLOGO EXCLUSIVO — ID | preparação | kcal / proteína / carboidratos / gorduras por 100g | limite:
${rows}
Retorne apenas {"meals":[{"name":"nome exato da refeição","foods":[{"id":"ID da lista acima","grams":peso inteiro}]}]}.
Selecione IDs exclusivamente dessa lista, sem repetições na mesma refeição. A lista já respeita as restrições e o tipo de dieta. Não tente selecionar o mesmo ID com nomes diferentes. Priorize variedade e os alimentos preferidos quando constarem da lista. O servidor converte cada ID para o nome exato e calcula os nutrientes a partir do peso. Não devolva nome do alimento, macros, receitas nem substituições. Se as metas não puderem ser atendidas com alimentos compatíveis, não invente referências.`
}

export function materializeRestrictedDietSelection(raw: any, quiz: any, names: readonly string[], times: Record<string, string>) {
  const catalog = new Map(referenceCatalog(quiz).map(f => [f.id, f]))
  const exactKeys = (object: any, keys: string[]) =>
    object && typeof object === "object" && !Array.isArray(object) &&
    Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key))
  if (!catalog.size || !exactKeys(raw, ["meals"]) ||
      !Array.isArray(raw.meals) || raw.meals.length !== names.length) {
    throw new Error("Estrutura de refeições restritas incompatível.")
  }
  return { meals: raw.meals.map((meal: any, index: number) => {
    if (!exactKeys(meal, ["name", "foods"]) || meal.name !== names[index] ||
        !Array.isArray(meal.foods) || !meal.foods.length || meal.foods.length > getMealFoodLimit(meal.name)) {
      throw new Error(`Refeição ${index + 1}: estrutura ou ordem inválida.`)
    }
    const seen = new Set<string>()
    const foods = meal.foods.map((food: any) => {
      const entry = catalog.get(food?.id)
      if (!exactKeys(food, ["id", "grams"]) || !entry || seen.has(entry.id) ||
          !Number.isSafeInteger(food.grams) || food.grams < 1 || food.grams > (entry.maxGrams ?? 500)) {
        throw new Error(`Refeição ${index + 1}: referência ou peso incompatível com o perfil.`)
      }
      seen.add(entry.id)
      return foodFromCatalog(entry, food.grams)
    })
    return { name: meal.name, time: times[meal.name] ?? "19:00", foods, alternatives: [] }
  }) }
}

type Portion = {
  meal: number; index: number; entry: CatalogFood; original: number
  min: number; max: number; grams: number; perGram: number[]
}
type MatchDiagnostics = {
  referenceIds: string[]
  unmatched: { meal: number; name: string; reason: "unknown" | "quantity" | "id" }[]
}
type BalanceResult = {
  plan: any
  matched: number
  adjusted: number
  errors?: string[]
  diagnostics?: MatchDiagnostics
  status: "not_applicable" | "reference_only" | "balanced" | "infeasible"
}

// Rebalance only portions of foods already selected by the AI. The original
// ingredient identities, meal structure and quantity limits are preserved.
// This is a bounded numerical search, not a substitute for clinical review.
export function balanceDietPortions(
  input: any, expectedNames: readonly string[], targets: NutritionTotals, quiz: any, mealDistribution?: readonly number[], minimums: Partial<NutritionTotals> = {},
): BalanceResult {
  const unchanged: BalanceResult = { plan: input, matched: 0, adjusted: 0, status: "not_applicable" }
  const catalog = referenceCatalog(quiz)
  const restricted = foodRestrictionProfile(quiz).active
  if (!catalog.length) {
    const hasReference = Array.isArray(input?.meals) && input.meals.some((meal: any) => Array.isArray(meal?.foods) &&
      meal.foods.some((food: any) => /^taco-\d+$/i.test(String(food?.name || "").trim()) || String(food?.catalogId || "").trim()))
    return hasReference ? { ...unchanged, errors: ["O catálogo de referências não está habilitado para as restrições deste perfil."] } : unchanged
  }
  if (!Array.isArray(input?.meals) || input.meals.length !== expectedNames.length ||
      keys.some(key => !Number.isFinite(targets[key]) || targets[key] < 0) || targets.calories <= 0) return unchanged
  if (input.meals.some((meal: any, index: number) =>
    normalize(meal?.name) !== normalize(expectedNames[index]) ||
    !Array.isArray(meal?.foods) || !meal.foods.length ||
    meal.foods.length > getMealFoodLimit(expectedNames[index]))) return unchanged

  const entries = new Map<string, CatalogFood>()
  const byId = new Map<string, CatalogFood>()
  for (const entry of catalog) {
    byId.set(entry.id, entry)
    for (const name of [entry.name, ...(aliases[entry.row] || [])]) entries.set(normalize(name), entry)
  }
  const diagnostics: MatchDiagnostics = { referenceIds: [], unmatched: [] }
  const unmatched = (meal: number, food: any, reason: MatchDiagnostics["unmatched"][number]["reason"]) => {
    diagnostics.unmatched.push({ meal: meal + 1, name: String(food?.name || "").slice(0, 120), reason })
  }
  const plan = structuredClone(input)
  const portions: Portion[] = []
  const mealTotals: number[] = plan.meals.map(() => 0)
  const totals = [0, 0, 0, 0]
  for (let meal = 0; meal < plan.meals.length; meal++) {
    for (let index = 0; index < plan.meals[meal].foods.length; index++) {
      const food = plan.meals[meal].foods[index]
      const name = normalize(food?.name)
      const suppliedId = typeof food?.catalogId === "string" && !food.catalogId.trim() ? null : food?.catalogId
      const nameId = typeof food?.name === "string" && /^taco-\d+$/i.test(food.name.trim()) ? food.name.trim().toLowerCase() : null
      const hasId = suppliedId != null || nameId !== null
      const id = typeof suppliedId === "string" ? suppliedId.trim().toLowerCase() : nameId
      const namedEntry = entries.get(name)
      const entry = hasId ? (id ? byId.get(id) : undefined) : namedEntry
      if (hasId && (!entry || (suppliedId != null && typeof suppliedId !== "string") ||
          (nameId ? nameId !== entry.id : namedEntry?.id !== entry.id))) {
        unmatched(meal, food, "id")
        return { ...unchanged, diagnostics, errors: [`Refeição ${meal + 1}: identificador de referência incompatível com o alimento ou o perfil.`] }
      }
      const amount = gramQuantity(food?.quantity)
      if (!entry) {
        unmatched(meal, food, "unknown")
        if (restricted) return { ...unchanged, diagnostics, errors: [`Refeição ${meal + 1}: alimento não verificado para as restrições registradas.`] }
      }
      else if (amount === null) {
        unmatched(meal, food, "quantity")
        if (hasId || restricted) return { ...unchanged, diagnostics, errors: [`Refeição ${meal + 1}: informe o peso explícito em gramas do alimento de referência.`] }
      }
      if (entry && amount !== null) {
        diagnostics.referenceIds.push(entry.id)
        const original = amount
        const maxGrams = entry.maxGrams ?? 500
        if (!Number.isSafeInteger(original) || original < 1 || original > maxGrams) {
          return { ...unchanged, diagnostics, errors: [`Refeição ${meal + 1}: porção de ${entry.name} fora dos limites da referência.`] }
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
          max: fixed ? original : Math.min(maxGrams, isRicePortion(updated) ? MAX_RICE_GRAMS_PER_MEAL : maxGrams, Math.max(original, Math.floor(original * (entry.calories >= 300 ? 1.5 : 2))), 
            entry.fats >= 80 ? Math.max(original, 20) : entry.fats >= 40 ? Math.max(original, 40) : maxGrams),
          perGram: keys.map(key => entry[key] / 100),
        })
      }
      const values = nutrients(plan.meals[meal].foods[index])
      if (!values) return { ...unchanged, diagnostics }
      for (let k = 0; k < 4; k++) totals[k] += values[k]
      mealTotals[meal] += values[0]
    }
  }
  if (!portions.length) return { ...unchanged, diagnostics }
  const restrictionErrors=restrictedDietErrors(plan,quiz)
  if(restrictionErrors.length) return {...unchanged, diagnostics, errors:restrictionErrors}
  const base: BalanceResult = { plan, matched: portions.length, adjusted: 0, status: "reference_only", diagnostics }
  // Validate every unchanged item's reported values and every verified item.
  // Never repair malformed or arithmetically inconsistent unknown foods.
  if (!validateAndCalculateDiet(plan, expectedNames.length, asTotals(totals)).isValid) return { ...unchanged, diagnostics }
  if (expectedNames.some((name, i) => normalize(name) === "ceia" && (mealTotals[i] < 200 || mealTotals[i] > 450))) return unchanged
  for (let i = 0; i < expectedNames.length; i++) {
    const breadGrams = portions.filter(p => p.meal === i && [48, 52, 53, 54].includes(p.entry.row))
      .reduce((sum, p) => sum + p.original, 0)
    const oatGrams = portions.filter(p => p.meal === i && p.entry.row === 7)
      .reduce((sum, p) => sum + p.original, 0)
    if (breadGrams > 70 || oatGrams > 60) return { ...base, errors: [`Refeição ${i + 1}: quantidade total de pão ou aveia acima do limite.`] }
  }
  const compositionErrors = [...plan.meals.flatMap((meal: any) => mealCompositionErrors(meal)), ...dailyDietPracticalityErrors(plan)]
  if (!compositionErrors.length && validateAndCalculateDiet(plan, expectedNames.length, targets, minimums).isValid) return base
  // Non-catalog rice is fixed: count its real measured portion too, never
  // permit a split between catalog and non-catalog names to bypass the cap.
  const fixedRice = plan.meals.map((meal: any, i: number) => {
    let grams = 0
    for (const [index, food] of meal.foods.entries()) {
      if (!isRicePortion(food) || portions.some(p => p.meal === i && p.index === index)) continue
      const weight = explicitFoodWeightGrams(food.quantity)
      if (weight === null) return Infinity
      grams += weight
    }
    return grams
  })
  if (fixedRice.some((grams: number) => grams > MAX_RICE_GRAMS_PER_MEAL)) {
    return { ...base, status: "infeasible", errors: compositionErrors }
  }

  const target = keys.map(key => targets[key])
  const tolerances = target.map(value => value * NUTRITION_TARGET_TOLERANCE)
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
      add(row.map(v => -v), lowerTotals[k] - Math.max(target[k] - tolerances[k] * band, minimums[keys[k]] ?? 0))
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
    // Sum rice across every recognized variety plus fixed external rice.
    // Apply the cap in the solver and again to the actual rounded output.
    for (let i = 0; i < expectedNames.length; i++) {
      const indices = portions.map((p, j) => p.meal === i && isRicePortion(p.entry) ? j : -1).filter(j => j >= 0)
      if (!indices.length) continue
      const row = blank()
      for (const j of indices) row[j] = 1
      const room = MAX_RICE_GRAMS_PER_MEAL - fixedRice[i] - indices.reduce((sum, j) => sum + portions[j].min, 0)
      add(row, room, Math.min(Math.max(0, room), indices.filter(j => portions[j].min < portions[j].max).length / 2))
    }
    // Keep yogurt affordable even after the optimizer changes portions.
    // Count fixed non-catalog yogurt and all recognized varieties together.
    for (const [scope, limit] of [
      ...expectedNames.map((_, i) => [i, MAX_YOGURT_GRAMS_PER_MEAL] as const),
      [-1, MAX_YOGURT_GRAMS_PER_DAY] as const,
    ]) {
      const indices = portions.map((p, j) => (scope === -1 || p.meal === scope) && isYogurtPortion(p.entry) ? j : -1).filter(j => j >= 0)
      let fixed = 0
      for (const [i, meal] of plan.meals.entries()) {
        if (scope !== -1 && scope !== i) continue
        for (const [j, f] of meal.foods.entries()) {
          if (!isYogurtPortion(f) || portions.some(p => p.meal === i && p.index === j)) continue
          const weight = explicitFoodWeightGrams(f.quantity)
          if (weight === null) return null
          fixed += weight
        }
      }
      const room = limit - fixed - indices.reduce((sum, j) => sum + portions[j].min, 0)
      if (room < 0) return null
      if (!indices.length) continue
      const row = blank()
      for (const j of indices) row[j] = 1
      add(row, room, Math.min(room, indices.filter(j => portions[j].min < portions[j].max).length / 2))
    }
    const objective = blank()
    for (let j = 0; j < n; j++) objective[n + j] = -1 / portions[j].original
    const solution = solveLinearProgram(a, b, objective)
    if (!solution) return null
    // Rounding never bypasses the shared target tolerances or portion bounds.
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
      if (final.every((v, k) => withinNutritionTarget(Math.max(0, v), target[k]) &&
          v + Number.EPSILON * Math.max(Math.abs(v), minimums[keys[k]] ?? 0) * 4 >= (minimums[keys[k]] ?? 0))) return grams
    }
    return null
  }
  let grams: number[] | null = null
  // Favor the original meal cap and a small rounding buffer where feasible.
  for (const caps of [strictCaps, flexibleCaps]) {
    for (const band of [0.4, 0.8, 1]) {
      grams = tryBalance(caps, band, true) ?? tryBalance(caps, band, false)
      if (grams) break
    }
    if (grams) break
  }
  if (!grams) return { ...base, status: "infeasible", ...(compositionErrors.length ? { errors: compositionErrors } : {}) }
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
  if (dailyDietPracticalityErrors(adjusted).length || adjusted.meals.some((meal: any) => mealCompositionErrors(meal).length) || !validateAndCalculateDiet(adjusted, expectedNames.length, targets, minimums).isValid) return { ...base, status: "infeasible", ...(compositionErrors.length ? { errors: compositionErrors } : {}) }
  return { plan: adjusted, matched: portions.length, adjusted: changed, status: "balanced", diagnostics }
}
