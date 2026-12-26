import OpenAI from "openai"
import { adminDb, admin } from "@/lib/firebaseAdmin"

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

/**
 * Calcula o número de exercícios baseado no tempo disponível
 */
function getExerciseCountRange(workoutTime: string) {
  switch (workoutTime) {
    case "30min":
      return { min: 4, max: 4, description: "4 exercícios (treino rápido)" }
    case "45min":
      return { min: 5, max: 5, description: "5 exercícios (treino moderado)" }
    case "1h": // Changed "1hora" to "1h" for consistency
      return { min: 6, max: 7, description: "6-7 exercícios (treino completo)" }
    case "mais-1h":
      return { min: 7, max: 8, description: "7-8 exercícios (treino longo)" }
    // Legacy support for old values
    case "30-45min":
      return { min: 4, max: 5, description: "4-5 exercícios (treino rápido)" }
    case "45-60min":
      return { min: 6, max: 7, description: "6-7 exercícios (treino moderado)" }
    default:
      return { min: 6, max: 7, description: "6-7 exercícios (padrão)" }
  }
}

/**
 * Gera dias de treino manualmente como fallback
 */
function generateFallbackWorkoutDays(trainingDays: number, quizData: any) {
  const exerciseRange = getExerciseCountRange(quizData.workoutTime || "45-60min")
  const days = []

  const dayNames = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"]

  const exerciseDatabase = {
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

  // Rotação de focos baseada no número de dias
  const focusRotations: Record<number, Array<{ title: string; focus: string; exercises: string[] }>> = {
    3: [
      {
        title: "Full Body A",
        focus: "Treino completo com ênfase em empurrar",
        exercises: ["peito", "triceps", "pernas"],
      },
      { title: "Full Body B", focus: "Treino completo com ênfase em puxar", exercises: ["costas", "biceps", "pernas"] },
      { title: "Full Body C", focus: "Treino completo com ênfase em pernas", exercises: ["pernas", "ombros"] },
    ],
    4: [
      { title: "Superior A", focus: "Peito e Tríceps", exercises: ["peito", "triceps"] },
      { title: "Inferior A", focus: "Quadríceps e Glúteos", exercises: ["pernas"] },
      { title: "Superior B", focus: "Costas e Bíceps", exercises: ["costas", "biceps"] },
      { title: "Inferior B", focus: "Posteriores e Panturrilhas", exercises: ["pernas"] },
    ],
    5: [
      { title: "Peito e Tríceps", focus: "Empurrar - membros superiores", exercises: ["peito", "triceps"] },
      { title: "Costas e Bíceps", focus: "Puxar - membros superiores", exercises: ["costas", "biceps"] },
      { title: "Pernas", focus: "Membros inferiores completo", exercises: ["pernas"] },
      { title: "Ombros e Abdômen", focus: "Deltoides e core", exercises: ["ombros"] },
      { title: "Full Body", focus: "Treino completo", exercises: ["peito", "costas", "pernas"] },
    ],
    6: [
      { title: "Peito", focus: "Peitoral completo", exercises: ["peito"] },
      { title: "Costas", focus: "Dorsais e trapézio", exercises: ["costas"] },
      { title: "Pernas", focus: "Quadríceps e glúteos", exercises: ["pernas"] },
      { title: "Ombros", focus: "Deltoides completo", exercises: ["ombros"] },
      { title: "Braços", focus: "Bíceps e tríceps", exercises: ["biceps", "triceps"] },
      { title: "Core e Cardio", focus: "Abdômen e condicionamento", exercises: ["peito", "costas"] },
    ],
    7: [
      { title: "Peito", focus: "Peitoral completo", exercises: ["peito"] },
      { title: "Costas", focus: "Dorsais e trapézio", exercises: ["costas"] },
      { title: "Pernas A", focus: "Quadríceps e glúteos", exercises: ["pernas"] },
      { title: "Ombros", focus: "Deltoides completo", exercises: ["ombros"] },
      { title: "Braços", focus: "Bíceps e tríceps", exercises: ["biceps", "triceps"] },
      { title: "Pernas B", focus: "Posteriores e panturrilhas", exercises: ["pernas"] },
      { title: "Core e Recuperação", focus: "Abdômen e mobilidade", exercises: ["peito", "costas"] },
    ],
  }

  // Usar rotação padrão se não houver específica
  const rotation = focusRotations[trainingDays] || focusRotations[5]

  for (let i = 0; i < trainingDays; i++) {
    const dayFocus = rotation[i % rotation.length]
    const exercises = []
    const targetExerciseCount = exerciseRange.max

    let exercisePool = []
    dayFocus.exercises.forEach((muscleGroup) => {
      if (exerciseDatabase[muscleGroup]) {
        exercisePool = [...exercisePool, ...exerciseDatabase[muscleGroup]]
      }
    })

    if (exercisePool.length < targetExerciseCount) {
      const complementaryGroups = Object.keys(exerciseDatabase).filter((group) => !dayFocus.exercises.includes(group))

      complementaryGroups.forEach((group) => {
        if (exercisePool.length < targetExerciseCount * 1.5) {
          exercisePool = [...exercisePool, ...exerciseDatabase[group].slice(0, 2)]
        }
      })
    }

    const shuffled = exercisePool.sort(() => 0.5 - Math.random())

    const finalExerciseCount = Math.min(targetExerciseCount, shuffled.length)

    for (let j = 0; j < finalExerciseCount; j++) {
      const exercise = shuffled[j]
      const isProblematicArea =
        quizData.problemAreas?.some(
          (area) =>
            (area.toLowerCase().includes("peito") && dayFocus.exercises.includes("peito")) ||
            (area.toLowerCase().includes("braço") &&
              (dayFocus.exercises.includes("biceps") || dayFocus.exercises.includes("triceps"))) ||
            (area.toLowerCase().includes("perna") && dayFocus.exercises.includes("pernas")) ||
            (area.toLowerCase().includes("costa") && dayFocus.exercises.includes("costas")) ||
            (area.toLowerCase().includes("ombro") && dayFocus.exercises.includes("ombros")),
        ) || false

      exercises.push({
        name: exercise.name,
        sets: (() => {
          const type = (exercise.type ?? "compound") as "compound" | "isolation"
          const exp = (quizData.experience || "intermediario") as "iniciante" | "intermediario" | "avancado"
          return getSmartSets(type, exp, quizData.workoutTime || "45-60min", isProblematicArea)
        })(), // Use smart sets calculation
        reps: (() => {
          const goals = Array.isArray(quizData.goal) ? quizData.goal : [quizData.goal].filter(Boolean)
          const isCutting = goals.includes("perder-peso") || goals.includes("emagrecer")
          const isBulking = goals.includes("ganhar-massa") || goals.includes("ganhar-peso")

          const type = (exercise.type ?? "compound") as "compound" | "isolation"
          return getRepRange(isBulking, isCutting, type)
        })(),
        rest: (() => {
          const type = (exercise.type ?? "compound") as "compound" | "isolation"
          const exp = (quizData.experience || "intermediario") as "iniciante" | "intermediario" | "avancado"
          return getRest(exp, type)
        })(),
        description: exercise.description,
      })
    }

    while (exercises.length < targetExerciseCount && exercisePool.length > 0) {
      const baseExercise = exercisePool[exercises.length % exercisePool.length]
      exercises.push({
        name: `${baseExercise.name} (Variação)`,
        sets: quizData.experience === "iniciante" ? 2 : 3,
        reps: quizData.goal?.includes("perder-peso") ? "15-20" : "10-15",
        rest: "60s",
        description: `Variação do ${baseExercise.name.toLowerCase()}.`,
      })
    }

    console.log(`🏋️ [FALLBACK] Dia ${i + 1}: ${exercises.length} exercícios gerados (target: ${targetExerciseCount})`)

    days.push({
      day: `Dia ${i + 1}`,
      title: dayFocus.title,
      focus: dayFocus.focus,
      duration: quizData.workoutTime || "45-60min",
      exercises: exercises,
    })
  }

  return days
}

function getSmartSets(
  type: "compound" | "isolation",
  experience: "iniciante" | "intermediario" | "avancado",
  workoutTime: string,
  isProblemArea: boolean
) {
  let sets = type === "compound" ? 4 : 3

  // experiência
  if (experience === "iniciante") sets -= 1
  if (experience === "avancado" && type === "compound") sets += 1

  // tempo disponível
  if (workoutTime === "30min") sets -= 1
  if (workoutTime === "mais-1h" && type === "compound") sets += 1

  // ênfase (somente em compostos)
  if (isProblemArea && type === "compound") sets += 1

  // limites
  const min = 2
  const max = type === "compound" ? 5 : 4
  return Math.max(min, Math.min(max, sets))
}

function getRepRange(isBulking: boolean, isCutting: boolean, type: "compound" | "isolation") {
  if (isBulking) return type === "compound" ? "6-10" : "10-15"
  if (isCutting) return type === "compound" ? "8-12" : "12-20"
  return type === "compound" ? "6-12" : "10-15"
}

function getRest(experience: "iniciante" | "intermediario" | "avancado", type: "compound" | "isolation") {
  if (experience === "iniciante") return type === "compound" ? "90s" : "60s"
  if (experience === "avancado") return type === "compound" ? "120-180s" : "60-90s"
  return type === "compound" ? "90-120s" : "60-90s"
}

/**
 * Determina o número de refeições baseado no objetivo
 */
function getMealCountByGoal(goal: string | string[]) {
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

function safeJsonParseFromModel(content: string) {
  if (!content) throw new Error("Empty AI response")

  // Remove code fences tipo ```json ... ```
  let text = content.trim()
  text = text.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim()

  // Tenta pegar o maior bloco JSON entre { ... }
  const firstBrace = text.indexOf("{")
  const lastBrace = text.lastIndexOf("}")
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    text = text.slice(firstBrace, lastBrace + 1)
  }

  // Remove trailing commas: { "a": 1, } e [1,2,]
  text = text.replace(/,\s*([}\]])/g, "$1")

  return JSON.parse(text)
}

  type NutritionTotals = {
    calories: number
    protein: number
    carbs: number
    fats: number
  }

  // Convert nutrition values into valid numbers
  function parseNutritionNumber(value: unknown): number | null {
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
  function validateAndCalculateDiet(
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

export async function POST(req: Request) {
  try {
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error("Request timeout after 90 seconds")), 90000)
    })

    const mainLogic = async () => {
      // Replacing the original JSON parsing with specific checks
      const body = await req.json()
      const userId = body.userId
      const providedQuizData = body.quizData
      const forceRegenerate = body.forceRegenerate

      console.log("🔍 [DEBUG] Starting plan generation for userId:", userId)

      if (!userId) {
        return new Response(JSON.stringify({ error: "userId is required." }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        })
      }

      const userDocRef = adminDb.collection("users").doc(userId)
      const userDoc = await userDocRef.get()

      if (!userDoc.exists) {
        return new Response(JSON.stringify({ error: "User not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        })
      }

      const userData = userDoc.data()
      const existingQuizData = userData?.quizData || {}
      let quizData = providedQuizData ? { ...existingQuizData, ...providedQuizData } : existingQuizData
      if (providedQuizData) {
        await userDocRef.set({ quizData }, { merge: true })
      }

      if (!quizData || Object.keys(quizData).length === 0) {
        return new Response(JSON.stringify({ error: "Quiz data not found." }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        })
      }

      console.log("📋 [DEBUG] Full quizData received:", JSON.stringify(quizData, null, 2))
      console.log("💊 [DEBUG] wantsSupplement value:", quizData.wantsSupplement)
      console.log("💊 [DEBUG] wantsSupplement type:", typeof quizData.wantsSupplement)
      console.log("💊 [DEBUG] supplementType value:", quizData.supplementType)
      console.log("💊 [DEBUG] supplementType type:", typeof quizData.supplementType)
      console.log("💊 [DEBUG] Condition check (wantsSupplement === 'sim'):", quizData.wantsSupplement === "sim")
      console.log("💊 [DEBUG] Condition check (supplementType exists):", !!quizData.supplementType)

      const requestedDaysRaw = quizData.trainingDays ?? quizData.trainingDaysPerWeek ?? 5
      const requestedDays = Number.parseInt(String(requestedDaysRaw), 10) || 5

      console.log("[WORKOUT] requestedDays debug:", {
        requestedDaysRaw,
        requestedDaysRawType: typeof requestedDaysRaw,
        requestedDays,
        requestedDaysType: typeof requestedDays,
      })
      console.log(`🎯 [CRITICAL] User ${userId} requested EXACTLY ${requestedDays} training days`)

      const scientificCalcs = calculateScientificCalories(quizData)
      console.log(`🧮 [SCIENTIFIC CALCULATION] Target: ${scientificCalcs.finalCalories} kcal`)

      console.log("=== DEBUG DADOS RECEBIDOS ===")
      console.log("bodyType:", quizData.bodyType)
      console.log("timeToGoal:", quizData.timeToGoal)
      console.log("trainingDays:", quizData.trainingDays)
      console.log("scientificCalcs enviados:", scientificCalcs)

      console.log(`🔍 [FIREBASE DEBUG] Saving to document: users/${userId}`)
      console.log(`🔍 [FIREBASE DEBUG] Scientific calculations to save:`, {
        finalCalories: scientificCalcs.finalCalories,
        protein: scientificCalcs.protein,
        carbs: scientificCalcs.carbs,
        fats: scientificCalcs.fats,
      })

      // Save scientific calculations to Firebase before AI generation
      await userDocRef.set(
        {
          scientificCalculations: {
            ...scientificCalcs,
            calculatedAt: admin.firestore.FieldValue.serverTimestamp(),
            quizDataSnapshot: JSON.parse(JSON.stringify(quizData)), // Sanitizar quizData removendo valores inválidos
          },
        },
        { merge: true },
      )
      console.log("✅ [FIREBASE] Scientific calculations saved to Firebase")
      console.log(`🔍 [FIREBASE DEBUG] Saved under field: scientificCalculations`)

      // Retrieve the saved calculations for AI prompt
      const updatedDoc = await userDocRef.get()
      const savedCalcs = updatedDoc.data()?.scientificCalculations
      console.log(`🔍 [FIREBASE] Retrieved saved calculations: ${savedCalcs?.finalCalories} kcal`)
      console.log(`🔍 [FIREBASE DEBUG] Full retrieved data:`, savedCalcs)

      const mealConfig = getMealCountByGoal(quizData.goal)
      console.log(`🍽️ [MEAL CONFIG] ${mealConfig.count} refeições para objetivo: ${quizData.goal}`)

      const exerciseRange = getExerciseCountRange(quizData.workoutTime || "45-60min")
      console.log(`🏋️ [EXERCISE COUNT] ${exerciseRange.description} para tempo: ${quizData.workoutTime}`)

      // Moved supplement macro calculation here for clarity and better use in prompts
      // This block is handled within calculateScientificCalories now, and savedCalcs will contain these values.

      // Use savedCalcs directly for supplement info
      const supplementMacros = {
        calories: savedCalcs.supplementCalories || 0,
        protein: savedCalcs.supplementProtein || 0,
        carbs: savedCalcs.supplementCarbs || 0,
        fats: savedCalcs.supplementFats || 0,
      }

      console.log("💊 [DEBUG] Supplement macros from savedCalcs:", supplementMacros)
      console.log("💊 [DEBUG] Will subtract from totals:", supplementMacros.calories > 0)

      // Use savedCalcs.finalCalories which is the scientifically calculated total (including supplements if any)
      const caloriesForMeals = savedCalcs.finalCalories - supplementMacros.calories
      const proteinForMeals = savedCalcs.protein - supplementMacros.protein
      const carbsForMeals = savedCalcs.carbs - supplementMacros.carbs
      const fatsForMeals = savedCalcs.fats - supplementMacros.fats
      // Validate nutritional targets before AI generation
      const targetCaloriesFromMacros =
        proteinForMeals * 4 +
        carbsForMeals * 4 +
        fatsForMeals * 9
      
      const targetCalorieDifference = Math.abs(
        caloriesForMeals - targetCaloriesFromMacros
      )
      
      console.log("[DIET TARGET VALIDATION]", {
        targetCalories: caloriesForMeals,
        caloriesFromMacros: targetCaloriesFromMacros,
        difference: targetCalorieDifference,
      })
      
      if (
        !Number.isFinite(caloriesForMeals) ||
        !Number.isFinite(proteinForMeals) ||
        !Number.isFinite(carbsForMeals) ||
        !Number.isFinite(fatsForMeals) ||
        caloriesForMeals <= 0 ||
        proteinForMeals < 0 ||
        carbsForMeals < 0 ||
        fatsForMeals < 0 ||
        targetCalorieDifference > caloriesForMeals * 0.02
      ) {
        console.error("❌ [DIET TARGET ERROR] Inconsistent nutritional targets")
      
        return new Response(
          JSON.stringify({
            error: "Metas nutricionais inconsistentes. Revise os cálculos antes de gerar a dieta.",
          }),
          {
            status: 422,
            headers: { "Content-Type": "application/json" },
          }
        )
      }

      console.log(`🔍 [SUPPLEMENT ADJUSTMENT] Suplemento: ${supplementMacros.calories} kcal`)
      console.log(`🔍 [SUPPLEMENT ADJUSTMENT] Calorias para refeições: ${caloriesForMeals} kcal`)
      console.log(
        `🔍 [SUPPLEMENT ADJUSTMENT] Total final: ${caloriesForMeals} + ${supplementMacros.calories} = ${savedCalcs.finalCalories} kcal`,
      )
      console.log("🤖 [DEBUG] Values being sent to AI prompt:")
      console.log("   - Calories for meals:", caloriesForMeals)
      console.log("   - Protein for meals:", proteinForMeals)
      console.log("   - Carbs for meals:", carbsForMeals)
      console.log("   - Fats for meals:", fatsForMeals)

      const goalsArray = Array.isArray(quizData.goal) ? quizData.goal : [quizData.goal].filter(Boolean)
      const goalsText = goalsArray.length ? goalsArray.join(", ") : "Não informado"

      // Se o usuário definiu uma fase (cutting/bulking), garantir que o objetivo reflita isso
      if (quizData.phase === "cutting" && !goalsArray.includes("cutting") && !goalsArray.includes("perder-peso")) {
        goalsArray.push("perder-peso")
        console.log("[v0] Phase cutting detected, adding perder-peso to goals")
      }
      if (quizData.phase === "bulking" && !goalsArray.includes("bulking") && !goalsArray.includes("ganhar-massa")) {
        goalsArray.push("ganhar-massa")
        console.log("[v0] Phase bulking detected, adding ganhar-massa to goals")
      }

      const dietPrompt = `
Você é um nutricionista especializado em criar planos alimentares personalizados.

IMPORTANTE - CÁLCULO DE CALORIAS E MACROS:
${quizData.wantsSupplement === "sim" && quizData.supplementType
          ? `
⚠️ O CLIENTE ACEITOU SUPLEMENTAÇÃO!
- Valor científico TOTAL: ${savedCalcs.finalCalories} kcal
- Suplemento (${quizData.supplementType}): ${savedCalcs.supplementCalories} kcal (${savedCalcs.supplementProtein}g proteína, ${savedCalcs.supplementCarbs}g carboidratos, ${savedCalcs.supplementFats}g gorduras)
- VOCÊ DEVE CRIAR AS REFEIÇÕES COM: ${caloriesForMeals} kcal
- O suplemento será adicionado DEPOIS, totalizando ${savedCalcs.finalCalories} kcal

NÃO adicione o suplemento nas refeições! Ele será incluído automaticamente.
`
          : `
- Valor científico TOTAL: ${savedCalcs.finalCalories} kcal
- Sem suplementação
- VOCÊ DEVE CRIAR AS REFEIÇÕES COM: ${savedCalcs.finalCalories} kcal
`
        }

CLIENTE: ${quizData.gender}, ${quizData.age} anos, ${quizData.currentWeight}kg, objetivo: ${goalsArray.join(", ")}, biotipo: ${quizData.bodyType}, prazo: ${quizData.timeToGoal}
${quizData.phase ? `FASE ATUAL: ${quizData.phase.toUpperCase()} — ${quizData.phase === "cutting" ? "Priorizar déficit calórico, preservar massa magra, mais proteína" : quizData.phase === "bulking" ? "Priorizar superávit calórico, foco em ganho de massa, mais carboidratos" : "Manutenção da composição corporal atual"}` : ""}
${quizData.currentBF ? `BF ATUAL: ${quizData.currentBF}%` : ""} ${quizData.targetBF ? `| BF META: ${quizData.targetBF}%` : ""}
${quizData.allergies !== "nao" ? `ALERGIAS: ${quizData.allergyDetails}` : ""}
${quizData.diet
          ? `
⚠️ PREFERÊNCIA ALIMENTAR CRÍTICA: ${quizData.diet.toUpperCase()}
${quizData.diet === "vegetariano"
            ? "- NÃO INCLUA: Carne bovina, frango, porco, peixe, frutos do mar\n- PERMITIDO: Ovos, laticínios, leguminosas, tofu, proteína vegetal"
            : quizData.diet === "vegano"
              ? "- NÃO INCLUA: Qualquer produto de origem animal (carne, frango, peixe, ovos, laticínios, mel)\n- USE: Proteínas vegetais (leguminosas, tofu, tempeh, seitan), leites vegetais"
              : quizData.diet === "keto"
                ? "- FOCO: Baixo carboidrato (máx 50g/dia), alto teor de gorduras saudáveis\n- EVITE: Arroz, pão, massas, açúcar, frutas ricas em açúcar"
                : quizData.diet === "mediterraneo"
                  ? "- FOCO: Azeite, peixes, vegetais, grãos integrais, frutas\n- LIMITE: Carne vermelha, alimentos processados"
                  : ""
          }
`
          : ""
        }

REFEIÇÕES (${mealConfig.count}): ${mealConfig.names.join(", ")}

METAS NUTRICIONAIS POR REFEIÇÃO:

${mealConfig.names.map((name, i) => {
  const distribution = mealConfig.distribution[i]

  return `
${name}:
- Calorias: ${Math.round(caloriesForMeals * distribution)} kcal
- Proteínas: ${(proteinForMeals * distribution).toFixed(1)}g
- Carboidratos: ${(carbsForMeals * distribution).toFixed(1)}g
- Gorduras: ${(fatsForMeals * distribution).toFixed(1)}g
`
}).join("\n")}

Utilize essas metas por refeição como referência 
para planejar os alimentos e suas quantidades.

Calcule os valores nutricionais reais de cada alimento.

A soma de todas as refeições deve atingir as metas
diárias solicitadas, respeitando as tolerâncias estabelecidas.

Não modifique artificialmente os valores nutricionais.
INSTRUÇÕES CRÍTICAS - DISTRIBUIÇÃO DE MACROS:
⚠️ VOCÊ DEVE SEGUIR EXATAMENTE ESTES VALORES CALCULADOS CIENTIFICAMENTE:

${quizData.wantsSupplement === "sim" && quizData.supplementType
          ? `
MACROS PARA AS REFEIÇÕES (sem suplemento):
- Calorias: ${Math.round(caloriesForMeals)} kcal
- Proteínas: ${Math.round(proteinForMeals)}g (${(((proteinForMeals * 4) / caloriesForMeals) * 100).toFixed(1)}%)
- Carboidratos: ${Math.round(carbsForMeals)}g (${(((carbsForMeals * 4) / caloriesForMeals) * 100).toFixed(1)}%)
- Gorduras: ${Math.round(fatsForMeals)}g (${(((fatsForMeals * 9) / caloriesForMeals) * 100).toFixed(1)}%)

MACROS TOTAIS (refeições + suplemento) - APENAS PARA REFERÊNCIA, NÃO UTILIZE COMO META DAS REFEIÇÕES:
- Calorias: ${savedCalcs.finalCalories} kcal
- Proteínas: ${savedCalcs.protein}g
- Carboidratos: ${savedCalcs.carbs}g
- Gorduras: ${savedCalcs.fats}g
`
          : `
MACROS TOTAIS:
- Calorias: ${savedCalcs.finalCalories} kcal
- Proteínas: ${savedCalcs.protein}g (${(((savedCalcs.protein * 4) / savedCalcs.finalCalories) * 100).toFixed(1)}%)
- Carboidratos: ${savedCalcs.carbs}g (${(((savedCalcs.carbs * 4) / savedCalcs.finalCalories) * 100).toFixed(1)}%)
- Gorduras: ${savedCalcs.fats}g (${(((savedCalcs.fats * 9) / savedCalcs.finalCalories) * 100).toFixed(1)}%)
`
        }

🎯 REGRAS OBRIGATÓRIAS:
1. A soma de todos os alimentos presentes em "meals" deve atingir exclusivamente as seguintes metas:
   - Calorias: ${caloriesForMeals} kcal
   - Proteína: ${proteinForMeals}g
   - Carboidratos: ${carbsForMeals}g
   - Gorduras: ${fatsForMeals}g

   Tolerância permitida:
   - Calorias: ±2%
   - Proteína: ±5g
   - Carboidratos: ±5g
   - Gorduras: ±5g

   Antes de retornar o JSON:
   - Some os valores nutricionais de todos os alimentos.
   - Compare os resultados com as metas das refeições.
   - Se necessário, ajuste as quantidades ou substitua alimentos e recalcule seus valores nutricionais proporcionalmente.
   - Não altere artificialmente os valores nutricionais para atingir as metas.
   - Não contabilize o suplemento na soma dos alimentos das refeições.
2. NÃO faça sua própria distribuição de macros - use os valores fornecidos
3. Distribua os macros proporcionalmente entre as ${mealConfig.count} refeições
4. Cada refeição deve contribuir para atingir os totais especificados
5. Priorize alimentos brasileiros comuns e acessíveis (arroz, feijão, frango, ovos, batata, macarrao etc.)
6. ⚠️ NUNCA use alimentos caros no Brasil: grão-de-bico, quinoa, cogumelos, salmão, aspargos, cevada. EVITE COMPLETAMENTE!
7. Tente criar um dieta que não seja muito cara para os padrões brasileiros
8. Coloque alguma proteina animal na janta e almoço (Carne, Frango, Sardinha, Ovo).
9. Almoço ou janta pode ter salada a vontade, não precisa citar as gramas, e pode ignorar os macros da salada.
10. Substitua proteínas caras por: ovos, frango, carnes vermelhas baratas, feijão, lentilha, sardinha, atum em lata
11. Evite refeições com mais de 700 kcal sólidas, com exceção do almoço, se preferir pode incluir shakes para ectomorfos.
12. A ceia deve ter no máximo 2 alimentos, 200–450 kcal, dependendo do usuário, foco em proteína de fácil digestão e baixo açúcar (ex.: iogurte natural + ovos, whey + água, cottage + azeite, ovos cozidos), sem grandes volumes.
13. VOCÊ deve fornecer TODOS os valores nutricionais baseados em USDA/TACO
${quizData.diet
          ? `7. ⚠️ RESPEITE RIGOROSAMENTE A PREFERÊNCIA ALIMENTAR: ${quizData.diet.toUpperCase()} - Não inclua alimentos proibidos!`
          : ""
        }

CAMADA DE ADERÊNCIA (OBRIGATÓRIA):

- Objetivo: dieta executável no mundo real (trabalho/rotina).

- Limites por refeição:
  1) Máx. 4 alimentos por refeição (ideal 2-3).
  2) Se uma refeição ficar muito grande: transforme parte em shake (líquido).
  3) Máximos por refeição:
     - Aveia: 60g
     - Granola: 50g
     - Pão: 70g

- Praticidade:
  4) Pelo menos 2 refeições devem ser "rápidas" (≤5 min).
  5) Almoço e jantar devem ser "marmita-friendly".

- Flexibilidade:
  6) Para cada refeição, forneça 2 substituições equivalentes (mesma faixa de calorias e macros aproximados).
  7) Forneça 1 opção de emergência (quando não der tempo).

FONTES DE DADOS NUTRICIONAIS:
1. VOCÊ deve fornecer TODOS os valores nutricionais baseados em USDA/TACO
2. Cite a fonte (USDA ou TACO) para cada alimento quando possível
3. Use valores por 100g das tabelas oficiais e calcule proporcionalmente
4. Seja preciso com as quantidades baseadas nos valores oficiais

EXEMPLO DE FORMATO OBRIGATÓRIO:
{
  "name": "Aveia em flocos",
  "quantity": "70g",
  "calories": 311,
  "protein": 13.5,
  "carbs": 52.8,
  "fats": 6.2
}

JSON OBRIGATÓRIO:
{
  "totalDailyCalories": "${caloriesForMeals} kcal",
  "totalProtein": "${proteinForMeals}g",
  "totalCarbs": "${carbsForMeals}g",
  "totalFats": "${fatsForMeals}g",
  "meals": [${mealConfig.names
          .map((name, i) => {
            const targetCals = Math.round(caloriesForMeals * mealConfig.distribution[i])
            return `{
        "name": "${name}",
        "time": "${i === 0 ? "07:00" : i === 1 ? "10:00" : i === 2 ? "12:00" : i === 3 ? "15:00" : i === 4 ? "19:00" : "21:00"}",
        "totalCalories": ${targetCals},
        "prepTimeMinutes": ${i === 2 || i === 4 ? 15 : 5},
        "portable": ${i === 2 || i === 4 ? "false" : "true"},
        "foods": [
          {
            "name": "[alimento específico]",
            "quantity": "[quantidade precisa]",
            "calories": "[calorias que VOCÊ calculou]",
            "protein": "[proteína que VOCÊ calculou]",
            "carbs": "[carboidratos que VOCÊ calculou]",
            "fats": "[gorduras que VOCÊ calculou]"
          }
                ],
        "alternatives": [
          { "swap": "[opção equivalente 1]", "notes": "Macros semelhantes" },
          { "swap": "[opção equivalente 2]", "notes": "Macros semelhantes" }
        ],
        "emergencyOption": {
          "swap": "[opção rápida]",
          "notes": "Usar quando não houver tempo"
        }
      }`
          })
          .join(",")}],
  "supplements": ${quizData.wantsSupplement === "sim" && quizData.supplementType
          ? `[{
    "name": "${quizData.supplementType === "hipercalorico" ? "Hipercalórico Growth" : "Whey Protein Growth"}",
    "quantity": "${quizData.supplementType === "hipercalorico" ? "170g (12 dosadores)" : "30g (2 dosadores)"}",
    "calories": ${quizData.supplementType === "hipercalorico" ? 615 : 119},
    "protein": ${quizData.supplementType === "hipercalorico" ? 37 : 24},
    "carbs": ${quizData.supplementType === "hipercalorico" ? 108 : 2.3},
    "fats": ${quizData.supplementType === "hipercalorico" ? 3.7 : 1.5}
  }]`
          : "[]"
        }
}`

      const workoutPrompt = `
Crie EXATAMENTE ${requestedDays} dias de treino para ${quizData.gender}, ${quizData.experience}, ${quizData.workoutTime}.

DADOS DO CLIENTE PARA PERSONALIZAÇÃO:
- Experiência: ${quizData.experience}
- Objetivo: ${goalsArray.join(", ")}
- Biotipo: ${quizData.bodyType}
- Tempo para atingir o objetivo: ${quizData.timeToGoal}
- Áreas problemáticas: ${quizData.problemAreas?.join(", ") || "Nenhuma específica"}
- Tempo disponível: ${quizData.workoutTime}
- Equipamentos: ${quizData.equipment?.join(", ") || "Academia"}
- Fase atual: ${quizData.phase || "Não definida"} ${quizData.phase === "cutting" ? "(CUTTING: priorizar exercícios compostos + cardio, volume moderado, intensidade alta)" : quizData.phase === "bulking" ? "(BULKING: priorizar exercícios compostos com carga progressiva, mais volume, menos cardio)" : ""}
- BF atual: ${quizData.currentBF || "Não informado"}% | BF meta: ${quizData.targetBF || "Não informado"}%
- Preferências de exercício:
  * Cardio: ${quizData.exercisePreferences?.cardio || "Não informado"}
  * Musculação/Força: ${quizData.exercisePreferences?.pullups || "Não informado"}
  * Yoga/Flexibilidade: ${quizData.exercisePreferences?.yoga || "Não informado"}

INSTRUÇÕES OBRIGATÓRIAS DE PERSONALIZAÇÃO:
- Cada dia deve ter EXATAMENTE ${exerciseRange.min}-${exerciseRange.max} exercícios (${exerciseRange.description})

DIVISÃO DE TREINO VS ÁREAS DE FOCO - REGRAS CRÍTICAS:

1. DIVISÃO DE TREINO (sempre otimizada independente das áreas problemáticas):
   - 3 dias: Full Body A/B/C ou Upper/Lower/Full
   - 4 dias: Upper/Lower/Upper/Lower ou Push/Pull/Legs/Upper
   - 5 dias: Push/Pull/Legs/Upper/Lower ou Peito-Tríceps/Costas-Bíceps/Pernas/Ombros/Full
   - 6+ dias: Divisão por grupos musculares específicos

2. ÁREAS PROBLEMÁTICAS (apenas para dar ÊNFASE EXTRA):
   - "Peito" = treino normal + mais séries/exercícios para peitoral
   - "Braços" = treino normal + mais séries/exercícios para bíceps e tríceps
   - "Pernas" = treino normal + mais séries/exercícios para membros inferiores
   - "Corpo inteiro" = desenvolvimento equilibrado, SEM foco específico

3. NUNCA confunda área problemática com divisão:
   - Se escolher "Peito" → NÃO faça só treino de peito
   - Se escolher "Corpo inteiro" → NÃO faça só full body
   - SEMPRE use a divisão adequada para ${requestedDays} dias

SÉRIES INTELIGENTES BASEADAS NO TIPO DE EXERCÍCIO:

REGRA FUNDAMENTAL DE SÉRIES:
- EXERCÍCIOS COMPOSTOS/BÁSICOS: 4 séries (maior estímulo, trabalham múltiplos músculos)
  * Exemplos: Agachamento, Supino, Levantamento Terra, Remada, Desenvolvimento
- EXERCÍCIOS ISOLADORES/ACESSÓRIOS: 3 séries (finalização, menor custo/benefício)
  * Exemplos: Rosca Bíceps, Tríceps Polia, Elevação Lateral, Extensão de Pernas

AJUSTES BASEADOS NO PERFIL:

EXPERIÊNCIA ${quizData.experience?.toUpperCase()}:
${quizData.experience === "iniciante"
          ? "- AJUSTE: -1 série em todos os exercícios (Compostos: 3 séries, Isoladores: 2 séries)\n- REPETIÇÕES: 12-15 repetições\n- DESCANSO: 60-90 segundos"
          : quizData.experience === "avancado"
            ? "- AJUSTE: +1 série apenas em compostos (Compostos: 5 séries, Isoladores: 3 séries)\n- REPETIÇÕES: 6-10 repetições\n- DESCANSO: 90-180 segundos"
            : "- AJUSTE: Manter base (Compostos: 4 séries, Isoladores: 3 séries)\n- REPETIÇÕES: 8-12 repetições\n- DESCANSO: 60-120 segundos"
        }

TEMPO DISPONÍVEL ${quizData.workoutTime?.toUpperCase()}:
${quizData.workoutTime === "30min"
          ? "- AJUSTE: -1 série em todos (volume reduzido para treino rápido)"
          : quizData.workoutTime === "mais-1h"
            ? "- AJUSTE: +1 série em compostos (mais volume para treino longo)"
            : "- AJUSTE: Manter séries base"
        }

ÁREAS DE FOCO PARA ÊNFASE EXTRA: ${quizData.problemAreas?.join(", ") || "Desenvolvimento equilibrado"}
${quizData.problemAreas?.includes("Corpo inteiro") || !quizData.problemAreas?.length
          ? "- DESENVOLVIMENTO EQUILIBRADO: Volume igual para todos os grupos musculares"
          : "- ÊNFASE EXTRA: +1 série APENAS nos exercícios COMPOSTOS que trabalhem " + quizData.problemAreas.join(", ") + "\n- IMPORTANTE: Ainda treinar todos os grupos musculares, apenas dar mais volume para as áreas problemáticas"
        }

VOLUME SEMANAL OTIMIZADO:
- Mantenha 10-20 séries por grupo muscular por semana
- Priorize exercícios compostos para eficiência
- Use isoladores para finalização e correção de assimetrias
- Áreas problemáticas podem ter até 25 séries semanais (dentro do limite saudável)

NUNCA USE VALORES FIXOS! CATEGORIZE CADA EXERCÍCIO E APLIQUE AS REGRAS ACIMA!

JSON OBRIGATÓRIO:
{
  "days": [${Array.from({ length: requestedDays }, (_, i) => `{"day": "Dia ${i + 1}", "title": "[nome da divisão - ex: Push, Pull, Legs, Upper, Lower]", "focus": "[grupos musculares do dia]", "duration": "${quizData.workoutTime || "45-60min"}", "exercises": [{"name": "[exercício específico]", "sets": "[4 para COMPOSTOS, 3 para ISOLADORES + ajustes do perfil]", "reps": "[PERSONALIZADO: ${goalsArray.includes("ganhar-massa") ? "6-10" : goalsArray.includes("perder-peso") ? "12-20" : "8-12"}]", "rest": "[PERSONALIZADO: ${quizData.experience === "iniciante" ? "60-90s" : quizData.experience === "avancado" ? "120s" : "60-120s"}]", "description": "[descrição detalhada]"}]}`).join(",")}],
  "weeklySchedule": "Treino ${requestedDays}x por semana"
}`

      const generateWithTimeout = async (prompt: string, type: string) => {
        const timeout = new Promise((_, reject) => {
          setTimeout(() => reject(new Error(`${type} generation timeout`)), 120000) // Increased to 120s
        })

        const generation = openai.chat.completions.create({
          model: "gpt-4o-mini",
          messages: [
            {
              role: "system",
              content: `Você é um ${type === "diet" ? "nutricionista experiente" : "personal trainer experiente"}. Seja preciso com calorias.`,
            },
            { role: "user", content: prompt },
          ],
          temperature: 0.2,
          response_format: { type: "json_object" },
          max_tokens: 7000, // Increased tokens
        })

        return Promise.race([generation, timeout])
      }

      let dietPlan = null
      let workoutPlan = null
      
      let actualFoodTotals: NutritionTotals | null = null
      let dietValidationErrors: string[] = []

      try {
        console.log("🚀 [PARALLEL] Starting diet and workout generation")

        const [dietResponse, workoutResponse] = await Promise.allSettled([
          generateWithTimeout(dietPrompt, "diet"),
          generateWithTimeout(workoutPrompt, "workout"),
        ])

        // Process diet response
        if (dietResponse.status === "fulfilled") {
          try {
            const rawContent =
              dietResponse.value.choices[0].message?.content || ""

            const parsed = safeJsonParseFromModel(rawContent)

            // Validate actual generated meals and nutritional values
            const validation = validateAndCalculateDiet(
              parsed,
              mealConfig.count,
              {
                calories: caloriesForMeals,
                protein: proteinForMeals,
                carbs: carbsForMeals,
                fats: fatsForMeals,
              }
            )

            if (validation.isValid && validation.totals) {

              // Store actual nutritional totals
              actualFoodTotals = validation.totals

              // Store ACTUAL calculated values, not target values
              parsed.totalDailyCalories =
                `${Math.round(actualFoodTotals.calories)} kcal`

              parsed.totalProtein =
                `${Number(actualFoodTotals.protein.toFixed(1))}g`

              parsed.totalCarbs =
                `${Number(actualFoodTotals.carbs.toFixed(1))}g`

              parsed.totalFats =
                `${Number(actualFoodTotals.fats.toFixed(1))}g`

              dietPlan = parsed

              console.log(
                "✅ [DIET SUCCESS] Nutritional validation passed"
              )

              console.log(
                "[DIET] ACTUAL VALIDATED TOTALS:",
                actualFoodTotals
              )

            } else {

              // Store validation errors
              dietValidationErrors = validation.errors

              console.error(
                "❌ [DIET VALIDATION FAILED]",
                dietValidationErrors
              )

              console.error(
                "[DIET] Generated totals:",
                validation.totals
              )
            }

          } catch (e) {

            console.log(
              "⚠️ [DIET] Parse or validation error:",
              e
            )

            dietValidationErrors = [
              e instanceof Error
                ? e.message
                : "Erro desconhecido ao processar a dieta."
            ]
          }

        } else if (dietResponse.status === "rejected") {

          console.error(
            "❌ [DIET] Generation failed:",
            dietResponse.reason
          )

          dietValidationErrors = [
            "Falha na geração da dieta pela inteligência artificial."
          ]
        }

        // Process workout response
        if (workoutResponse.status === "fulfilled") {
          try {
            const rawContent = workoutResponse.value.choices[0].message?.content || ""
            const parsed = safeJsonParseFromModel(rawContent)

            if (parsed.days && Array.isArray(parsed.days) && parsed.days.length === requestedDays) {
              workoutPlan = parsed
              console.log("✅ [WORKOUT SUCCESS] Generated successfully")
            } else {
              console.log("[WORKOUT] mismatch debug:", {
                expected: requestedDays,
                expectedType: typeof requestedDays,
                got: parsed.days?.length,
                gotType: typeof parsed.days?.length,
                isArray: Array.isArray(parsed.days),
                keys: parsed ? Object.keys(parsed) : null,
              })

              console.log(
                `[WORKOUT] Days count mismatch. Expected ${requestedDays}, got ${parsed.days?.length || "undefined"}`
              )
            }
          } catch (e) {
            console.log("⚠️ [WORKOUT] Parse error, using fallback")
          }
        } else if (workoutResponse.status === "rejected") {
          console.error("❌ [WORKOUT] Generation failed:", workoutResponse.reason)
        }
      } catch (error) {
        console.log("⚠️ [PARALLEL] Generation failed, using fallbacks")
      }

      if (!dietPlan) {
        console.log("❌ [NO DIET PLAN] AI must provide all nutritional data. Using placeholder and returning error.")
        // Return an error if diet plan generation failed and no fallback is appropriate
        return new Response(
          JSON.stringify({
            error: "Failed to generate diet plan. AI must provide all nutritional data.",
            details: dietValidationErrors.length > 0
              ? dietValidationErrors.join(" | ")
              : "Não foi possível gerar uma dieta válida. Tente novamente.",

            validationErrors: dietValidationErrors,
          }),
          {
            status: 500,
            headers: { "Content-Type": "application/json" },
          },
        )
      }

      if (!workoutPlan) {
        console.log("🔧 [WORKOUT FALLBACK] Using manual generation")
        workoutPlan = {
          days: generateFallbackWorkoutDays(requestedDays, quizData),
          weeklySchedule: `Treino ${requestedDays}x por semana`,
        }
      }

      console.log("=".repeat(80))
      console.log("📋 [DIET PLAN COMPLETE STRUCTURE] Generated diet plan:")
      console.log("=".repeat(80))
      console.log(JSON.stringify(dietPlan, null, 2))
      console.log("=".repeat(80))
      console.log(`📊 [DIET SUMMARY]`)
      // Displaying meal-only totals here as dietPlan reflects that
      console.log(`   Total Daily Calories (Meals Only): ${dietPlan?.totalDailyCalories}`)
      console.log(`   Total Protein (Meals Only): ${dietPlan?.totalProtein}`)
      console.log(`   Total Carbs (Meals Only): ${dietPlan?.totalCarbs}`)
      console.log(`   Total Fats (Meals Only): ${dietPlan?.totalFats}`)
      console.log(`   Number of Meals: ${dietPlan?.meals?.length || 0}`)
      if (dietPlan?.meals) {
        dietPlan.meals.forEach((meal: any, index: number) => {
          const mealTotal = meal.foods?.reduce((sum: number, food: any) => sum + (food.calories || 0), 0) || 0
          console.log(`   Meal ${index + 1} (${meal.name}): ${mealTotal} kcal (${meal.foods?.length || 0} foods)`)
        })
      }
      console.log(`   Total Calories (Scientific Target): ${savedCalcs.finalCalories} kcal`)
      console.log(`   Total Calories from Supplement: ${savedCalcs.supplementCalories} kcal`)
      console.log("=".repeat(80))

      try {
        await userDocRef.set(
          {
            plans: {
              dietPlan: JSON.parse(JSON.stringify(dietPlan)), // Sanitizar
              workoutPlan: JSON.parse(JSON.stringify(workoutPlan)) // Sanitizar
            },
            dietPlan: JSON.parse(JSON.stringify(dietPlan)), // Sanitizar
            workoutPlan: JSON.parse(JSON.stringify(workoutPlan)), // Sanitizar
            finalResults: {
              scientificTarget: savedCalcs.finalCalories,

              // ACTUAL calories from foods + supplement
              actualGenerated: `${
                Math.round(
                  actualFoodTotals!.calories +
                  supplementMacros.calories
                )
              } kcal`,

              // Validate actual calories against the original 2% tolerance
              valuesMatch:
                Math.abs(
                  (
                    actualFoodTotals!.calories +
                    supplementMacros.calories
                  ) - savedCalcs.finalCalories
                ) <= savedCalcs.finalCalories * 0.02,

              // Store actual nutritional values including supplement
              actualMacros: {
                calories: Number(
                  (
                    actualFoodTotals!.calories +
                    supplementMacros.calories
                  ).toFixed(1)
                ),

                protein: Number(
                  (
                    actualFoodTotals!.protein +
                    supplementMacros.protein
                  ).toFixed(1)
                ),

                carbs: Number(
                  (
                    actualFoodTotals!.carbs +
                    supplementMacros.carbs
                  ).toFixed(1)
                ),

                fats: Number(
                  (
                    actualFoodTotals!.fats +
                    supplementMacros.fats
                  ).toFixed(1)
                ),
              },

              // Validate actual macros against the original 5g tolerance
              macrosMatch:
                Math.abs(
                  actualFoodTotals!.protein +
                  supplementMacros.protein -
                  savedCalcs.protein
                ) <= 5 &&

                Math.abs(
                  actualFoodTotals!.carbs +
                  supplementMacros.carbs -
                  savedCalcs.carbs
                ) <= 5 &&

                Math.abs(
                  actualFoodTotals!.fats +
                  supplementMacros.fats -
                  savedCalcs.fats
                ) <= 5,

              generatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true },
        )
        console.log(
          `✅ Plans saved - Scientific: ${savedCalcs.finalCalories} kcal, Saved: ${Number(dietPlan?.totalDailyCalories.replace(" kcal", "")) + savedCalcs.supplementCalories} kcal`,
        )
      } catch (firestoreError) {
        console.error("⚠️ Firestore error:", firestoreError)
      }

      return new Response(
        JSON.stringify({
          success: true,
          plans: { dietPlan, workoutPlan },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      )
    }

    return await Promise.race([mainLogic(), timeoutPromise])
  } catch (error: any) {
    console.error("❌ Fatal error:", error)
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    })
  }
}

/**
 * Calcula o número de calorias baseado nos dados do cliente
 * Considera: Tipo Corporal (Somatótipo) + Gênero + Objetivo
 */
function calculateScientificCalories(data: any) {
  // Se o calorieGoal já foi calculado no quiz, use-o
  if (data.calorieGoal && data.calorieGoal > 0) {
    console.log(`✅ [CALORIE_GOAL] Usando calorieGoal do quiz: ${Math.round(data.calorieGoal)} kcal`)

    const dailyCalories = Math.round(data.calorieGoal)
    const weight = Number.parseFloat(data.currentWeight) || 70
    const goals = Array.isArray(data.goal) ? data.goal : [data.goal || "ganhar-massa"]
    const effectiveGoals = goals
    const bodyType = data.bodyType || ""
    const isFemale = (data.gender || "").toLowerCase().includes("fem") || (data.gender || "").toLowerCase().includes("mulher")

    // Calcular suplementação
    let supplementCalories = 0
    let supplementProtein = 0
    let supplementCarbs = 0
    let supplementFats = 0

    if (data.wantsSupplement === "sim" && data.supplementType) {
      if (data.supplementType === "hipercalorico") {
        supplementCalories = 615
        supplementProtein = 37
        supplementCarbs = 108
        supplementFats = 3.7
      } else if (data.supplementType === "whey-protein") {
        supplementCalories = 119
        supplementProtein = 24
        supplementCarbs = 2.3
        supplementFats = 1.5
      }
    }

    // PROTEÍNA baseada em objetivo + gênero (igual ao fallback)
    let proteinBase = 1.8
    if (effectiveGoals.includes("ganhar-massa")) {
      proteinBase = isFemale ? 2.0 : 2.2
    } else if (effectiveGoals.includes("emagrecer")) {
      proteinBase = isFemale ? 1.8 : 2.0
    } else {
      proteinBase = isFemale ? 1.8 : 2.0
    }

    // GORDURAS baseadas em SOMATÓTIPO (igual ao fallback)
    let fatsBase = 1.0
    if (bodyType.toLowerCase() === "ectomorfo") {
      fatsBase = isFemale ? 1.3 : 1.2 // Tolera bem
    } else if (bodyType.toLowerCase() === "mesomorfo") {
      fatsBase = isFemale ? 1.1 : 1.0
    } else if (bodyType.toLowerCase() === "endomorfo") {
      fatsBase = isFemale ? 1.0 : 0.9 // Controlar um pouco
    } else {
      fatsBase = isFemale ? 1.1 : 1.0
    }

    // Mínimo de gordura para mulheres (segurança hormonal)
    if (isFemale && fatsBase < 0.8) {
      fatsBase = 0.8
    }

    const protein = Math.round(weight * proteinBase)
    const fats = Math.round(weight * fatsBase)

    // Proteína mínima
    const minProtein = Math.round(weight * (isFemale ? 1.6 : 1.8))
    const finalProtein = Math.max(protein, minProtein)

    // Carboidratos = resto das calorias totais diárias
    // A suplementação será descontada posteriormente
    const carbs = Math.round((dailyCalories - finalProtein * 4 - fats * 9) / 4)
    const finalCarbs = Math.max(carbs, 50) // Mínimo 50g

    return {
      tmb: Math.round(data.tmb || 0),
      tdee: Math.round(data.tdee || 0),
      dailyCalorieGoal: dailyCalories,
      finalCalories: dailyCalories,
      protein: finalProtein,
      carbs: finalCarbs,
      fats: fats,
      supplementCalories,
      supplementProtein,
      supplementCarbs,
      supplementFats,
    }
  }

  // Caso contrário, calcule do zero (fallback para dados antigos)
  const weight = Number.parseFloat(data.currentWeight) || 70
  const height = Number.parseFloat(data.height) || 170
  const age = Number.parseFloat(data.age) || 25
  const gender = data.gender || "masculino"
  const trainingDaysRaw = data.trainingDays ?? data.trainingDaysPerWeek ?? 5
  const trainingDaysParsed = Number.parseInt(String(trainingDaysRaw), 10)

  const safeDays =
    Number.isFinite(trainingDaysParsed) && trainingDaysParsed >= 1 && trainingDaysParsed <= 7
      ? trainingDaysParsed
      : 5
  const goals = Array.isArray(data.goal) ? data.goal : [data.goal || "ganhar-massa"]

  const targetWeight = Number.parseFloat(data.targetWeight) || weight
  const timeToGoal = data.timeToGoal || ""
  const bodyType = data.bodyType || ""

  // ========== DETECTOR DE CONTRADIÇÃO: OBJETIVO vs META DE PESO ==========
  let effectiveGoals = goals
  const weightDifference = targetWeight - weight

  if (Math.abs(weightDifference) > 2) {
    // Se diferença > 2kg, usar a meta de peso como fonte de verdade
    if (weightDifference < 0) {
      // Meta < Peso atual = PERDER PESO
      console.log(
        `⚠️ [CONTRADICTION DETECTED] User says "${goals.join(", ")}" but target weight (${targetWeight}kg) < current weight (${weight}kg)`,
      )
      console.log(`📊 [AUTO-CORRECTION] Overriding to WEIGHT LOSS mode (deficit)`)
      effectiveGoals = ["emagrecer"]
    } else if (weightDifference > 0) {
      // Meta > Peso atual = GANHAR PESO/MASSA
      console.log(`ℹ️ [WEIGHT GOAL CONFIRMS] User target weight (${targetWeight}kg) > current weight (${weight}kg) = GAIN mode`)
      if (!effectiveGoals.includes("ganhar-massa") && !effectiveGoals.includes("ganhar-peso")) {
        console.log(`📊 [AUTO-CORRECTION] Overriding to MUSCLE GAIN mode (surplus)`)
        effectiveGoals = ["ganhar-massa"]
      }
    }
  } else {
    // Peso atual ≈ Meta (diferença ≤ 2kg)
    console.log(`⚖️ [MAINTENANCE MODE] Current weight (${weight}kg) ≈ target weight (${targetWeight}kg), using declared goals`)
  }

  const isFemale = gender.toLowerCase().includes("fem") || gender.toLowerCase().includes("mulher")

  // ============================================
  // 1. TMB (Mifflin-St Jeor) - PADRÃO CIENTÍFICO
  // ============================================
  let tmb
  if (isFemale) {
    tmb = 10 * weight + 6.25 * height - 5 * age - 161
  } else {
    tmb = 10 * weight + 6.25 * height - 5 * age + 5
  }

  // ============================================
  // 2. FATOR DE ATIVIDADE AJUSTADO POR SOMATÓTIPO
  // ============================================
  let baseActivityMultiplier
  if (trainingDaysPerWeek <= 1) {
    baseActivityMultiplier = 1.2 // Sedentário
  } else if (trainingDaysPerWeek <= 3) {
    baseActivityMultiplier = 1.375 // Leve
  } else if (trainingDaysPerWeek <= 5) {
    baseActivityMultiplier = 1.55 // Moderado (base)
  } else if (trainingDaysPerWeek <= 6) {
    baseActivityMultiplier = 1.725 // Intenso
  } else {
    baseActivityMultiplier = 1.9 // Muito intenso
  }

  // Ajuste do fator de atividade por somatótipo
  let activityMultiplier = baseActivityMultiplier

  if (bodyType.toLowerCase() === "ectomorfo") {
    // Ectomorfo: NEAT alto, metabolismo acelerado
    activityMultiplier = baseActivityMultiplier * 1.05 // +5% no fator
    console.log(`🔥 [ECTOMORFO] Fator de atividade aumentado: ${baseActivityMultiplier} → ${activityMultiplier}`)
  } else if (bodyType.toLowerCase() === "endomorfo") {
    // Endomorfo: NEAT baixo, metabolismo mais lento
    activityMultiplier = baseActivityMultiplier * 0.95 // -5% no fator
    console.log(`🐢 [ENDOMORFO] Fator de atividade reduzido: ${baseActivityMultiplier} → ${activityMultiplier}`)
  }
  // Mesomorfo: usa o valor base (sem ajuste)

  let tdee = tmb * activityMultiplier

  // ============================================
  // ============================================
  // 3. AJUSTE METABÓLICO POR SOMATÓTIPO
  // ============================================
  let metabolicAdjustment = 1.0
  
  if (bodyType.toLowerCase() === "ectomorfo") {
    // Ectomorfo: +8% mulheres e +10% homens
    metabolicAdjustment = isFemale ? 1.08 : 1.10
    console.log(
      `🔥 [ECTOMORFO ${isFemale ? "F" : "M"}] Ajuste metabólico: +${((metabolicAdjustment - 1) * 100).toFixed(0)}%`,
    )
  } else if (bodyType.toLowerCase() === "endomorfo") {
    // Endomorfo: -5-8% (metabolismo lento)
    metabolicAdjustment = isFemale ? 0.92 : 0.95
    console.log(
      `🐢 [ENDOMORFO ${isFemale ? "F" : "M"}] Ajuste metabólico: ${((metabolicAdjustment - 1) * 100).toFixed(0)}%`,
    )
  }
  // Mesomorfo: 1.0 (sem ajuste - metabolismo equilibrado)

  tdee = tdee * metabolicAdjustment

  // ============================================
  // 4. AJUSTE CALÓRICO BASEADO NO OBJETIVO
  // ============================================
  let dailyCalorieAdjustment = 0

  if (weightDifference < -0.5) {
    // ========== MODO: PERDA DE PESO ==========
    console.log(`🔥 [PRIORITY] Target weight (${targetWeight}kg) < current weight (${weight}kg) = FAT LOSS MODE`)

    const weightToLose = Math.abs(weightDifference)

    if (timeToGoal && weightToLose > 0) {
      const weeksToGoal = calculateWeeksToGoal(timeToGoal)
      if (weeksToGoal > 0) {
        const weeklyWeightChange = weightToLose / weeksToGoal

        // LIMITES SEGUROS DE PERDA POR SEMANA (ajustados por somatótipo)
        let maxWeeklyLoss
        if (bodyType.toLowerCase() === "ectomorfo") {
          maxWeeklyLoss = Math.min(weeklyWeightChange, 0.5) // Ectomorfo: máx 0.5kg/semana (perde massa fácil)
        } else if (bodyType.toLowerCase() === "endomorfo") {
          maxWeeklyLoss = Math.min(weeklyWeightChange, 1.0) // Endomorfo: pode perder até 1kg/semana
        } else {
          maxWeeklyLoss = Math.min(weeklyWeightChange, 0.75) // Mesomorfo: 0.75kg/semana
        }

        dailyCalorieAdjustment = -Math.round((maxWeeklyLoss * 7700) / 7)

        // LIMITES MÁXIMOS DE DÉFICIT (por gênero e somatótipo)
        let maxDeficit
        if (isFemale) {
          maxDeficit = bodyType.toLowerCase() === "endomorfo" ? -700 : -600
        } else {
          maxDeficit = bodyType.toLowerCase() === "endomorfo" ? -900 : -800
        }

        dailyCalorieAdjustment = Math.max(dailyCalorieAdjustment, maxDeficit)
      } else {
        // Déficit padrão por somatótipo
        if (bodyType.toLowerCase() === "ectomorfo") {
          dailyCalorieAdjustment = -400 // Déficit leve
        } else if (bodyType.toLowerCase() === "endomorfo") {
          dailyCalorieAdjustment = -600 // Déficit maior
        } else {
          dailyCalorieAdjustment = -500 // Déficit moderado
        }
      }
    } else {
      // Déficit padrão por somatótipo
      if (bodyType.toLowerCase() === "ectomorfo") {
        dailyCalorieAdjustment = -400
      } else if (bodyType.toLowerCase() === "endomorfo") {
        dailyCalorieAdjustment = -600
      } else {
        dailyCalorieAdjustment = -500
      }
    }
  } else if (weightDifference > 0.5) {
    // ========== MODO: GANHO DE PESO ==========
    console.log(`💪 [PRIORITY] Target weight (${targetWeight}kg) > current weight (${weight}kg) = WEIGHT GAIN MODE`)

    const weightToGain = weightDifference

    if (timeToGoal && weightToGain > 0) {
      const weeksToGoal = calculateWeeksToGoal(timeToGoal)
      if (weeksToGoal > 0) {
        const weeklyWeightChange = weightToGain / weeksToGoal

        // LIMITES SEGUROS DE GANHO POR SEMANA (ajustados por somatótipo)
        let maxWeeklyGain
        if (bodyType.toLowerCase() === "ectomorfo") {
          maxWeeklyGain = Math.min(weeklyWeightChange, 0.75) // Ectomorfo: pode tentar até 0.75kg/semana
        } else if (bodyType.toLowerCase() === "endomorfo") {
          maxWeeklyGain = Math.min(weeklyWeightChange, 0.4) // Endomorfo: máx 0.4kg (ganha gordura fácil)
        } else {
          maxWeeklyGain = Math.min(weeklyWeightChange, 0.5) // Mesomorfo: 0.5kg/semana (padrão)
        }

        dailyCalorieAdjustment = Math.round((maxWeeklyGain * 7700) / 7)

        // LIMITES MÁXIMOS DE SURPLUS (por gênero e somatótipo)
        let maxSurplus
        if (bodyType.toLowerCase() === "ectomorfo") {
          maxSurplus = isFemale ? 700 : 850 // Ectomorfo: pode surplus maior
        } else if (bodyType.toLowerCase() === "endomorfo") {
          maxSurplus = isFemale ? 400 : 500 // Endomorfo: surplus conservador
        } else {
          maxSurplus = isFemale ? 500 : 600 // Mesomorfo: surplus moderado
        }

        dailyCalorieAdjustment = Math.min(dailyCalorieAdjustment, maxSurplus)
      } else {
        // Surplus padrão por somatótipo
        if (bodyType.toLowerCase() === "ectomorfo") {
          dailyCalorieAdjustment = isFemale ? 600 : 700
        } else if (bodyType.toLowerCase() === "endomorfo") {
          dailyCalorieAdjustment = isFemale ? 300 : 400
        } else {
          dailyCalorieAdjustment = isFemale ? 400 : 500
        }
      }
    } else {
      // Surplus padrão por somatótipo
      if (bodyType.toLowerCase() === "ectomorfo") {
        dailyCalorieAdjustment = isFemale ? 600 : 700
      } else if (bodyType.toLowerCase() === "endomorfo") {
        dailyCalorieAdjustment = isFemale ? 300 : 400
      } else {
        dailyCalorieAdjustment = isFemale ? 400 : 500
      }
    }
  } else {
    // ========== MODO: MANUTENÇÃO/RECOMPOSIÇÃO ==========
    console.log(`⚖️ [PRIORITY] Target weight (${targetWeight}kg) ≈ current weight (${weight}kg) = FOLLOW DECLARED GOALS`)

    if (effectiveGoals.includes("perder-peso") || effectiveGoals.includes("emagrecer")) {
      dailyCalorieAdjustment = bodyType.toLowerCase() === "endomorfo" ? -400 : -300
    } else if (effectiveGoals.includes("ganhar-massa") || effectiveGoals.includes("ganhar-peso")) {
      if (bodyType.toLowerCase() === "ectomorfo") {
        dailyCalorieAdjustment = 400
      } else if (bodyType.toLowerCase() === "endomorfo") {
        dailyCalorieAdjustment = 200
      } else {
        dailyCalorieAdjustment = 300
      }
    }
  }

  const safeCalories = Math.round(tdee + dailyCalorieAdjustment)

  // ============================================
  // 5. LIMITES DE SEGURANÇA POR GÊNERO
  // ============================================
  const minCaloriesWomen = trainingDaysPerWeek >= 4 ? 1400 : 1200
  const minCaloriesMen = trainingDaysPerWeek >= 4 ? 1600 : 1400
  const absoluteMinimum = isFemale ? minCaloriesWomen : minCaloriesMen

  let finalSafeCalories = safeCalories
  if (finalSafeCalories < absoluteMinimum) {
    console.log(
      `⚠️ [SAFETY] Calories too low (${finalSafeCalories}), adjusting to minimum safe level (${absoluteMinimum})`,
    )
    finalSafeCalories = absoluteMinimum
  }

  // Nunca abaixo de 110% do TMB
  if (finalSafeCalories < tmb * 1.1) {
    console.log(`⚠️ [SAFETY] Calories below 110% of TMB (${Math.round(tmb * 1.1)}), adjusting for metabolic safety`)
    finalSafeCalories = Math.round(tmb * 1.1)
  }

  // ============================================
  // 6. AJUSTE PARA SUPLEMENTAÇÃO
  // ============================================
  let supplementCalories = 0
  let supplementProtein = 0
  let supplementCarbs = 0
  let supplementFats = 0

  console.log(
    `[v0] Checking supplement data: wantsSupplement=${data.wantsSupplement}, supplementType=${data.supplementType}`,
  )

  if (data.wantsSupplement === "sim" && data.supplementType) {
    if (data.supplementType === "hipercalorico") {
      // Hipercalórico Growth (170g)
      supplementCalories = 615
      supplementProtein = 37
      supplementCarbs = 108
      supplementFats = 3.7
    } else if (data.supplementType === "whey-protein") {
      // Whey Protein Growth (30g)
      supplementCalories = 119
      supplementProtein = 24
      supplementCarbs = 2.3
      supplementFats = 1.5
    }

    console.log(
      `💊 [SUPPLEMENT] Detected ${data.supplementType}: ${supplementCalories} kcal, ${supplementProtein}g protein, ${supplementCarbs}g carbs, ${supplementFats}g fats`,
    )
  } else {
    console.log(`[v0] No supplement detected or not accepted`)
  }

  // Proteína base e gordura base antes de adicionar suplemento
  let proteinBase = 1.6
  let fatsBase = 1.0

  // ============================================
  // 7. MACRONUTRIENTES AJUSTADOS
  // ============================================

  // PROTEÍNA baseada em objetivo + somatótipo + gênero
  if (weightDifference < -0.5) {
    // PERDA DE PESO - mais proteína para preservar massa
    if (bodyType.toLowerCase() === "ectomorfo") {
      proteinBase = isFemale ? 2.0 : 2.2 // Preserva massa facilmente
    } else if (bodyType.toLowerCase() === "mesomorfo") {
      proteinBase = isFemale ? 2.2 : 2.4
    } else if (bodyType.toLowerCase() === "endomorfo") {
      proteinBase = isFemale ? 2.4 : 2.5 // Precisa mais para preservar
    } else {
      proteinBase = isFemale ? 2.0 : 2.2
    }
  } else if (weightDifference > 0.5) {
    // GANHO DE PESO - proteína para construção
    if (bodyType.toLowerCase() === "ectomorfo") {
      proteinBase = isFemale ? 2.3 : 2.3 // Mais difícil ganhar
    } else if (bodyType.toLowerCase() === "mesomorfo") {
      proteinBase = isFemale ? 2.0 : 2.2 // Responde bem
    } else if (bodyType.toLowerCase() === "endomorfo") {
      proteinBase = isFemale ? 1.9 : 2.0 // Ganha mais fácil
    } else {
      proteinBase = isFemale ? 2.0 : 2.2
    }
  } else {
    // MANUTENÇÃO/RECOMPOSIÇÃO
    proteinBase = isFemale ? 1.8 : 2.0
  }

  // GORDURAS baseadas em objetivo + somatótipo + gênero
  if (bodyType.toLowerCase() === "ectomorfo") {
    fatsBase = isFemale ? 1.3 : 1.2 // Tolera bem
  } else if (bodyType.toLowerCase() === "mesomorfo") {
    fatsBase = isFemale ? 1.1 : 1.0
  } else if (bodyType.toLowerCase() === "endomorfo") {
    fatsBase = isFemale ? 1.0 : 0.9 // Controlar um pouco
  } else {
    fatsBase = isFemale ? 1.1 : 1.0
  }

  // ATENÇÃO: Mulheres precisam mínimo de gordura para função hormonal
  if (isFemale && fatsBase < 0.8) {
    fatsBase = 0.8 // Mínimo absoluto para mulheres
    console.log(`⚠️ [FEMALE SAFETY] Fat intake adjusted to minimum safe level (0.8g/kg)`)
  }

  const protein = Math.round(weight * proteinBase)
  const fats = Math.round(weight * fatsBase)

  // Proteína mínima (mais baixa para mulheres)
  const minProtein = Math.round(weight * (isFemale ? 1.6 : 1.8))
  const finalProtein = Math.max(protein, minProtein)

  // A meta diária total inclui a suplementação, quando aceita
const caloriesForMeals = finalSafeCalories - supplementCalories

// Calcular os carboidratos utilizando a meta diária total
const carbs = Math.round(
  (finalSafeCalories - finalProtein * 4 - fats * 9) / 4
)

const finalCarbs = Math.max(carbs, 50) // Minimum 50g of carbs

// Calcular as metas exclusivas das refeições para conferência
const proteinForMeals = finalProtein - supplementProtein
const carbsForMeals = finalCarbs - supplementCarbs
const fatsForMeals = fats - supplementFats

// Calorias aproximadas correspondentes aos macros das refeições
const finalTotalCalories = Math.round(
  proteinForMeals * 4 +
  carbsForMeals * 4 +
  fatsForMeals * 9
)

const finalTotalWithSupplement =
  finalTotalCalories + supplementCalories

console.log(`[v0] Scientific calculation: ${finalSafeCalories} kcal`)
console.log(`[v0] Supplement calories: ${supplementCalories} kcal`)
console.log(`[v0] Calories for meals only: ${caloriesForMeals} kcal`)
console.log(`[v0] Meals total from macros: ${finalTotalCalories} kcal`)
console.log(`[v0] Final total with supplement: ${finalTotalWithSupplement} kcal`)
console.log(`[v0] Should approximately match scientific value: ${finalSafeCalories} kcal`)

  // ============================================
  // 8. LOGS DETALHADOS
  // ============================================
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║  CÁLCULO CIENTÍFICO COMPLETO                              ║
╚═══════════════════════════════════════════════════════════╝

👤 PERFIL:
   Gênero: ${isFemale ? "Feminino" : "Masculino"}
   Somatótipo: ${bodyType || "Não especificado"}
   Peso: ${weight}kg → ${targetWeight}kg (${weightDifference > 0 ? "+" : ""}${weightDifference.toFixed(1)}kg)

🧮 CÁLCULOS BASE:
   TMB: ${Math.round(tmb)} kcal
   Fator Atividade (base): ${baseActivityMultiplier}
   Fator Atividade (ajustado): ${activityMultiplier.toFixed(3)}
   TDEE (inicial): ${Math.round(tmb * activityMultiplier)} kcal
   Ajuste Metabólico: ${(metabolicAdjustment * 100).toFixed(1)}%
   TDEE (final): ${Math.round(tdee)} kcal

🎯 OBJETIVO:
   Ajuste Diário: ${dailyCalorieAdjustment > 0 ? "+" : ""}${dailyCalorieAdjustment} kcal
   Modo: ${weightDifference < -0.5 ? "PERDA DE PESO" : weightDifference > 0.5 ? "GANHO DE PESO" : "MANUTENÇÃO"}

📊 RESULTADO FINAL:
   Calorias (alimentos): ${finalTotalCalories} kcal
   Calorias (suplemento): ${supplementCalories} kcal
   TOTAL FINAL: ${finalTotalWithSupplement} kcal
   Proteína: ${finalProtein}g (${proteinBase.toFixed(1)}g/kg)
   Gorduras: ${fats}g (${fatsBase.toFixed(1)}g/kg)
   Carboidratos: ${finalCarbs}g

💊 SUPLEMENTAÇÃO:
   ${supplementCalories > 0 ? `Suplemento: ${data.supplementType}\n   Calorias do Suplemento: ${supplementCalories} kcal\n   Calorias das Refeições: ${caloriesForMeals} kcal` : "Sem suplementação"}

📊 METAS DE MACROS (REFEIÇÕES APENAS):
   Calorias: ${caloriesForMeals} kcal
   Proteína: ${proteinForMeals}g (${(((proteinForMeals * 4) / caloriesForMeals) * 100).toFixed(1)}%)
   Carboidratos: ${carbsForMeals}g (${(((carbsForMeals * 4) / caloriesForMeals) * 100).toFixed(1)}%)
   Gorduras: ${fatsForMeals}g (${(((fatsForMeals * 9) / caloriesForMeals) * 100).toFixed(1)}%)

📊 TOTAL COM SUPLEMENTO:
   Calorias Totais: ${finalTotalWithSupplement} kcal
   (Deve ser ≈ ${finalSafeCalories} kcal)
  `)

  return {
    finalCalories: finalSafeCalories,
    protein: finalProtein,
    carbs: finalCarbs,
    fats: fats,
    tdee: Math.round(tdee),
    tmb: Math.round(tmb),
    dailyCalorieAdjustment,
    weeksToGoal: timeToGoal ? calculateWeeksToGoal(timeToGoal) : 0,
    metabolicAdjustment: Math.round(metabolicAdjustment * 100),
    supplementCalories,
    supplementProtein,
    supplementCarbs,
    supplementFats,
  }
}

function calculateWeeksToGoal(timeToGoal: string): number {
  try {
    // Parse Brazilian date format (e.g., "10 de dez. de 2025")
    let goalDate: Date

    if (timeToGoal.includes(" de ")) {
      const monthMap: { [key: string]: number } = {
        jan: 0,
        fev: 1,
        mar: 2,
        abr: 3,
        mai: 4,
        jun: 5,
        jul: 6,
        ago: 7,
        set: 8,
        out: 9,
        nov: 10,
        dez: 11,
      }

      const parts = timeToGoal.split(" de ")
      if (parts.length === 3) {
        const day = Number.parseInt(parts[0])
        const monthStr = parts[1].toLowerCase().substring(0, 3)
        const year = Number.parseInt(parts[2])
        const month = monthMap[monthStr]

        if (!isNaN(day) && !isNaN(year) && month !== undefined) {
          goalDate = new Date(year, month, day)
        } else {
          return 0
        }
      } else {
        return 0
      }
    } else {
      goalDate = new Date(timeToGoal)
    }

    const currentDate = new Date()
    const timeDifferenceMs = goalDate.getTime() - currentDate.getTime()

    if (isNaN(timeDifferenceMs) || timeDifferenceMs <= 0) {
      return 0
    }

    const weeksToGoal = Math.max(1, timeDifferenceMs / (1000 * 60 * 60 * 24 * 7))
    return Math.round(weeksToGoal)
  } catch (error) {
    console.error("Error calculating weeks to goal:", error)
    return 0
  }
}
