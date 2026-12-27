// Read-only display helpers. A missing nutrient is not a zero or a nutritional estimate.
const keys = ["calories", "protein", "carbs", "fats"] as const
export type ViewNutrition = Record<(typeof keys)[number], number | null>
export type ManualDietAdjustments = {
  addedFoods: Array<{
    name: string
    calories: number
    protein: number
    carbs: number
    fats: number
    mealIndex?: number
  }>
  removedFoods: Array<{
    mealIndex: number
    foodIndex: number // -1: already deleted from the meal at persistence time.
    name?: string
    calories: number
  }>
}

export function nutritionNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null
  if (typeof value !== "string") return null
  const match = value.trim().match(/^(\d+(?:[.,]\d+)?)\s*(?:kcal|g)?$/i)
  if (!match) return null
  const parsed = Number(match[1].replace(",", "."))
  return Number.isFinite(parsed) ? parsed : null
}

export function readNutrition(food: unknown): ViewNutrition {
  if (typeof food === "string") {
    // Legacy free-text food: only a value explicitly followed by kcal is usable.
    const kcal = food.match(/(?:^|\s|[(:-])([\d]+(?:[.,]\d+)?)\s*kcal\b/i)
    return { calories: nutritionNumber(kcal?.[1]), protein: null, carbs: null, fats: null }
  }
  const item = (typeof food === "object" && food !== null ? food : {}) as Record<string, unknown>
  return {
    calories: nutritionNumber(item.calories),
    protein: nutritionNumber(item.protein),
    carbs: nutritionNumber(item.carbs),
    fats: nutritionNumber(item.fats ?? item.fat),
  }
}

export function supplementQuantity(supplement: { quantity?: string; portion?: string }): string {
  return supplement.quantity ?? supplement.portion ?? ""
}

export function visibleMealFoods<T>(
  foods: readonly T[] | undefined | null,
  mealIndex: number,
  removed: ManualDietAdjustments["removedFoods"] = [],
): Array<{ food: T; originalIndex: number }> {
  if (!Array.isArray(foods)) return []
  return foods.map((food, originalIndex) => ({ food, originalIndex })).filter(({ food, originalIndex }) => {
    const name = typeof food === "string" ? food : (food as { name?: unknown } | null)?.name
    // For old overlay records, match both original index and name where recorded.
    // Negative indexes are history of physically deleted foods, not a second deduction.
    return !removed.some(record =>
      record.mealIndex === mealIndex &&
      record.foodIndex === originalIndex &&
      (!record.name || record.name === name)
    )
  })
}

export function sumNutrition(items: readonly unknown[]): ViewNutrition {
  const totals: ViewNutrition = { calories: 0, protein: 0, carbs: 0, fats: 0 }
  for (const item of items) {
    const values = readNutrition(item)
    for (const key of keys) {
      const total = totals[key]
      const value = values[key]
      totals[key] = total === null || value === null ? null : total + value
    }
  }
  return totals
}

export function mealNutrition(meal: { foods?: readonly unknown[] } | null, mealIndex: number, changes?: ManualDietAdjustments): ViewNutrition {
  if (!meal || !Array.isArray(meal.foods)) return { calories: null, protein: null, carbs: null, fats: null }
  const foods = visibleMealFoods(meal.foods, mealIndex, changes?.removedFoods).map(item => item.food)
  const manual = (changes?.addedFoods || []).filter(item => item.mealIndex === mealIndex)
  return sumNutrition([...foods, ...manual])
}

export function planNutrition(
  plan: { meals?: readonly { foods?: readonly unknown[] }[]; supplements?: readonly unknown[] } | null | undefined,
  changes?: ManualDietAdjustments,
): ViewNutrition {
  if (!plan || !Array.isArray(plan.meals) || plan.meals.length === 0) {
    return { calories: null, protein: null, carbs: null, fats: null }
  }
  const mealTotals = plan.meals.map((meal, index) => mealNutrition(meal, index, changes))
  // Manual foods without a valid meal index are not visible in any meal, and must not silently enter the totals.
  const supplements = Array.isArray(plan.supplements) ? plan.supplements : []
  return sumNutrition([...mealTotals, ...supplements])
}

export function formattedNutrition(values: ViewNutrition) {
  return Object.fromEntries(keys.map(key => [
    key,
    values[key] === null
      ? "Dados não disponíveis"
      : `${Number(values[key]!.toFixed(1))}${key === "calories" ? " kcal" : "g"}`,
  ])) as Record<(typeof keys)[number], string>
}

// Only accept authenticated account-scoped caches; legacy quiz data has its own explicit UID.
export function readUserCache<T>(storage: Pick<Storage, "getItem">, uid: string, key: string): T | null {
  try {
    const scoped = storage.getItem(`fitgoal:${uid}:${key}`)
    if (scoped) return JSON.parse(scoped) as T
    if (key !== "quizData") return null
    const legacy = storage.getItem(key)
    if (!legacy) return null
    const parsed = JSON.parse(legacy)
    return parsed && parsed.uid === uid ? parsed as T : null
  } catch {
    return null
  }
}

export function writeUserCache(storage: Pick<Storage, "setItem">, uid: string, key: string, data: unknown): void {
  try {
    storage.setItem(`fitgoal:${uid}:${key}`, JSON.stringify(data))
  } catch {
    // Cache is optional; failure must never replace Firestore data.
  }
}

export function dietPreferences(quiz: any, profile: any = {}) {
  return {
    allergies: quiz?.allergyDetails || profile.allergyDetails || "",
    dietType: quiz?.diet || quiz?.dietPreferences || profile.dietPreferences || "",
    foodPreferences: quiz?.foodPreferences || {},
    letMadMusclesChoose: quiz?.letMadMusclesChoose === true,
    goal: quiz?.goal ?? profile.goal,
  }
}
