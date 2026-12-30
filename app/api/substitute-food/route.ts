import { meterAI } from "@/lib/ai-cost-meter"
import { type NextRequest, NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { requireUser } from "@/lib/require-user"
import { foodNameKey, foodPreferenceContext, readAdjustmentMacros, validateAdjustmentFood, validateAdjustmentMeal } from "@/lib/food-adjustment-validation"
import { mealCulinaryErrors, MEAL_COMPOSITION_GUIDANCE, MAX_RICE_GRAMS_PER_MEAL, getMealFoodLimit, NUTRITION_TARGET_TOLERANCE } from "@/lib/plan-optimization-rules"
import { restrictedDietPrompt, restrictedFoodErrors, foodRestrictionProfile, exactRestrictedFood, foodFromCatalog, RESTRICTION_REVIEW_MESSAGE } from "@/lib/verified-food-catalog"
import { explicitFoodWeightGrams } from "@/lib/plan-optimization-rules"
import { generateText } from "ai"
import { openai } from "@ai-sdk/openai"

export async function POST(request: NextRequest) {
  try {
    console.log("[v0] Substitute-food API called")

    let requestData
    try {
      requestData = await request.json()
    } catch (jsonError) {
      console.error("[v0] Invalid JSON in request:", jsonError)
      return NextResponse.json({ error: "JSON inválido na requisição" }, { status: 400 })
    }

    const { type, currentItem, targetMacros, userPreferences, mealContext, mealFoods } = requestData || {}

    if (!["food", "meal"].includes(type) || !currentItem || !targetMacros ||
        typeof mealContext !== "string" || !mealContext.trim() || !Array.isArray(mealFoods)) {
      return NextResponse.json({ error: "Parâmetros obrigatórios ausentes ou inválidos." }, { status: 400 })
    }
    const normalizedMacros = readAdjustmentMacros(targetMacros)
    if (!normalizedMacros) {
      return NextResponse.json({ error: "Macros alvo inválidos." }, { status: 400 })
    }

    const identity = await requireUser(request)
    if (identity instanceof Response) return identity
    if (!adminDb) return NextResponse.json({ error: "Dados do quiz indisponíveis." }, { status: 503 })
    const userId = identity.uid
    const userDoc = await adminDb.collection("users").doc(userId).get()
    const userData = userDoc.data() || {}
    const savedQuiz = userData.quizData ?? (await adminDb.collection("leads").doc(userId).get()).data()?.quizData
    const quiz = { ...savedQuiz, allergyDetails:[savedQuiz?.allergyDetails,userData.personalData?.allergies] }
    const profile = foodRestrictionProfile(quiz,userPreferences)
    if(profile.unresolved.length) return NextResponse.json({error: RESTRICTION_REVIEW_MESSAGE}, {status:422})
    const preferenceContext = foodPreferenceContext(quiz, userPreferences)

    const expensiveIngredientsInBrazil = [
      "grão-de-bico",
      "grão de bico",
      "chickpea",
      "quinoa",
      "cogumelo",
      "cogumelos",
      "mushroom",
      "mushrooms",
      "açaí",
      "acai",
    ]

    const allergiesAndRestrictions = [
      preferenceContext,
      restrictedDietPrompt(quiz,userPreferences),
      `IMPORTANTE: Evite COMPLETAMENTE estes ingredientes (caros no Brasil): ${expensiveIngredientsInBrazil.join(", ")}. 
      Prefira alimentos brasileiros acessíveis e comuns que estejam permitidos pelas restrições e referências registradas.`,
    ].filter(Boolean)

    // Extrair nomes dos alimentos já presentes na refeição
    const existingFoodNames = (mealFoods || [])
      .map((food: any) => foodNameKey(typeof food === "string" ? food : food?.name))
      .filter(Boolean)

    const foodsInMealStr = existingFoodNames.length > 0 ? existingFoodNames.join(", ") : "nenhum"

    const prompt =
      type === "food"
        ? `Substitua este alimento por outro equivalente em macros:

ALIMENTO ATUAL: ${currentItem.name || currentItem} (${normalizedMacros.calories} kcal)
MACROS ALVO: ${normalizedMacros.protein}g proteína, ${normalizedMacros.carbs}g carboidratos, ${normalizedMacros.fats}g gorduras
REFEIÇÃO: ${mealContext}
ALIMENTOS JÁ NA REFEIÇÃO: ${foodsInMealStr}

REGRAS OBRIGATÓRIAS:
1. NÃO REPITA alimentos já presentes na refeição (${foodsInMealStr})
2. NÃO SUGIRA alimentos compostos (Ex: "iogurte com mel", "pão com queijo", "frango com brócolis")
   - Sugestões devem ser de UM ÚNICO alimento apenas
   - Se o alimento é uma mistura, retorne apenas o componente principal
3. Prefira alimentos simples e individuais para fácil medição, informe quantidade real e valores proporcionais; não copie os macros alvo se o alimento não os tiver.
4. RESTRIÇÕES: ${allergiesAndRestrictions.join(" | ")}
5. Sugira algo que combine com os ingredientes já presentes e o horário; se for arroz, use peso pronto/cozido e não exceda ${MAX_RICE_GRAMS_PER_MEAL}g de arroz na refeição.
${MEAL_COMPOSITION_GUIDANCE}

Retorne JSON usando valores nutricionais reais estimados para a quantidade sugerida. Os nomes dos campos e tipos abaixo são o formato, não valores a copiar. Substitua todos os marcadores por valores JSON válidos:
{
  "substitutes": [
    {
      "name": "Nome do alimento SIMPLES (um único item)",
      "quantity": "quantidade mensurável",
      "calories": NÚMERO,
      "protein": "Xg",
      "carbs": "Xg",
      "fats": "Xg",
      "reason": "Motivo da substituição"
    }
  ]
}`
        : `Substitua esta refeição completa por outra equivalente em macros:

REFEIÇÃO ATUAL: ${mealContext}
ALIMENTOS: ${JSON.stringify(currentItem)}
MACROS TOTAIS: ${normalizedMacros.calories} kcal, ${normalizedMacros.protein}g proteína, ${normalizedMacros.carbs}g carboidratos, ${normalizedMacros.fats}g gorduras
RESTRIÇÕES: ${allergiesAndRestrictions.join(" | ")}

REGRAS OBRIGATÓRIAS:
1. Cada alimento deve ser SIMPLES e INDIVIDUAL (nunca compostos como "iogurte com mel")
2. Facilitar a medição - cada item deve ser mensurável separadamente
3. Evite alimentos caros no Brasil. Para esta refeição, use de 1 a ${getMealFoodLimit(mealContext)} alimentos, apenas os necessários. Informe quantidade real e nutrientes de cada um. Se não puder propor refeição equivalente, não invente dados.
4. A soma dos alimentos deve ficar dentro de ±${NUTRITION_TARGET_TOLERANCE * 100}% de CADA meta individual: calorias, proteínas, carboidratos e gorduras. Uma meta zero exige soma zero. Ajuste a escolha e as porções dos alimentos, nunca seus valores nutricionais artificialmente. Confira as quatro somas antes de responder.
${MEAL_COMPOSITION_GUIDANCE}

Retorne JSON com nova refeição equivalente. Informe os valores de cada alimento na quantidade proposta. Os campos ilustram tipos e não são valores a copiar. Substitua todos os marcadores por valores JSON válidos:
{
  "meal": {
    "name": "${mealContext}",
    "time": "07:00",
    "foods": [
      {
        "name": "Nome do alimento SIMPLES 1",
        "quantity": "quantidade mensurável",
        "calories": NÚMERO,
        "protein": "Xg",
        "carbs": "Xg",
        "fats": "Xg"
      },
      {
        "name": "Nome do alimento SIMPLES 2", 
        "quantity": "quantidade mensurável",
        "calories": NÚMERO,
        "protein": "Xg",
        "carbs": "Xg",
        "fats": "Xg"
      }
    ],
    "totalCalories": SOMA_CALORIAS,
    "totalProtein": "SOMA_PROTEINA_g",
    "totalCarbs": "SOMA_CARBOIDRATOS_g",
    "totalFats": "SOMA_GORDURAS_g"
  }
}`

    console.log("[v0] Calling OpenAI...")

    let substitutionData
    // Allow a single corrective attempt for a full meal; never save invalid candidates.
    const maxAttempts = type === "meal" || profile.active ? 2 : 1
    let correction = ""
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let aiResponse
      try {
        const result = await meterAI(identity.uid, "food_substitution", "gpt-4o", userData, () => generateText({
          model: openai("gpt-4o"),
          prompt: attempt === 1 ? prompt : prompt + `\nCORREÇÃO: A proposta anterior foi rejeitada. Motivo(s): ${correction}. Refaça a refeição completa, confira as quatro somas usando as porções reais e respeite todas as restrições. Não copie os totais alvo; retorne o JSON completo.`,
          temperature: attempt === 1 ? 0.7 : 0.3,
          maxTokens: 1000,
        }))
        aiResponse = result.text
      } catch (aiError) {
        console.error("[v0] OpenAI API error:", aiError)
        return NextResponse.json({ error: "Erro na API de IA" }, { status: 500 })
      }

      let candidate
      try {
        const jsonMatch = aiResponse.match(/\{[\s\S]*\}/)
        candidate = JSON.parse(jsonMatch ? jsonMatch[0] : aiResponse)
      } catch {
        if (type === "food") return NextResponse.json({ error: "A IA não retornou um substituto válido. Nenhum alimento foi alterado." }, { status: 422 })
        correction = "JSON inválido ou incompleto"
        continue
      }

      // Recompute restricted catalog portions from the table, not AI guesses;
      // reject mismatched preparation IDs and unidentifiable ingredients.
      const verifyFood = (food:any) => {
        if(!profile.active) return food
        const entry=exactRestrictedFood(food,quiz,userPreferences)
        const grams=explicitFoodWeightGrams(food?.quantity)
        if(!entry||grams===null||!Number.isSafeInteger(grams)) return null
        try { return {...foodFromCatalog(entry,grams),reason:"Preparação verificada no catálogo; confira rótulo e contaminação cruzada."} } catch { return null }
      }
      if (type === "food") {
        const existing = new Set(mealFoods.map((food: any) => foodNameKey(typeof food === "string" ? food : food?.name)))
        const remaining = mealFoods.filter((f: any) => foodNameKey(typeof f === "string" ? f : f?.name) !== foodNameKey(currentItem?.name || currentItem))
        const beforeErrors = new Set(mealCulinaryErrors({name:mealContext,foods:remaining}))
        const substitutes = Array.isArray(candidate?.substitutes)
          ? candidate.substitutes.map(verifyFood).map(validateAdjustmentFood).filter((food: any) => food && !existing.has(foodNameKey(food.name)) &&
            mealCulinaryErrors({name:mealContext,foods:[...remaining,food]}).every(error=>beforeErrors.has(error)))
          : []
        const uniqueSubstitutes = substitutes.filter((food: any, index: number) =>
          substitutes.findIndex((other: any) => foodNameKey(other.name) === foodNameKey(food.name)) === index)
        if (uniqueSubstitutes.length) {
          substitutionData = { substitutes: uniqueSubstitutes }
          break
        }
        correction = "Alimentos incompatíveis, repetidos ou sem porções verificáveis"
      } else {
        const prepared = profile.active && Array.isArray(candidate?.meal?.foods) ?
          {...candidate.meal,foods:candidate.meal.foods.map(verifyFood)} : candidate?.meal
        const { meal, errors } = validateAdjustmentMeal(prepared, mealContext, normalizedMacros)
        const restrictionErrors=restrictedFoodErrors(meal?.foods??[],quiz,userPreferences)
        if (meal && !restrictionErrors.length) {
          substitutionData = { meal }
          break
        }
        correction = [...errors,...restrictionErrors].join("; ")
        console.warn("[SUBSTITUTE MEAL] Candidate failed validation", { attempt })
      }
    }

    if (!substitutionData) {
      return NextResponse.json({
        error: type === "meal"
          ? `Não foi encontrada uma refeição equivalente dentro da margem de ${NUTRITION_TARGET_TOLERANCE * 100}% para calorias e cada macro. A refeição original foi preservada.`
          : "Nenhum alimento equivalente válido foi encontrado.",
      }, { status: 422 })
    }

    try {
      await adminDb.collection("users").doc(userId).collection("substitutions").add({
        type,
        originalItem: currentItem,
        substitution: substitutionData,
        targetMacros,
        mealContext,
        timestamp: new Date(),
      })
    } catch (logError) {
      console.error("[v0] Error saving substitution log:", logError)
      // Don't fail the request for logging errors
    }

    console.log("[v0] Substitution successful")

    if (type === "meal") {
      return NextResponse.json({
        success: true,
        substitution: {
          newMeal: substitutionData.meal, // Frontend expects newMeal field
        },
        type,
      })
    } else {
      return NextResponse.json({
        success: true,
        substitution: substitutionData,
        type,
      })
    }
  } catch (error) {
    console.error("[v0] Unexpected error in substitute-food API:", error instanceof Error ? error.name : "Error")
    return NextResponse.json(
      {
        error: "Erro interno do servidor",

      },
      { status: 500 },
    )
  }
}

