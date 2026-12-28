import { type NextRequest, NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { requireUser } from "@/lib/require-user"
import { foodNameKey, foodPreferenceContext, readAdjustmentMacros, validateAdjustmentFood } from "@/lib/food-adjustment-validation"
import { mealCulinaryErrors, MEAL_COMPOSITION_GUIDANCE } from "@/lib/plan-optimization-rules"
import { generateText } from "ai"
import { openai } from "@ai-sdk/openai"

export async function POST(request: NextRequest) {
  try {
    console.log("[v0] Add-food-to-meal API called")

    let requestData
    try {
      requestData = await request.json()
    } catch (jsonError) {
      console.error("[v0] Invalid JSON in request:", jsonError)
      return NextResponse.json({ error: "JSON inválido na requisição" }, { status: 400 })
    }

    const { foodName, mealContext, mealFoods, availableMacros, userPreferences } = requestData || {}

    if (typeof foodName !== "string" || !foodName.trim() || typeof mealContext !== "string" || !mealContext.trim() || !availableMacros || (mealFoods != null && !Array.isArray(mealFoods))) {
      return NextResponse.json(
        { error: "Parâmetros obrigatórios ausentes: foodName, mealContext, availableMacros" },
        { status: 400 }
      )
    }

    const credit = readAdjustmentMacros(availableMacros)
    if (!credit) return NextResponse.json({ error: "Macros disponíveis inválidos." }, { status: 400 })
    const identity = await requireUser(request)
    if (identity instanceof Response) return identity
    if (!adminDb) return NextResponse.json({ error: "Dados do quiz indisponíveis." }, { status: 503 })
    const userDoc = await adminDb.collection("users").doc(identity.uid).get()
    const quiz = userDoc.data()?.quizData ?? (await adminDb.collection("leads").doc(identity.uid).get()).data()?.quizData
    const preferenceContext = foodPreferenceContext(quiz, userPreferences)

    // Extrair nomes dos alimentos já presentes
    const existingFoodNames = (mealFoods || [])
      .map((food) => (typeof food === "string" ? food : food?.name || ""))
      .filter(Boolean)
      .map((name) => name.toLowerCase())

    const badFoods = [
      "refrigerante",
      "refrigerante de cola",
      "refrigerante açucarado",
      "sorvete",
      "chocolate",
      "doces",
      "docinhos",
      "salgados",
      "batatas fritas",
      "cheetos",
      "doritos",
      "pizza",
      "hambúrguer",
      "chiclete",
      "chiclete açucarado",
      "cerveja",
      "destilado",
      "vodka",
      "rum",
      "whisky",
    ]

    const foodNameLower = foodName.toLowerCase()
    const isBadFood = badFoods.some((bad) => foodNameLower.includes(bad))

    if (isBadFood) {
      return NextResponse.json({
        success: true,
        canAdd: false,
        message: "Infelizmente esse alimento não encaixa. Escolha algo mais saudável!",
        reason: "unhealthy",
      })
    }

    const prompt = `Você é um nutricionista verificando se um alimento pode ser adicionado a uma refeição.

NOVO ALIMENTO PARA ADICIONAR: "${foodName}"
REFEIÇÃO ATUAL: ${mealContext}
ALIMENTOS JÁ NA REFEIÇÃO: ${existingFoodNames.length > 0 ? existingFoodNames.join(", ") : "nenhum"}
MACROS DISPONÍVEIS (macroCredit): ${credit.calories} kcal, ${credit.protein}g proteína, ${credit.carbs}g carboidrato, ${credit.fats}g gordura
${preferenceContext}

REGRAS:
1. Se o alimento é SIMPLES e SAUDÁVEL, considere adicioná-lo
2. Se é alimento COMPOSTO (ex: "iogurte com mel"), REJEITE com "Alimento composto não é permitido"
3. Se já existe algo similar na refeição, REJEITE
4. Se é algo NÃO SAUDÁVEL (frituras, ultra processado, muito açúcar), REJEITE com "Alimento não é saudável"
5. Se precisa de MUITA quantidade e não cabe nos macros, REJEITE
6. Prefira alimentos simples e individuais para fácil medição. Informe a quantidade positiva real e os nutrientes correspondentes, sem preencher macros artificialmente.
${MEAL_COMPOSITION_GUIDANCE}

Se ACEITAR, retorne JSON:
{
  "canAdd": true,
  "message": "Sim, é possível!",
  "food": {
    "name": "${foodName}",
    "quantity": "XYZg",
    "calories": NUMBER,
    "protein": "Xg",
    "carbs": "Xg",
    "fats": "Xg",
    "reason": "Motivo da adição"
  }
}

Se REJEITAR, retorne JSON:
{
  "canAdd": false,
  "message": "Infelizmente esse alimento não encaixa",
  "reason": "Motivo breve (ex: Alimento composto, Muito calórico, Muito similar ao já adicionado, etc)"
}`

    const response = await generateText({
      model: openai("gpt-4o"),
      prompt,
      temperature: 0.3,
      maxTokens: 500,
    })



    let result
    try {
      const jsonMatch = response.text.match(/\{[\s\S]*\}/)
      if (!jsonMatch) {

        throw new Error("Sem JSON na resposta")
      }
      result = JSON.parse(jsonMatch[0])

    } catch (e) {

      result = null
    }

    if (!result || typeof result.canAdd !== "boolean") {
      console.error("[v0] Invalid result from AI")
      return NextResponse.json(
        { error: "Resposta inválida da IA. Nenhum alimento foi alterado." },
        { status: 422 }
      )
    }

    if (!result.canAdd) {
      return NextResponse.json({
        success: true,
        canAdd: false,
        message: typeof result.message === "string" ? result.message : "Este alimento não se encaixa.",
        ...(typeof result.reason === "string" ? { reason: result.reason } : {}),
      })
    }
    const food = validateAdjustmentFood(result.food)
    const existing = new Set((mealFoods || []).map((item: any) => foodNameKey(typeof item === "string" ? item : item?.name)))
    if (!food || existing.has(foodNameKey(food.name))) {
      return NextResponse.json({ error: "A IA não retornou alimento e quantidade válidos. Nenhuma alteração foi feita." }, { status: 422 })
    }
    const priorErrors = new Set(mealCulinaryErrors({ name: mealContext, foods: mealFoods || [] }))
    const culinaryErrors = mealCulinaryErrors({ name: mealContext, foods: [...(mealFoods || []), food] })
      .filter(error => !priorErrors.has(error))
    if (culinaryErrors.length) return NextResponse.json({
      success: true, canAdd: false, message: culinaryErrors.join(" "),
    })
    return NextResponse.json({
      success: true,
      canAdd: true,
      message: typeof result.message === "string" ? result.message : "Alimento sugerido.",
      food,
    })
  } catch (error) {
    console.error("[v0] Erro ao adicionar alimento:", error)
    return NextResponse.json(
      { error: "Erro ao processar requisição" },
      { status: 500 }
    )
  }
}

