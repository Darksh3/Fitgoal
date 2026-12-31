// Shared rules extracted from the supplied generate-plans-on-demand route.

// The quiz stores the ranges without the "min" suffix. Keep all existing
// mappings and translate the actual quiz values to the same original rules.
export function normalizeWorkoutTime(workoutTime: string): string {
  const time = String(workoutTime || "").trim().toLowerCase()
  switch (time) {
    case "15-30": return "30min"
    case "30-45": return "30-45min"
    case "45-60": return "45-60min"
    case "60+": return "mais-1h"
    default: return time
  }
}

export function getExerciseCountRange(workoutTime: string) {
  switch (normalizeWorkoutTime(workoutTime)) {
    case "30min":
      return { min: 6, max: 6, description: "6 exercícios (treino rápido)" }

    case "45min":
    case "30-45min":
      return { min: 6, max: 7, description: "6-7 exercícios (treino moderado)" }

    case "1h":
    case "45-60min":
      return { min: 7, max: 8, description: "7-8 exercícios (treino completo)" }

    case "mais-1h":
      return { min: 8, max: 12, description: "8-12 exercícios (treino longo)" }

    default:
      return { min: 6, max: 7, description: "6-7 exercícios (padrão)" }
  }
}

// Only explicit, recognizable auxiliary exercise names are exempt from the
// principal exercise limit. Compounds that incidentally engage core still count.
export const MAX_CORE_COMPLEMENTS = 3
export const MAX_TREADMILL_COMPLEMENTS = 1
// Bound automatic cardio prescriptions to the same limits used by generation.
// This is an application guard, not a medical exercise-duration recommendation.
export const MAX_TREADMILL_MINUTES = 30
export const TREADMILL_MINUTE_OPTIONS = [5, 10, 15, 20, 25, 30] as const
export function parseTreadmillMinutes(value: unknown): number | null {
  const m = typeof value === "string" ? value.trim().match(/^(\d{1,3})\s*(?:min|minutos?)$/i) : null
  const n = m ? Number(m[1]) : NaN
  return Number.isInteger(n) && n >= 1 ? n : null
}
export function validTreadmillMinutes(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_TREADMILL_MINUTES
}
export type WorkoutExerciseKind = "principal" | "core" | "treadmill"
export function workoutExerciseKind(exercise: unknown): WorkoutExerciseKind {
  const name = typeof exercise === "string" ? exercise : (exercise as {name?: unknown} | null)?.name
  const key = typeof name === "string" ? name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() : ""
  if (/^(?:esteira|treadmill)(?: |$)|^(?:caminhada|corrida|cardio|trote|aquecimento)(?: [a-z]+){0,4} (?:na |em )?(?:esteira|treadmill)(?: |$)/.test(key)) return "treadmill"
  if (/^(?:abdominal(?:es)?|abdominais|crunch|prancha|plank|dead ?bug|bird ?dog|pallof press|press pallof|press anti rotacao|hollow (?:body|hold)|quadrupedia alternada|russian twist|rotacao russa)(?: |$)|^(?:elevacao de pernas|elevacao de joelhos) (?:abdominal|para abdomen|suspens[oa]s?|na barra fixa|no solo)(?: |$)/.test(key)) return "core"
  return "principal"
}
export function countWorkoutExercises(exercises: unknown[]) {
  const counts = { principal: 0, core: 0, treadmill: 0 }
  for (const exercise of exercises) counts[workoutExerciseKind(exercise)]++
  return counts
}
export function hasTreadmillEquipment(equipment: unknown): boolean {
  const values = Array.isArray(equipment) ? equipment : [equipment]
  return values.some(value => typeof value === "string" && /^(gym|academia|esteira|treadmill)$/i.test(value.trim()))
}
export function validWorkoutExerciseCount(exercises: unknown[], workoutTime: string): boolean {
  const n = countWorkoutExercises(exercises), range = getExerciseCountRange(workoutTime)
  return n.principal >= range.min && n.principal <= range.max &&
    n.core <= MAX_CORE_COMPLEMENTS && n.treadmill <= MAX_TREADMILL_COMPLEMENTS
}
export const WORKOUT_COMPLEMENT_GUIDANCE = "A faixa de exercícios por sessão vale APENAS para exercícios principais de musculação. Core/abdominais específicos e esteira são complementos opcionais contabilizados à parte, em qualquer objetivo. Preserve os principais quando incluir um complemento. Coloque os complementos depois dos exercícios principais quando adequado à sessão. Até 3 exercícios de core e 1 esteira por sessão como limites de estrutura, não metas obrigatórias. Inclua apenas se pertinente aos dados e preferências, respeitando equipamento, experiência, recuperação e rotina. O tempo selecionado no quiz é o de musculação, incluindo o core quando pertinente. A esteira pode ser feita adicionalmente, fora desse tempo, se o cliente tiver disponibilidade; não corte musculação para encaixá-la. Esteira somente com equipamento disponível; indique o dia e a duração individualizada de 1 bloco em minutos (até 30 na proposta automática, preferindo 5, 10, 15, 20, 25 ou 30), em ritmo confortável, sem obrigar cardio de alta intensidade. Não inclua cardio por aparência das fotos nem para compensar comida; não imponha um complemento que conflite com o perfil, a rotina ou restrições."

export function getMealCountByGoal(goal: string | string[]) {
  const goals = Array.isArray(goal) ? goal : [goal]

  const isBulking = goals.includes("ganhar-massa")

  if (isBulking) {
    return {
      count: 5,
      distribution: [0.2, 0.1, 0.3, 0.2, 0.2],
      names: [
        "Café da Manhã",
        "Lanche da Manhã",
        "Almoço",
        "Lanche da Tarde",
        "Jantar",
      ],
    }
  }

  return {
    count: 4,
    distribution: [0.25, 0.35, 0.15, 0.25],
    names: [
      "Café da Manhã",
      "Almoço",
      "Lanche da Tarde",
      "Jantar",
    ],
  }
}


// Practical composition rules for newly generated/modified meals, independent
// of the mathematical validator (which must still read historical plans).
export const MAX_RICE_GRAMS_PER_MEAL = 300
// Product defaults for automatically composed meals, to avoid expensive,
// repetitive filler. These are not health-based limits on yogurt intake.
export const MAX_YOGURT_GRAMS_PER_MEAL = 250
export const MAX_YOGURT_GRAMS_PER_DAY = 400
export const normalizeMealName = (value: unknown): string => typeof value === "string"
  ? value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ")
  : ""

export function getMealFoodLimit(name: unknown): number {
  const normalized = normalizeMealName(name)
  return normalized === "ceia" ? 2 : ["almoco", "jantar"].includes(normalized) ? 6 : 5
}

// Rice as a served dish, not rice flour, rice milk, crackers, etc. Explicit
// catalog IDs are checked too, including when the AI returns the ID as name.
export function isRicePortion(food: any): boolean {
  const name = normalizeMealName(food?.name)
  const id = normalizeMealName(food?.catalogId)
  return ["taco-1", "taco-3"].includes(name) || ["taco-1", "taco-3"].includes(id) ||
    /^arroz(?:\b|$)/.test(name) && !/^arroz\s+(?:em flocos|em po|doce|inflado|para pipoca)\b/.test(name)
}

// Do not guess the weight of a spoon, cup or serving. Accept a single
// explicit weight, optionally combined with a household measurement.
export function explicitFoodWeightGrams(quantity: unknown): number | null {
  if (typeof quantity !== "string") return null
  const text = normalizeMealName(quantity)
  const measured = /^(\d+(?:[.,]\d+)?)\s*(g|gr|gramas?|kg|quilogramas?)$/
  const match = text.match(measured)
  const pair = match ? null : text.match(/^([^()]+)\s*\(([^()]+)\)$/)
  const candidates = match ? [match] : pair ? [pair[1].trim().match(measured), pair[2].trim().match(measured)].filter(Boolean) : []
  if (candidates.length !== 1) return null
  const m = candidates[0]!
  const grams = Number(m[1].replace(",", ".")) * (/^(kg|quilo)/.test(m[2]) ? 1000 : 1)
  return Number.isFinite(grams) && grams > 0 ? grams : null
}

// Culinary defaults for automatically generated Brazilian-style meals. This
// does not prohibit the user from manually logging a food they actually eat.
export function mealCulinaryErrors(meal: any, name: unknown = meal?.name): string[] {
  if (!Array.isArray(meal?.foods)) return []
  const role = normalizeMealName(name)
  if (!/^(cafe da manha|lanche(?: da manha| da tarde)?|ceia)$/.test(role)) return []
  const names = meal.foods.map((f: any) => normalizeMealName(typeof f === "string" ? f : f?.name))
  const mainSide = names.filter((n: string) =>
    /^(feijao|lentilha|arroz|grao de bico|brocolis)(?:\b|$)/.test(n) &&
    !/\b(farinha|flocos|doce|bolo|pao|pasta|homus|hummus|biscoito|leite|bebida|torrada|bolinho|omelete|panqueca|sanduiche)\b/.test(n))
  const errors: string[] = []
  if (mainSide.length) errors.push(`${name}: ${mainSide.join(", ")} combina melhor com almoço ou jantar. Para café, lanche ou ceia, proponha uma combinação prática e coerente com o horário e as preferências.`)
  const standaloneOil = names.some((n: string) => /^(azeite|oleo)(?:\b|$)/.test(n))
  const savoryPreparation = names.some((n: string) => /\b(frito|frita|mexido|mexidos|omelete|tapioca|cuscuz|torrada|sanduiche|salada|legumes)\b/.test(n))
  if (standaloneOil && !savoryPreparation) errors.push(`${name}: não adicione azeite ou óleo isolado apenas para completar macros; escolha uma preparação que os utilize naturalmente ou outra fonte compatível.`)
  return errors
}

export function mealCompositionErrors(meal: any, name: unknown = meal?.name): string[] {
  if (!Array.isArray(meal?.foods)) return []
  const label = String(name || "Refeição")
  const errors: string[] = mealCulinaryErrors(meal, name)
  const limit = getMealFoodLimit(name)
  if (meal.foods.length > limit) errors.push(`${label}: no máximo ${limit} alimentos.`)
  let riceGrams = 0
  for (const food of meal.foods) {
    if (!isRicePortion(food)) continue
    const grams = explicitFoodWeightGrams(food.quantity)
    if (grams === null) errors.push(`${label}: informe o peso explícito em gramas do arroz pronto para consumo.`)
    else riceGrams += grams
  }
  if (riceGrams > MAX_RICE_GRAMS_PER_MEAL) {
    errors.push(`${label}: arroz total de ${Number(riceGrams.toFixed(1))}g excede ${MAX_RICE_GRAMS_PER_MEAL}g por refeição. Redistribua as porções e escolha acompanhamentos compatíveis.`)
  }
  return errors
}

// Check yogurt across varieties and names, not just each catalog row.
export function isYogurtPortion(food: any): boolean {
  const name = normalizeMealName(typeof food === "string" ? food : food?.name)
  const id = normalizeMealName(food?.catalogId ?? food?.id)
  return ["taco-448", "taco-449"].includes(id) || ["taco-448", "taco-449"].includes(name) ||
    /^(?:iogurte|yogurt|yogurte)\b/.test(name)
}
export function dailyDietPracticalityErrors(plan: any): string[] {
  if (!Array.isArray(plan?.meals)) return []
  const errors: string[] = []
  let day = 0
  for (const meal of plan.meals) {
    if (!Array.isArray(meal?.foods)) continue
    let grams = 0
    for (const food of meal.foods) {
      if (!isYogurtPortion(food)) continue
      const weight = explicitFoodWeightGrams(food?.quantity)
      if (weight === null) errors.push(`${meal.name}: informe o peso do iogurte em gramas para verificar a praticidade.`)
      else grams += weight
    }
    if (grams > MAX_YOGURT_GRAMS_PER_MEAL) errors.push(`${meal.name}: iogurte acima de ${MAX_YOGURT_GRAMS_PER_MEAL}g na refeição; diversifique as fontes compatíveis.`)
    day += grams
  }
  if (day > MAX_YOGURT_GRAMS_PER_DAY) errors.push(`Iogurte acima de ${MAX_YOGURT_GRAMS_PER_DAY}g no conjunto do dia; escolha fontes variadas, acessíveis e permitidas.`)
  return errors
}

export const DIET_PRACTICALITY_GUIDANCE = `PRATICIDADE, VARIEDADE E ORÇAMENTO:
- O custo e a facilidade de encontrar alimentos no Brasil importam tanto quanto a praticidade: priorize itens comuns, alimentos da estação, preparações caseiras, ingredientes que o cliente já consome e fontes acessíveis compatíveis com as restrições. Não invente preços, nem trate uma preferência como alergia.
- Iogurte: no máximo ${MAX_YOGURT_GRAMS_PER_MEAL}g por refeição e ${MAX_YOGURT_GRAMS_PER_DAY}g no dia, somando todas as variedades; não o use como preenchimento de macros nem acrescente outro produto caro em grande volume. É um limite de praticidade do gerador, não uma indicação clínica. Diversifique fontes permitidas e respeite as metas.
- Brócolis simples e outros acompanhamentos típicos de refeições principais devem ficar no almoço/jantar; lanches devem ser combinações práticas, não uma coleção de itens desconectados. Preparações salgadas coerentes e preferências registradas podem orientar a escolha.
- Evite duplicar leguminosas (por exemplo, feijão e lentilha no mesmo prato) só para fechar números. Em geral, uma leguminosa por refeição; em dietas vegetais ou preferências específicas, uma combinação coerente de leguminosas pode ser útil.
- Diferencie almoço e jantar em pelo menos um acompanhamento ou fonte principal quando isso não prejudicar preferências, orçamento, restrições ou preparo de marmitas. Reaproveitar ingredientes é válido; variedade não deve significar gastos desnecessários.
- A diversidade e a economia nunca permitem relaxar alergias, limites de segurança, mínimos nutricionais ou modificar artificialmente calorias/macros.`

export const MEAL_COMPOSITION_GUIDANCE = `COMPOSIÇÃO E ADERÊNCIA:
- De 1 a 5 alimentos por refeição; somente Almoço e Jantar podem ter até 6 se necessário. Ceia, quando prevista, permanece com no máximo 2. Não force seis itens nem acrescente alimentos só para atingir um número.
- Almoço e Jantar: monte um prato brasileiro coerente, apetitoso e prático, que possa ser servido junto ou em marmita. Combine uma fonte de proteína compatível com o quiz, uma base de carboidrato, legumes/verduras e acompanhamentos que harmonizem. Ex.: arroz, feijão, frango e legumes; ou carne/feijão, mandioca cozida e salada, se compatíveis com o perfil. Uma sexta opção pode ser um acompanhamento complementar, não um alimento aleatório, sobremesa, shake ou lanche desconectado do prato.
- Café da manhã, lanches e ceia: combine alimentos habituais e práticos para o horário (por exemplo, frutas, aveia, iogurte, ovos, pão, tapioca ou cuscuz, conforme preferências). Não aloque feijão, lentilha, arroz ou grão-de-bico simples nesses horários apenas para fechar macros; reserve-os para refeições principais. Preparações próprias, como pasta de grão-de-bico ou farinha de arroz, são diferentes. Evite azeite/óleo isolado sem preparação compatível. Distribua os alimentos e energia de modo que almoço e jantar sejam refeições completas, não pequenos lanches. Os exemplos não são lista fechada.
- Arroz: informe o peso pronto/cozido e limite a soma de todas as porções de arroz da refeição a ${MAX_RICE_GRAMS_PER_MEAL}g, inclusive se houver variedades diferentes. Priorize porções moderadas e fáceis de medir (múltiplos de 5 ou 10g quando viáveis; preserve a precisão real dos nutrientes). Não substitua uma porção exagerada por outra igualmente volumosa de batata, mandioca ou massa; redistribua entre refeições ou use opções compatíveis com as preferências.
- Varie fontes e preparos ao longo do dia sem contrariar preferências, alergias, restrições, acessibilidade e rotina. Não force a troca de um alimento preferido sem justificativa. Sempre recalcule os nutrientes reais das quantidades e mantenha as metas/tolerâncias existentes.
${DIET_PRACTICALITY_GUIDANCE}`

export type NutritionTotals = {
  calories: number
  protein: number
  carbs: number
  fats: number
}

// Daily plan tolerance; distinct from checking the internal arithmetic of the targets.
export const NUTRITION_TARGET_TOLERANCE = 0.05
// Only full-day feedback optimization uses this band; generation/substitution retain 5%.
export const DIET_FEEDBACK_TOLERANCE = 0.08

// Product sanity guard for a daily plan of four or five meals. This is not a
// meal-by-meal calorie prescription or a percentage change from the old plan.
// Uses the meal-only energy target (supplements are excluded).
export function flexibleMealEnergyRange(targetCalories: number) {
  return { min: targetCalories * 0.05, max: targetCalories * 0.5 }
}

export function withinNutritionTarget(actual: number, target: number, tolerance: number = NUTRITION_TARGET_TOLERANCE): boolean {
  if (tolerance !== NUTRITION_TARGET_TOLERANCE && tolerance !== DIET_FEEDBACK_TOLERANCE) return false
  if (!Number.isFinite(actual) || !Number.isFinite(target) || actual < 0 || target < 0) return false
  if (target === 0) return actual === 0
  return Math.abs(actual - target) <= target * tolerance + Number.EPSILON * Math.max(actual, target) * 4
}

// Convert nutrition values into valid numbers
export function parseNutritionNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null
  }

  if (typeof value === "string") {
    const normalized = value.trim().replace(",", ".")

    if (!/^\d+(\.\d+)?$/.test(normalized)) {
      return null
    }

    const parsed = Number(normalized)

    return Number.isFinite(parsed) ? parsed : null
  }

  return null
}

// Stored replacement meals use strings with units, whereas generated plans
// usually contain numbers. Only accept the correct unit for each field.
export function parseFoodNutrition(value: unknown, key: keyof NutritionTotals): number | null {
  const parsed = parseNutritionNumber(value)
  if (parsed !== null) return parsed >= 0 ? parsed : null
  if (typeof value !== "string") return null
  const unit = key === "calories" ? "kcal" : "g"
  const match = value.trim().match(new RegExp("^(\\d+(?:[.,]\\d+)?)\\s*" + unit + "$", "i"))
  return match ? parseNutritionNumber(match[1]) : null
}

// The UI/Firestore contract permits quantities such as "150g", "1/2 xícara"
// and "1 unidade média". Do not turn household measures into grams here:
// that requires a food-specific, verified reference.
export function hasValidFoodQuantity(name: string, value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value) && value > 0
  if (typeof value !== "string") return false

  const text = value.normalize("NFKC").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u2044/g, "/")
    .replace(/\u2212/g, "-")
    .trim().toLowerCase()
  if (!text || /(?:^|[\s(])-\s*\d/.test(text)) return false

  // Preserve the existing rule for free salad. The nutrients must still be
  // explicitly present and internally coherent; no values are inferred.
  const normalizedName = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  const isFreeSalad = /\b(salada|folhas|alface|rucula|agriao|chicoria|escarola|repolho)\b/.test(normalizedName)
  if (isFreeSalad && /^(?:a vontade|a gosto|livre|porcao livre|quanto desejar)(?:\s*\([^)]*\))?$/.test(text)) return true

  const amountWords: Record<string, string> = {
    um: "1", uma: "1", dois: "2", duas: "2", tres: "3", quatro: "4", cinco: "5",
    seis: "6", sete: "7", oito: "8", nove: "9", dez: "10", meio: "0.5", meia: "0.5",
  }
  const amountText = text.replace(/^(?:(?:~|≃|≈)\s*|aprox(?:imadamente)?\.?\s+|cerca de\s+)/, "")
    .replace(/^[a-z]+(?=\s)/, word => amountWords[word] ?? word)

  function hasRecognizableMeasure(suffix: string): boolean {
    const trimmed = suffix.trim()
    if (!trimmed) return true // Existing records also use plain numbers.
    if (/^(?:g|gr|gramas?|kg|mg|ml|l|litros?|un|und|unids?|unidades?|porcao|porcoes|colher(?:es)?|xicaras?|copos?|canecas?|tigelas?|pratos?|fatias?|pedacos?|postas?|files?|conchas?|punhados?|pitadas?|dosadores?|scoops?|doses?|medidas?|barras?|pacotes?|latas?|tacas?|potes?|potinhos?|garrafas?|caixas?|envelopes?|raminhos?|folhas?|dentes?|rodelas?|cubos?|tabletes?|palitos?|gominhos?|gomos?|talos?|ramos?)\b/.test(trimmed) || /^c\.?\s*de?\s*(?:sopa|cha)\b/.test(trimmed) || /^c\.?\s*(?:sopa|cha)\b/.test(trimmed)) return true
    // "2 ovos" and "1 banana média" are countable when the named food
    // matches the unit. The arbitrary prose at the end is not a measurement.
    const first = trimmed.match(/^[a-z]+/)?.[0]
    if (!first) return false
    const foods = normalizedName.match(/[a-z]+/g) || []
    return foods.some(word => word.length >= 3 &&
      (word === first || `${word}s` === first || word === `${first}s`))
  }

  // Parse fractions before decimal/integer amounts, including mixed fractions.
  const match = amountText.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)(?=$|\s|[a-z])/)
  if (match) {
    const numerator = Number(match[2])
    const denominator = Number(match[3])
    const whole = Number(match[1] || 0)
    return Number.isFinite(whole + numerator / denominator) && denominator > 0 && whole + numerator / denominator > 0 &&
      hasRecognizableMeasure(amountText.slice(match[0].length))
  }
  const decimal = amountText.match(/^(\d+(?:[.,]\d+)?)(?=$|\s|[a-z])/)
  if (!decimal) return false
  const amount = Number(decimal[1].replace(",", "."))
  return Number.isFinite(amount) && amount > 0 && hasRecognizableMeasure(amountText.slice(decimal[0].length))
}

// Gross arithmetic sanity check only. A food's measured energy can differ
// from 4/4/9 estimates due to fibre, rounding and composition conventions.
// A generous allowance preserves such foods and small portions. Passing this
// check is NOT verification of the nutrients/quantity against a food database.
function hasPlausibleFoodEnergy(values: NutritionTotals): boolean {
  const macroEnergy = values.protein * 4 + values.carbs * 4 + values.fats * 9
  if (!Number.isFinite(macroEnergy)) return false
  const tolerance = Math.max(15, Math.max(values.calories, macroEnergy) * 0.35)
  return Math.abs(values.calories - macroEnergy) <= tolerance
}

// Calculate and validate the reported nutritional values (not their provenance).
export function validateAndCalculateDiet(
  parsed: any,
  expectedMealCount: number,
  targets: NutritionTotals,
  minimums: Partial<NutritionTotals> = {},
  tolerance: number = NUTRITION_TARGET_TOLERANCE,
  baselineOptions: { allowEmptyMeals?: boolean; allowUnmeasuredManual?: boolean } = {},
) {
  const errors: string[] = []

  if (!parsed || !Array.isArray(parsed.meals)) {
    return {
      isValid: false,
      errors: ["Estrutura de refeições inválida."],
      totals: null,
    }
  }

  if (parsed.meals.length !== expectedMealCount) {
    return {
      isValid: false,
      errors: [
        `Quantidade incorreta de refeições. Esperado: ${expectedMealCount}, recebido: ${parsed.meals.length}.`,
      ],
      totals: null,
    }
  }

  const totals: NutritionTotals = {
    calories: 0,
    protein: 0,
    carbs: 0,
    fats: 0,
  }

  const nutrientKeys = [
    "calories",
    "protein",
    "carbs",
    "fats",
  ] as const

  // Validate expected targets
  for (const key of nutrientKeys) {
    if (!Number.isFinite(targets[key]) || targets[key] < 0) {
      errors.push(`Meta inválida para ${key}: ${targets[key]}`)
    }
  }

  if (errors.length > 0) {
    return {
      isValid: false,
      errors,
      totals: null,
    }
  }

  // Calculate every meal from its foods
  parsed.meals.forEach((meal: any, mealIndex: number) => {
    if (!meal || typeof meal !== "object" || Array.isArray(meal) ||
        typeof meal.name !== "string" || !meal.name.trim()) {
      errors.push(`Nome ou estrutura inválida na refeição ${mealIndex + 1}.`)
      return
    }
    if (!Array.isArray(meal.foods) || (meal.foods.length === 0 && !baselineOptions.allowEmptyMeals)) {
      errors.push(
        `Refeição ${mealIndex + 1} não possui alimentos válidos.`
      )
      return
    }

    const mealTotals: NutritionTotals = {
      calories: 0,
      protein: 0,
      carbs: 0,
      fats: 0,
    }

    meal.foods.forEach((food: any, foodIndex: number) => {
      if (
        !food ||
        typeof food.name !== "string" ||
        !food.name.trim() ||
        (!hasValidFoodQuantity(food.name, food.quantity) && !(baselineOptions.allowUnmeasuredManual && food.__unmeasuredManual === true)) ||
        (food.__unmeasuredManual === true && !baselineOptions.allowUnmeasuredManual)
      ) {
        errors.push(
          `Alimento inválido na refeição ${mealIndex + 1}, item ${foodIndex + 1}.`
        )
        return
      }

      const foodValues: NutritionTotals = {
        calories: parseFoodNutrition(food.calories, "calories") ?? -1,
        protein: parseFoodNutrition(food.protein, "protein") ?? -1,
        carbs: parseFoodNutrition(food.carbs, "carbs") ?? -1,
        fats: parseFoodNutrition(food.fats ?? food.fat, "fats") ?? -1,
      }

      const invalidValues = nutrientKeys.some(
        (key) =>
          !Number.isFinite(foodValues[key]) ||
          foodValues[key] < 0
      )

      if (invalidValues || (food.fat != null && parseFoodNutrition(food.fat, "fats") !== foodValues.fats)) {
        errors.push(
          `Valores nutricionais inválidos: ${food.name}, refeição ${mealIndex + 1}.`
        )
        return
      }

      if (!hasPlausibleFoodEnergy(foodValues)) {
        errors.push(
          `Energia incoerente com os macros informados: ${food.name}, refeição ${mealIndex + 1}.`
        )
        return
      }

      // Normalize numeric strings into actual numbers
      food.calories = foodValues.calories
      food.protein = foodValues.protein
      food.carbs = foodValues.carbs
      food.fats = foodValues.fats

      // Add actual food values to the meal
      for (const key of nutrientKeys) {
        mealTotals[key] += foodValues[key]
      }
    })

    // Update meal calories using actual food values
    meal.totalCalories = Math.round(mealTotals.calories)

    // Add meal totals to daily totals
    for (const key of nutrientKeys) {
      totals[key] += mealTotals[key]
    }
  })

  // Reject invalid food structures
  if (errors.length > 0) {
    return {
      isValid: false,
      errors,
      totals,
    }
  }

  // A tolerance is not permission to go below an existing explicit floor.
  for (const key of nutrientKeys) {
    const minimum = minimums[key]
    if (minimum !== undefined && (!Number.isFinite(minimum) || minimum < 0 ||
        totals[key] + Number.EPSILON * Math.max(totals[key], minimum) * 4 < minimum)) {
      errors.push(`O total de ${key} não respeita o limite mínimo configurado para o perfil.`)
    }
  }

  // Apply one proportional daily tolerance to each nutrient independently.
  if (!withinNutritionTarget(totals.calories, targets.calories, tolerance)) {
    errors.push(
      `Calorias fora da meta. Esperado: ${targets.calories.toFixed(1)} kcal, gerado: ${totals.calories.toFixed(1)} kcal.`
    )
  }
  if (!withinNutritionTarget(totals.protein, targets.protein, tolerance)) {
    errors.push(
      `Proteína fora da meta. Esperado: ${targets.protein.toFixed(1)}g, gerado: ${totals.protein.toFixed(1)}g.`
    )
  }
  if (!withinNutritionTarget(totals.carbs, targets.carbs, tolerance)) {
    errors.push(
      `Carboidratos fora da meta. Esperado: ${targets.carbs.toFixed(1)}g, gerado: ${totals.carbs.toFixed(1)}g.`
    )
  }
  if (!withinNutritionTarget(totals.fats, targets.fats, tolerance)) {
    errors.push(
      `Gorduras fora da meta. Esperado: ${targets.fats.toFixed(1)}g, gerado: ${totals.fats.toFixed(1)}g.`
    )
  }

  return {
    isValid: errors.length === 0,
    errors,
    totals,
  }
}

export const optimizationExerciseCatalog = {
  peito: [
    {
      name: "Supino reto",
      description: "Deite-se em um banco reto e empurre a barra para cima até os braços estarem estendidos.",
      type: "compound", // Exercício composto
    },
    {
      name: "Supino inclinado com halteres",
      description: "Deite-se em um banco inclinado e levante os halteres em direção ao teto.",
      type: "compound",
    },
    {
      name: "Mergulho entre bancos",
      description: "Coloque as mãos em um banco e os pés em outro, abaixe o corpo e empurre para cima.",
      type: "compound",
    },
    {
      name: "Flexão de braços",
      description: "Com as mãos no chão, abaixe o corpo e empurre para cima.",
      type: "compound",
    },
    {
      name: "Peck Deck",
      description: "Sente-se na máquina e pressione as alças para frente, unindo os braços.",
      type: "isolation",
    },
    {
      name: "Crucifixo com halteres",
      description: "Deite-se e abra os braços com halteres, depois una-os sobre o peito.",
      type: "isolation",
    },
    { name: "Supino declinado", description: "Em banco declinado, empurre a barra para cima.", type: "compound" },
    { name: "Pullover", description: "Deitado, puxe o halter por trás da cabeça até o peito.", type: "isolation" },
    { name: "Cross over", description: "Na polia, cruze os cabos na frente do peito.", type: "isolation" },
  ],
  costas: [
    {
      name: "Puxada na frente",
      description: "Puxe a barra em direção ao peito, mantendo as costas retas.",
      type: "compound",
    },
    {
      name: "Remada curvada",
      description: "Com o tronco inclinado, puxe os halteres em direção ao abdômen.",
      type: "compound",
    },
    {
      name: "Levantamento terra",
      description: "Levante a barra do chão mantendo as costas retas.",
      type: "compound",
    },
    { name: "Puxada na barra fixa", description: "Pendure-se na barra e puxe o corpo para cima.", type: "compound" },
    {
      name: "Remada unilateral",
      description: "Com um joelho e uma mão no banco, puxe o halter com a outra mão.",
      type: "compound",
    },
    {
      name: "Remada baixa",
      description: "Puxe o cabo em direção ao abdômen, mantendo os cotovelos próximos ao corpo.",
      type: "compound",
    },
    { name: "Puxada atrás", description: "Puxe a barra atrás da nuca, cuidado com a amplitude.", type: "compound" },
    { name: "Remada T", description: "Com barra T, puxe em direção ao abdômen.", type: "compound" },
    { name: "Shrug", description: "Eleve os ombros contraindo o trapézio.", type: "isolation" },
  ],
  triceps: [
    {
      name: "Tríceps na polia alta",
      description: "Puxe a barra para baixo, estendendo os braços.",
      type: "isolation",
    },
    {
      name: "Tríceps francês",
      description: "De pé ou sentado, segure um halter acima da cabeça e abaixe-o atrás da cabeça.",
      type: "isolation",
    },
    {
      name: "Mergulho no banco",
      description: "Com as mãos no banco, abaixe e levante o corpo usando os tríceps.",
      type: "compound",
    },
    {
      name: "Tríceps testa",
      description: "Deitado, abaixe os halteres em direção à testa e estenda os braços.",
      type: "isolation",
    },
    { name: "Tríceps coice", description: "Inclinado, estenda o braço para trás com halter.", type: "isolation" },
    { name: "Tríceps supinado", description: "Com pegada supinada, estenda os braços na polia.", type: "isolation" },
  ],
  biceps: [
    {
      name: "Rosca direta",
      description: "Levante a barra em direção aos ombros, mantendo os cotovelos fixos.",
      type: "isolation",
    },
    {
      name: "Rosca alternada",
      description: "Levante um halter de cada vez, alternando os braços.",
      type: "isolation",
    },
    {
      name: "Rosca martelo",
      description: "Levante os halteres com pegada neutra, como se fosse um martelo.",
      type: "isolation",
    },
    {
      name: "Rosca concentrada",
      description: "Sentado, apoie o cotovelo na coxa e levante o halter.",
      type: "isolation",
    },
    { name: "Rosca 21", description: "7 repetições parciais baixo, 7 alto, 7 completas.", type: "isolation" },
    { name: "Rosca cabo", description: "Na polia baixa, flexione os braços.", type: "isolation" },
  ],
  pernas: [
    {
      name: "Agachamento",
      description: "Abaixe o corpo flexionando os joelhos e quadris, depois levante.",
      type: "compound",
    },
    { name: "Leg Press", description: "Na máquina, empurre a plataforma com os pés.", type: "compound" },
    {
      name: "Extensão de pernas",
      description: "Sentado na máquina, estenda as pernas para frente.",
      type: "isolation",
    },
    {
      name: "Flexão de pernas",
      description: "Deitado na máquina, flexione as pernas em direção aos glúteos.",
      type: "isolation",
    },
    {
      name: "Panturrilha em pé",
      description: "Levante-se na ponta dos pés, contraindo as panturrilhas.",
      type: "isolation",
    },
    { name: "Stiff", description: "Com as pernas retas, abaixe a barra mantendo as costas retas.", type: "compound" },
    { name: "Afundo", description: "Dê um passo à frente e flexione ambos os joelhos.", type: "compound" },
    { name: "Cadeira extensora", description: "Sentado, estenda as pernas contra a resistência.", type: "isolation" },
    { name: "Mesa flexora", description: "Deitado de bruços, flexione as pernas.", type: "isolation" },
    {
      name: "Agachamento búlgaro",
      description: "Com um pé elevado atrás, agache com a perna da frente.",
      type: "compound",
    },
  ],
  ombros: [
    {
      name: "Desenvolvimento com halteres",
      description: "Sentado, levante os halteres acima da cabeça.",
      type: "compound",
    },
    {
      name: "Elevação lateral",
      description: "Levante os halteres lateralmente até a altura dos ombros.",
      type: "isolation",
    },
    {
      name: "Elevação frontal",
      description: "Levante os halteres à frente até a altura dos ombros.",
      type: "isolation",
    },
    {
      name: "Remada alta",
      description: "Puxe a barra em direção ao queixo, mantendo os cotovelos altos.",
      type: "compound",
    },
    { name: "Desenvolvimento militar", description: "Em pé, empurre a barra acima da cabeça.", type: "compound" },
    { name: "Elevação posterior", description: "Inclinado, eleve os halteres para trás.", type: "isolation" },
    { name: "Arnold press", description: "Rotacione os halteres enquanto empurra para cima.", type: "compound" },
  ],
}
