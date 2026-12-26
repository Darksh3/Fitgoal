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

export type NutritionTotals = {
  calories: number
  protein: number
  carbs: number
  fats: number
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

// Calculate and validate the actual nutritional values
export function validateAndCalculateDiet(
  parsed: any,
  expectedMealCount: number,
  targets: NutritionTotals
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
    if (!Array.isArray(meal.foods) || meal.foods.length === 0) {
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
        food.quantity === undefined ||
        food.quantity === null ||
        !String(food.quantity).trim()
      ) {
        errors.push(
          `Alimento inválido na refeição ${mealIndex + 1}, item ${foodIndex + 1}.`
        )
        return
      }

      const foodValues: NutritionTotals = {
        calories: parseNutritionNumber(food.calories) ?? -1,
        protein: parseNutritionNumber(food.protein) ?? -1,
        carbs: parseNutritionNumber(food.carbs) ?? -1,
        fats: parseNutritionNumber(food.fats) ?? -1,
      }

      const invalidValues = nutrientKeys.some(
        (key) =>
          !Number.isFinite(foodValues[key]) ||
          foodValues[key] < 0
      )

      if (invalidValues) {
        errors.push(
          `Valores nutricionais inválidos: ${food.name}, refeição ${mealIndex + 1}.`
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

  // YOUR ORIGINAL TOLERANCES
  const calorieTolerance = targets.calories * 0.02
  const macroTolerance = 5

  // Validate actual calories
  if (
    Math.abs(totals.calories - targets.calories) >
    calorieTolerance
  ) {
    errors.push(
      `Calorias fora da meta. Esperado: ${targets.calories.toFixed(1)} kcal, gerado: ${totals.calories.toFixed(1)} kcal.`
    )
  }

  // Validate protein
  if (
    Math.abs(totals.protein - targets.protein) >
    macroTolerance
  ) {
    errors.push(
      `Proteína fora da meta. Esperado: ${targets.protein.toFixed(1)}g, gerado: ${totals.protein.toFixed(1)}g.`
    )
  }

  // Validate carbohydrates
  if (
    Math.abs(totals.carbs - targets.carbs) >
    macroTolerance
  ) {
    errors.push(
      `Carboidratos fora da meta. Esperado: ${targets.carbs.toFixed(1)}g, gerado: ${totals.carbs.toFixed(1)}g.`
    )
  }

  // Validate fats
  if (
    Math.abs(totals.fats - targets.fats) >
    macroTolerance
  ) {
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
