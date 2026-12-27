import { type NextRequest, NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { requireUser } from "@/lib/require-user"
import { foodNameKey, foodPreferenceContext, readAdjustmentMacros, validateAdjustmentFood, validateAdjustmentMeal } from "@/lib/food-adjustment-validation"
import { MEAL_COMPOSITION_GUIDANCE, MAX_RICE_GRAMS_PER_MEAL, getMealFoodLimit } from "@/lib/plan-optimization-rules"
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
    const quiz = userData.quizData ?? (await adminDb.collection("leads").doc(userId).get()).data()?.quizData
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
      `IMPORTANTE: Evite COMPLETAMENTE estes ingredientes (caros no Brasil): ${expensiveIngredientsInBrazil.join(", ")}. 
      Prefira alimentos acessíveis e comuns no Brasil como: ovos, frango, arroz, feijão, batata, banana, maçã, cenoura, brócolis, carne vermelha, iogurte, leite, pão, batata doce.`,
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

    let aiResponse
    try {
      const result = await generateText({
        model: openai("gpt-4o"),
        prompt,
        temperature: 0.7,
        maxTokens: 1000,
      })
      aiResponse = result.text
    } catch (aiError) {
      console.error("[v0] OpenAI API error:", aiError)
      return NextResponse.json(
        {
          error: "Erro na API de IA",

        },
        { status: 500 },
      )
    }



    let substitutionData
    try {
      // Clean the response to extract JSON
      const jsonMatch = aiResponse.match(/\{[\s\S]*\}/)
      const jsonString = jsonMatch ? jsonMatch[0] : aiResponse
      substitutionData = JSON.parse(jsonString)
    } catch {
      return NextResponse.json({ error: "A IA não retornou um substituto válido. Nenhum alimento foi alterado." }, { status: 422 })
    }

    if (type === "food") {
      const existing = new Set(mealFoods.map((food: any) => foodNameKey(typeof food === "string" ? food : food?.name)))
      const substitutes = Array.isArray(substitutionData?.substitutes)
        ? substitutionData.substitutes.map(validateAdjustmentFood).filter((food: any) => food && !existing.has(foodNameKey(food.name)))
        : []
      const uniqueSubstitutes = substitutes.filter((food: any, index: number) =>
        substitutes.findIndex((other: any) => foodNameKey(other.name) === foodNameKey(food.name)) === index)
      if (!uniqueSubstitutes.length) {
        return NextResponse.json({ error: "Nenhum alimento equivalente válido foi encontrado." }, { status: 422 })
      }
      substitutionData = { substitutes: uniqueSubstitutes }
    } else {
      const meal = validateAdjustmentMeal(substitutionData?.meal, mealContext)
      if (!meal) return NextResponse.json({ error: "Nenhuma refeição válida foi encontrada." }, { status: 422 })
      substitutionData = { meal }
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

