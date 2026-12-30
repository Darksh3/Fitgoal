"use client"

import { useEffect, useState } from "react"
import { useAuthState } from "react-firebase-hooks/auth"
import { auth, db } from "@/lib/firebaseClient"
import { doc, getDoc, updateDoc } from "firebase/firestore"
import styles from "../premium-pages.module.css"
import { Badge } from "@/components/ui/badge"
import { Clock, RefreshCw, Replace, Download, Plus, RotateCcw, Trash2, Flame, PieChart } from "lucide-react"
import ProtectedRoute from "@/components/protected-route"
import { NutritionRing, MacroIndicator } from "@/components/fitgoal-nutrition-indicators"
import { Button } from "@/components/ui/button"
import { StyledButton } from "@/components/ui/styled-button"
import { useRouter } from "next/navigation"
import type { Meal, DietPlan } from "@/types"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { FoodAutocomplete } from "@/components/food-autocomplete"
import { addToMacroCredit, hasMacroCredit, spendMacroCredit, transferMacroCreditToNextMeal } from "@/lib/macroCreditUtils"
import { MacroCreditDisplay } from "@/components/macro-credit-display"
import { validateAISuggestions } from "@/lib/foodValidation"
import { calculateScientificCalories } from "@/lib/calorieCalculator"
import { dietPreferences, formattedNutrition, mealNutrition, nutritionNumber, planNutrition, readNutrition, supplementQuantity, visibleMealFoods, type ManualDietAdjustments } from "@/lib/client-plan-view"

export default function DietPage() {
  const [isHydrated, setIsHydrated] = useState(false)

  console.log("[v0] DietPage component rendering")

  const [user, authLoading] = useAuthState(auth)
  const [dietPlan, setDietPlan] = useState<DietPlan | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [replacingMeal, setReplacingMeal] = useState<number | null>(null)
  const [replacingFood, setReplacingFood] = useState<{ mealIndex: number; foodIndex: number } | null>(null)
  const [addingFood, setAddingFood] = useState<{ mealIndex: number; foodIndex: number } | null>(null)
  const [addFoodInput, setAddFoodInput] = useState("")
  const [addFoodMessage, setAddFoodMessage] = useState<{ text: string; type: "success" | "error" } | null>(null)
  const [isSubmittingFood, setIsSubmittingFood] = useState(false)
  const [recommendedFood, setRecommendedFood] = useState<any>(null)
  const [recommendedCreditFunded, setRecommendedCreditFunded] = useState(false)
  const [userPreferences, setUserPreferences] = useState<any>(null)
  const [quizData, setQuizData] = useState<any>(null)
  const [manualAdjustments, setManualAdjustments] = useState<ManualDietAdjustments>({ addedFoods: [], removedFoods: [] })
  const [scientificTarget, setScientificTarget] = useState<number | null>(null)
  const [macroTargets, setMacroTargets] = useState<{protein:number|null;carbs:number|null;fats:number|null}>({protein:null,carbs:null,fats:null})
  const [loadedUid, setLoadedUid] = useState<string | null>(null)
  const [needsReview, setNeedsReview] = useState(false)
  const [showAddFoodModal, setShowAddFoodModal] = useState(false)
  const [foodSearchInput, setFoodSearchInput] = useState("")
  const [newFood, setNewFood] = useState({
    name: "",
    calories: "",
    protein: "",
    carbs: "",
    fats: "",
    mealIndex: 0,
  })
  const [editingFood, setEditingFood] = useState<{
    mealIndex: number
    foodIndex: number
    food: any
    isSupplement?: boolean
  } | null>(null)
  const router = useRouter()

  useEffect(() => {
    setIsHydrated(true)
  }, [])

  const saveManualAdjustments = async (changes: ManualDietAdjustments) => {
    if (!user || auth.currentUser?.uid !== user.uid) throw new Error("Sessão inválida")
    await updateDoc(doc(db, "users", user.uid), {
      manualDietAdjustments: changes,
      "finalResults.valuesMatch": false,
      "finalResults.macrosMatch": false,
      updatedAt: new Date().toISOString(),
    })
    if (auth.currentUser?.uid === user.uid) {
      setManualAdjustments(changes)
      setNeedsReview(true)
    }
  }

  const handleAddFood = async () => {
    const values = readNutrition(newFood)
    if (!newFood.name.trim() || Object.values(values).some(value => value === null) ||
        !dietPlan?.meals[newFood.mealIndex]) {
      alert("Informe nome, calorias, proteínas, carboidratos e gorduras válidos para a refeição.")
      return
    }
    const foodToAdd = {
      name: newFood.name,
      calories: values.calories!,
      protein: values.protein!,
      carbs: values.carbs!,
      fats: values.fats!,
      mealIndex: newFood.mealIndex,
    }
    const updatedAdjustments = {
      ...manualAdjustments,
      addedFoods: [...manualAdjustments.addedFoods, foodToAdd],
    }
    try {
      await saveManualAdjustments(updatedAdjustments)
      setNewFood({ name: "", calories: "", protein: "", carbs: "", fats: "", mealIndex: 0 })
      setFoodSearchInput("")
      setShowAddFoodModal(false)
    } catch {
      setError("Não foi possível salvar o alimento. Tente novamente.")
    }
  }

  const handleRemoveFood = async (mealIndex: number, foodIndex: number) => {
    console.log("[v0] Removing food at indices:", { mealIndex, foodIndex, totalFoods: dietPlan?.meals[mealIndex]?.foods.length })
    
    if (!dietPlan?.meals[mealIndex]?.foods[foodIndex]) {
      console.warn("[v0] Food not found at index:", { mealIndex, foodIndex })
      return
    }

    const foodToRemove = dietPlan.meals[mealIndex].foods[foodIndex]
    const foodMacros = readNutrition(foodToRemove)

    console.log("[v0] Food to remove:", { foodToRemove, foodMacros, foodIndex })

    // Clonar a refeição antes de removê-la; o crédito é registrado separadamente.
    const updatedMeals = [...dietPlan.meals]
    const currentMeal = updatedMeals[mealIndex]
    const mealCopy = {
      ...currentMeal,
      foods: [...currentMeal.foods],
      ...(currentMeal.macroCredit ? { macroCredit: { ...currentMeal.macroCredit } } : {}),
    }
    const credited = Object.values(foodMacros).every(value => value !== null)
      ? addToMacroCredit(mealCopy, {
          calories: foodMacros.calories!, protein: foodMacros.protein!,
          carbs: foodMacros.carbs!, fats: foodMacros.fats!,
        })
      : mealCopy
    credited.foods.splice(foodIndex, 1)
    updatedMeals[mealIndex] = credited

    const updatedDietPlan = { ...dietPlan, meals: updatedMeals }
    const removedFood = {
      mealIndex,
      foodIndex: -1, // Já excluído de foods; histórico não é descontado novamente.
      name: typeof foodToRemove === "string" ? foodToRemove : foodToRemove.name || `Alimento ${foodIndex + 1}`,
      calories: foodMacros.calories ?? 0,
      macros: foodMacros,
    }
    const updatedAdjustments = {
      ...manualAdjustments,
      removedFoods: [
        ...manualAdjustments.removedFoods.map(record =>
          record.mealIndex === mealIndex && record.foodIndex > foodIndex
            ? { ...record, foodIndex: record.foodIndex - 1 }
            : record),
        removedFood,
      ],
    }
    try {
      await saveDietPlan(updatedDietPlan, updatedAdjustments)
    } catch (error) {
      console.error("[v0] Erro ao salvar ajustes de dieta:", error)
      setError("Não foi possível remover o alimento. Tente novamente.")
    }
  }

  const handleEditFood = async () => {
    if (!editingFood || !dietPlan) return

    try {
      const validateNumber = (value: any, fieldName: string): number => {
        const num = nutritionNumber(value)
        if (num === null) {
          console.error(`[v0] Invalid ${fieldName}:`, value)
          throw new Error(`Valor inválido para ${fieldName}`)
        }
        return num
      }

      console.log("[v0] Editing food:", editingFood)

      if (editingFood.isSupplement) {
        // Edit supplement
        const updatedSupplements = [...(dietPlan.supplements || [])]

        const calories = validateNumber(editingFood.food.calories, "calorias")
        const protein = validateNumber(editingFood.food.protein, "proteínas")
        const carbs = validateNumber(editingFood.food.carbs, "carboidratos")
        const fat = validateNumber(editingFood.food.fats, "gorduras")

        updatedSupplements[editingFood.foodIndex] = {
          ...updatedSupplements[editingFood.foodIndex],
          name: editingFood.food.name,
          quantity: editingFood.food.quantity ?? editingFood.food.portion ?? "",
          portion: editingFood.food.quantity ?? editingFood.food.portion ?? "",
          calories,
          protein,
          carbs,
          fat,
          fats: fat,
        }

        console.log("[v0] Updated supplement:", updatedSupplements[editingFood.foodIndex])

        const updatedDietPlan = {
          ...dietPlan,
          supplements: updatedSupplements,
        }

        await saveDietPlan(updatedDietPlan)
      } else {
        // Edit regular food
        const updatedMeals = [...dietPlan.meals]
        const originalMeal = updatedMeals[editingFood.mealIndex]
        const meal = {
          ...originalMeal,
          foods: [...originalMeal.foods],
          ...(originalMeal.macroCredit ? { macroCredit: { ...originalMeal.macroCredit } } : {}),
        }
        updatedMeals[editingFood.mealIndex] = meal
        const originalFood = meal.foods[editingFood.foodIndex]

        const calories = validateNumber(editingFood.food.calories, "calorias")
        const protein = validateNumber(editingFood.food.protein, "proteínas")
        const carbs = validateNumber(editingFood.food.carbs, "carboidratos")
        const fats = validateNumber(editingFood.food.fats, "gorduras")

        // Só derive crédito quando os valores originais forem conhecidos.
        const originalMacros = readNutrition(originalFood)
        if (Object.values(originalMacros).every(value => value !== null)) {
          const difference = {
            calories: Math.max(0, originalMacros.calories! - calories),
            protein: Math.max(0, originalMacros.protein! - protein),
            carbs: Math.max(0, originalMacros.carbs! - carbs),
            fats: Math.max(0, originalMacros.fats! - fats),
          }
          if (Object.values(difference).some(value => value > 0)) {
            updatedMeals[editingFood.mealIndex] = addToMacroCredit(meal, difference)
          }
        }

        // Update the food with new values
        const updatedMeal = updatedMeals[editingFood.mealIndex]
        if (typeof updatedMeal.foods[editingFood.foodIndex] === "string") {
          // Convert string to object format
          updatedMeal.foods[editingFood.foodIndex] = {
            name: editingFood.food.name,
            quantity: editingFood.food.quantity,
            calories,
            protein,
            carbs,
            fats,
          }
        } else {
          // Update existing object
          const existingFood = updatedMeal.foods[editingFood.foodIndex]
          updatedMeal.foods[editingFood.foodIndex] = {
            ...(typeof existingFood === "object" ? existingFood : {}),
            name: editingFood.food.name,
            quantity: editingFood.food.quantity,
            calories,
            protein,
            carbs,
            fats,
          }
        }

        console.log("[v0] Updated food:", updatedMeal.foods[editingFood.foodIndex])
        console.log("[v0] Meal macroCredit after edit:", updatedMeal.macroCredit)

        const updatedDietPlan = {
          ...dietPlan,
          meals: updatedMeals,
        }

        await saveDietPlan(updatedDietPlan)
      }

      setEditingFood(null)
    } catch (error) {
      console.error("[v0] Error editing food:", error)
      const errorMessage = error instanceof Error ? error.message : "Erro ao editar alimento. Tente novamente."
      setError(errorMessage)
    }
  }

  const calculateMealCalories = (meal: Meal, mealIndex: number) =>
    formattedNutrition(mealNutrition(meal, mealIndex, manualAdjustments)).calories

  useEffect(() => {
    if (!isHydrated || authLoading) return
    setLoadedUid(null)
    setDietPlan(null)
    setQuizData(null)
    setUserPreferences(null)
    setManualAdjustments({ addedFoods: [], removedFoods: [] })
    setScientificTarget(null)
    setMacroTargets({protein:null,carbs:null,fats:null})
    setNeedsReview(false)
    setError(null)
    if (!user) {
      setLoading(false)
      return
    }
    let cancelled = false
    const uid = user.uid
    const stillCurrent = () => !cancelled && auth.currentUser?.uid === uid
    const fetchDietPlan = async () => {
      setLoading(true)
      try {
        const userDocSnap = await getDoc(doc(db, "users", uid))
        if (!stillCurrent()) return
        const userData = userDocSnap.data()
        const valid = (plan: any) => Array.isArray(plan?.meals) && plan.meals.length > 0
        let selected = [userData?.dietPlan, userData?.plans?.dietPlan].find(valid)
        let quiz = userData?.quizData
        let profile = userData || {}
        if (!selected || !quiz) {
          const leadDoc = await getDoc(doc(db, "leads", uid))
          if (!stillCurrent()) return
          const lead = leadDoc.data()
          if (!selected) selected = [lead?.dietPlan, lead?.plans?.dietPlan].find(valid)
          if (!quiz) {
            quiz = lead?.quizData
            profile = lead || profile
          }
        }
        setQuizData(quiz || null)
        setUserPreferences(dietPreferences(quiz, profile))
        setDietPlan(selected || null)
        const adjustments = userData?.manualDietAdjustments
        if (adjustments) setManualAdjustments({
          addedFoods: Array.isArray(adjustments.addedFoods) ? adjustments.addedFoods : [],
          removedFoods: Array.isArray(adjustments.removedFoods) ? adjustments.removedFoods : [],
        })
        setScientificTarget(nutritionNumber(userData?.scientificCalculations?.finalCalories) ??
          nutritionNumber(userData?.finalResults?.scientificTarget) ?? nutritionNumber(quiz?.calorieGoal))
        setMacroTargets({protein:nutritionNumber(userData?.scientificCalculations?.protein),carbs:nutritionNumber(userData?.scientificCalculations?.carbs),fats:nutritionNumber(userData?.scientificCalculations?.fats)})
        setNeedsReview(userData?.finalResults?.valuesMatch === false || userData?.finalResults?.macrosMatch === false)
        if (!selected) setError("Nenhum plano de dieta encontrado. Tente gerar a dieta novamente.")
      } catch (err) {
        if (!stillCurrent()) return
        console.error("[v0] Error fetching diet plan:", err)
        setError("Erro ao carregar o plano de dieta")
      } finally {
        if (stillCurrent()) {
          setLoadedUid(uid)
          setLoading(false)
        }
      }
    }
    fetchDietPlan()
    return () => { cancelled = true }
  }, [user, isHydrated, authLoading])

  if (!isHydrated || authLoading || (user && loadedUid !== user.uid)) {
    return null
  }

  if (!user) return <ProtectedRoute><div /></ProtectedRoute>

  console.log("[v0] About to render, loading:", loading, "error:", error)

  const saveDietPlan = async (updatedDietPlan: DietPlan, changes?: ManualDietAdjustments) => {
    if (!user || auth.currentUser?.uid !== user.uid) throw new Error("Sessão inválida")
    try {
      const userDocRef = doc(db, "users", user.uid)
      // A edição manual não equivale a uma nova validação da IA.
      // Sincronize os dois espelhos em uma escrita e invalide o resultado da geração.
      await updateDoc(userDocRef, {
        dietPlan: updatedDietPlan,
        "plans.dietPlan": updatedDietPlan,
        "finalResults.valuesMatch": false,
        "finalResults.macrosMatch": false,
        updatedAt: new Date().toISOString(),
        ...(changes ? { manualDietAdjustments: changes } : {}),
      })
      if (auth.currentUser?.uid !== user.uid) return
      setDietPlan(updatedDietPlan)
      if (changes) setManualAdjustments(changes)
      setNeedsReview(true)
      setError(null)
    } catch (error) {
      console.error("[v0] Error saving diet plan:", error)
      throw new Error("Erro ao salvar alterações. Tente novamente.")
    }
  }

  const generatePlans = async () => {
    if (!user) return
    setLoading(true)
    setError(null)
    try {
      const response = await fetch("/api/generate-plans-on-demand", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${await user.getIdToken()}`,
        },
        body: JSON.stringify({ userId: user.uid, forceRegenerate: true, scope: "diet" }),
      })
      const result = await response.json().catch(() => null)
      if (auth.currentUser?.uid !== user.uid) return
      if ((response.ok && result?.success) || result?.plansStatus?.diet === "saved") {
        window.location.reload()
      } else {
        const preserved = result?.plansStatus?.diet === "preserved"
        setError(result?.dietFailureMessage || (preserved
          ? "Não foi possível validar a nova dieta. Sua dieta anterior foi preservada."
          : result?.error || "Não foi possível gerar uma dieta validada. Tente novamente."))
      }
    } catch (err) {
      console.error("[v0] Error regenerating diet:", err)
      setError("Erro ao gerar dieta. Tente novamente.")
    } finally {
      setLoading(false)
    }
  }

  const updateSavedValuesWithScientificCalculation = generatePlans

  // Reject incomplete or placeholder AI results. Nutritional validity of manual edits
  // still remains unconfirmed until a new server review.
  const canUseReturnedFood = (food: unknown): boolean => {
    if (typeof food !== "object" || food === null) return false
    const item = food as { name?: unknown; quantity?: unknown }
    return typeof item.name === "string" && item.name.trim().length > 0 &&
      !/^alimento (?:substituto|principal|complementar)$/i.test(item.name.trim()) &&
      typeof item.quantity === "string" && /\d/.test(item.quantity) &&
      Object.values(readNutrition(food)).every(value => value !== null)
  }

  const handleReplaceMeal = async (mealIndex: number) => {
    if (!user || !dietPlan) return

    console.log("[v0] Starting meal replacement for meal index:", mealIndex)
    setReplacingMeal(mealIndex)

    try {
      const currentMeal = dietPlan.meals[mealIndex]
      console.log("[v0] Current meal to replace:", currentMeal)

      const targetMacros = mealNutrition(currentMeal, mealIndex, manualAdjustments)
      const currentFoods = [
        ...visibleMealFoods(currentMeal.foods, mealIndex, manualAdjustments.removedFoods).map(item => item.food),
        ...manualAdjustments.addedFoods.filter(food => food.mealIndex === mealIndex),
      ]
      if (!currentFoods.length || Object.values(targetMacros).some(value => value === null)) {
        setError("Os dados nutricionais desta refeição estão incompletos. Gere uma dieta validada antes de substituir.")
        return
      }

      const token = await user.getIdToken()
      console.log("[v0] Got user token, making API call...")

      const response = await fetch("/api/substitute-food", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          type: "meal",
          currentItem: { name: currentMeal.name, time: currentMeal.time, foods: currentFoods },
          targetMacros,
          userPreferences: userPreferences || {},
          mealContext: currentMeal.name || `Refeição ${mealIndex + 1}`,
          mealFoods: currentFoods, // Alimentos efetivamente exibidos na refeição
        }),
      })

      console.log("[v0] API response status:", response.status)

      if (response.ok) {
        const result = await response.json()
        console.log("[v0] API response result:", result)

        if (result.success && result.substitution?.newMeal) {
          const returnedMeal = result.substitution.newMeal
          if (!Array.isArray(returnedMeal.foods) || !returnedMeal.foods.length ||
              returnedMeal.foods.some((food: unknown) => !canUseReturnedFood(food))) {
            setError("A IA não retornou alimentos e quantidades válidos. A refeição foi preservada.")
            return
          }
          // Update the diet plan with the new meal
          const updatedMeals = [...dietPlan.meals]
          updatedMeals[mealIndex] = {
            ...result.substitution.newMeal,
            time: currentMeal.time, // Preserve original time
            ...(currentMeal.macroCredit ? { macroCredit: currentMeal.macroCredit } : {}),
          }

          const updatedDietPlan = {
            ...dietPlan,
            meals: updatedMeals,
          }

          await saveDietPlan(updatedDietPlan, {
            ...manualAdjustments,
            addedFoods: manualAdjustments.addedFoods.filter(record => record.mealIndex !== mealIndex),
            removedFoods: manualAdjustments.removedFoods.filter(record =>
              record.mealIndex !== mealIndex || record.foodIndex < 0),
          })

          console.log("[v0] Meal replacement completed successfully")
        } else {
          console.log("[v0] API returned unsuccessful result or missing newMeal")
          setError("Erro ao substituir refeição. Resposta inválida da API.")
        }
      } else {
        const errorText = await response.text()
        console.error("[v0] API error response:", errorText)
        setError(response.status === 422
          ? "Não foi possível encontrar uma refeição equivalente em calorias e macros. A refeição original foi preservada."
          : "Erro ao substituir refeição. Tente novamente.")
      }
    } catch (err) {
      console.error("[v0] Error replacing meal:", err)
      setError("Erro ao substituir refeição. Tente novamente.")
    } finally {
      setReplacingMeal(null)
    }
  }

  const handleReplaceFood = async (mealIndex: number, foodIndex: number) => {
    if (!user || !dietPlan) return

    console.log("[v0] Starting food replacement for meal:", mealIndex, "food:", foodIndex)
    setReplacingFood({ mealIndex, foodIndex })

    try {
      const currentFood = dietPlan.meals[mealIndex].foods[foodIndex]
      const currentMeal = dietPlan.meals[mealIndex]

      const original = readNutrition(currentFood)
      if (Object.values(original).some(value => value === null)) {
        setError("O alimento não possui macros completos. Gere uma dieta validada antes de substituir.")
        return
      }
      // O crédito é uma meta de revisão da IA, nunca um preenchimento de macros.
      const credit = currentMeal.macroCredit
      const targetMacros = {
        calories: original.calories! + Math.max(0, credit?.calories || 0),
        protein: original.protein! + Math.max(0, credit?.protein || 0),
        carbs: original.carbs! + Math.max(0, credit?.carbs || 0),
        fats: original.fats! + Math.max(0, credit?.fats || 0),
      }

      const token = await user.getIdToken()

      const response = await fetch("/api/substitute-food", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          type: "food",
          currentItem: currentFood,
          targetMacros,
          userPreferences: userPreferences || {},
          mealContext: currentMeal.name || `Refeição ${mealIndex + 1}`,
          mealFoods: currentMeal.foods, // Passar alimentos já na refeição
        }),
      })

      if (response.ok) {
        const result = await response.json()
        if (result.success && result.substitution?.substitutes?.length > 0) {
          // Validar sugestões da IA
          const validation = validateAISuggestions(
            result.substitution.substitutes,
            dietPlan.meals[mealIndex].foods
          )

          if (!validation.valid) {
            console.warn("[v0] IA suggested invalid foods:", validation.invalidFoods)
            if (validation.validFoods.length === 0) {
              setError(
                "A IA sugeriu alimentos inválidos (compostos ou repetidos). " +
                  validation.invalidFoods.map((f) => f.reason).join("; ")
              )
              setReplacingFood(null)
              return
            }
            // Se houver válidos, continua com eles
            result.substitution.substitutes = validation.validFoods
          }

          const newFood = result.substitution.substitutes.find(canUseReturnedFood)
          if (!newFood) {
            setError("A IA não retornou um substituto com valores e quantidade válidos. Nenhuma alteração foi feita.")
            return
          }
          const values = readNutrition(newFood)
          const updatedMeals = [...dietPlan.meals]
          updatedMeals[mealIndex] = {
            ...updatedMeals[mealIndex],
            foods: [
              ...updatedMeals[mealIndex].foods.slice(0, foodIndex),
              newFood,
              ...updatedMeals[mealIndex].foods.slice(foodIndex + 1),
            ],
            macroCredit: {
              calories: Math.max(0, targetMacros.calories - values.calories!),
              protein: Math.max(0, targetMacros.protein - values.protein!),
              carbs: Math.max(0, targetMacros.carbs - values.carbs!),
              fats: Math.max(0, targetMacros.fats - values.fats!),
            },
          }

          const updatedDietPlan = {
            ...dietPlan,
            meals: updatedMeals,
          }

          await saveDietPlan(updatedDietPlan)

          console.log("[v0] Food replacement completed with macroCredit applied and reset")
        }
      } else {
        setError("Erro ao substituir alimento. Tente novamente.")
      }
    } catch (err) {
      console.error("[v0] Error replacing food:", err)
      setError("Erro ao substituir alimento. Tente novamente.")
    } finally {
      setReplacingFood(null)
    }
  }

  const handleAddFoodToMeal = async (mealIndex: number, foodIndex: number) => {
    if (isSubmittingFood || !addFoodInput.trim() || !user || !dietPlan) {
      console.log("[v0] Invalid state for adding food")
      return
    }

    setIsSubmittingFood(true)
    setAddingFood({ mealIndex, foodIndex })
    setAddFoodMessage(null)

    try {
      const currentMeal = dietPlan.meals[mealIndex]
      if (!currentMeal) {
        setAddFoodMessage({
          text: "Erro: Refeição não encontrada",
          type: "error",
        })
        setIsSubmittingFood(false)
        return
      }

      // Calcular macroCredit disponível
      const availableMacros = currentMeal.macroCredit || {
        calories: 0,
        protein: 0,
        carbs: 0,
        fats: 0,
      }

      console.log("[v0] Requesting food addition:", {
        food: addFoodInput,
        meal: currentMeal.name,
        availableMacros,
      })

      const token = await user.getIdToken()

      const response = await fetch("/api/add-food-to-meal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          foodName: addFoodInput,
          mealContext: currentMeal.name || `Refeição ${mealIndex + 1}`,
          mealFoods: [
            ...visibleMealFoods(currentMeal.foods, mealIndex, manualAdjustments.removedFoods).map(item => item.food),
            ...manualAdjustments.addedFoods.filter(food => food.mealIndex === mealIndex),
          ],
          availableMacros,
          userPreferences: userPreferences || {},
        }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        console.error("[v0] API error response:", {
          status: response.status,
          statusText: response.statusText,
          error: errorData,
        })
        setAddFoodMessage({
          text: errorData.error || `Erro na requisição: ${response.statusText}`,
          type: "error",
        })
        setIsSubmittingFood(false)
        return
      }

      const result = await response.json()
      console.log("[v0] Add-food API response:", result)

      if (result.success && result.canAdd && canUseReturnedFood(result.food)) {
        // NÃO adicionar automaticamente - apenas mostrar mensagem de sucesso
        const newFood = result.food
        
        setRecommendedFood(newFood)
        setRecommendedCreditFunded(result.creditFunded === true)
        setAddFoodMessage({
          text: `✓ Sugestão de alimento gerada. Confira as quantidades e os macros antes de confirmar.\n\nRecomendado: ${newFood.quantity || '1 porção'} de ${newFood.name}`,
          type: "success",
        })

        setAddFoodInput("")
        setIsSubmittingFood(false)

        console.log("[v0] Food accepted by AI:", newFood)
      } else {
        console.warn("[v0] AI rejected food:", result)
        const errorMessage = result.message || "Infelizmente esse alimento não encaixa"
        const reasonText = result.reason ? `\n\n${result.reason}` : ""
        setAddFoodMessage({
          text: `${errorMessage}${reasonText}`,
          type: "error",
        })
        setIsSubmittingFood(false)
      }
    } catch (err) {
      console.error("[v0] Error adding food:", err)
      setAddFoodMessage({
        text: "Erro ao adicionar alimento. Tente novamente.",
        type: "error",
      })
      setIsSubmittingFood(false)
    }
  }

  const handleIncludeRecommendedFood = async () => {
    if (!addingFood || !recommendedFood || !dietPlan || isSubmittingFood) return
    setIsSubmittingFood(true)

    try {
      const mealIndex = addingFood.mealIndex
      const updatedMeals = [...dietPlan.meals]

      if (!canUseReturnedFood(recommendedFood)) return
      const previous = updatedMeals[mealIndex]
      if (!previous) return
      const values = readNutrition(recommendedFood)
      const currentCredit = previous.macroCredit || { calories: 0, protein: 0, carbs: 0, fats: 0 }
      const usingCredit = hasMacroCredit(currentCredit)
      const remainingCredit = usingCredit ? spendMacroCredit(currentCredit, values) : currentCredit
      if (usingCredit !== recommendedCreditFunded || !remainingCredit) {
        setAddFoodInput(recommendedFood.name)
        setRecommendedFood(null)
        setAddFoodMessage({ text: "O saldo de créditos mudou. Gere outra sugestão antes de incluir.", type: "error" })
        return
      }
      updatedMeals[mealIndex] = {
        ...previous,
        foods: [...previous.foods, recommendedFood],
        macroCredit: remainingCredit,
      }

      const updatedDietPlan = {
        ...dietPlan,
        meals: updatedMeals,
      }

      await saveDietPlan(updatedDietPlan)

      console.log("[v0] Food included in meal:", recommendedFood)

      // Fechar modal
      setAddingFood(null)
      setAddFoodInput("")
      setAddFoodMessage(null)
      setIsSubmittingFood(false)
      setRecommendedFood(null)
    } catch (err) {
      console.error("[v0] Error including food:", err)
      setAddFoodMessage({
        text: "Erro ao incluir alimento. Tente novamente.",
        type: "error",
      })
      setRecommendedFood(null)
    } finally {
      setIsSubmittingFood(false)
    }
  }

  const openRecommendFood = (mealIndex: number) => {
    if (isSubmittingFood || !dietPlan?.meals[mealIndex]) return
    setAddFoodInput("")
    setAddFoodMessage(null)
    setRecommendedFood(null)
    setAddingFood({ mealIndex, foodIndex: -1 })
  }

  const handleCancelRecommendedFood = () => {
    if (isSubmittingFood) return
    setAddingFood(null)
    setAddFoodInput("")
    setAddFoodMessage(null)
    setIsSubmittingFood(false)
    setRecommendedFood(null)
  }

  const handleTransferMacroCredit = async (mealIndex: number, targetMealIndex: number, macroCredit: any) => {
    if (!dietPlan || !hasMacroCredit(macroCredit) || mealIndex === targetMealIndex || !dietPlan.meals[mealIndex]) return

    try {
      const updatedMeals = [...dietPlan.meals]
      const copy = (meal: Meal) => ({
        ...meal,
        ...(meal.macroCredit ? { macroCredit: { ...meal.macroCredit } } : {}),
      })
      const currentMeal = copy(updatedMeals[mealIndex])
      const targetMeal = updatedMeals[targetMealIndex] && copy(updatedMeals[targetMealIndex])

      if (!targetMeal) {
        alert("Refeição alvo inválida")
        return
      }

      // Usar a função de transferência
      const { currentMeal: updatedCurrentMeal, nextMeal: updatedTargetMeal } = transferMacroCreditToNextMeal(
        currentMeal,
        targetMeal
      )

      updatedMeals[mealIndex] = updatedCurrentMeal
      updatedMeals[targetMealIndex] = updatedTargetMeal

      const updatedDietPlan = { ...dietPlan, meals: updatedMeals }
      await saveDietPlan(updatedDietPlan)
    } catch (error) {
      console.error("[v0] Error transferring macroCredit:", error)
      setError("Não foi possível transferir o crédito. O saldo anterior foi preservado.")
    }
  }

  const handleGoToQuiz = () => {
    router.push("/dashboard/quiz")
  }

  const calculatedTotals = formattedNutrition(planNutrition(dietPlan))
  const actualNutrition = planNutrition(dietPlan, manualAdjustments)
  const adjustedTotals = formattedNutrition(actualNutrition)
  const displayTotals = adjustedTotals

  const downloadDietPDF = async () => {
    if (!dietPlan) return

    try {
      // Create PDF content as HTML string
      const pdfContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8">
          <title>Plano de Dieta Personalizado</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            html, body { width: 100%; height: 100%; }
            body { 
              font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; 
              color: #1f2937; 
              background: white; 
              padding: 20px 18px;
              line-height: 1.4;
              font-size: 13px;
            }
            
            .header { 
              text-align: center; 
              margin-bottom: 15px; 
              padding: 12px 15px;
              background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%);
              border-radius: 8px;
              border-bottom: 2px solid #f59e0b;
            }
            
            .header h1 { 
              color: #b45309; 
              margin: 0; 
              font-size: 22px;
              font-weight: 700;
              margin-bottom: 6px;
              letter-spacing: -0.5px;
            }
            
            .header-subtitle {
              color: #92400e;
              font-size: 11px;
              margin-top: 4px;
            }
            
            .macros-grid { 
              display: grid; 
              grid-template-columns: repeat(4, 1fr); 
              gap: 10px; 
              margin: 12px 0;
            }
            
            .macro-card { 
              background: white;
              padding: 10px; 
              border-radius: 8px; 
              text-align: center; 
              border: 1px solid #e5e7eb;
              box-shadow: 0 1px 2px rgba(0,0,0,0.02);
            }
            
            .macro-card.active {
              border-color: #f59e0b;
              background: #fffbeb;
            }
            
            .macro-title { 
              font-weight: 600; 
              color: #6b7280; 
              font-size: 10px; 
              margin-bottom: 4px;
              text-transform: uppercase;
              letter-spacing: 0.3px;
            }
            
            .macro-value { 
              font-size: 20px; 
              font-weight: 700;
            }
            
            .macro-icon {
              font-size: 16px;
              margin-bottom: 3px;
            }
            
            .calories { color: #f59e0b; }
            .protein { color: #ef4444; }
            .carbs { color: #f97316; }
            .fats { color: #10b981; }
            
            .meal { 
              margin: 10px 0; 
              padding: 10px; 
              border: 1px solid #e5e7eb;
              border-radius: 6px;
              background: white;
              page-break-inside: avoid;
            }
            
            .meal-header { 
              display: flex; 
              justify-content: space-between; 
              align-items: center;
              margin-bottom: 8px; 
              border-bottom: 1px solid #f59e0b; 
              padding-bottom: 6px;
            }
            
            .meal-info{
              flex: 1;
            }
            
            .meal-title { 
              font-size: 13px; 
              font-weight: 700; 
              color: #1f2937;
              margin-bottom: 2px;
            }
            
            .meal-calories { 
              color: #9ca3af; 
              font-size: 11px;
              font-weight: 500;
            }
            
            .meal-time { 
              background: #fbbf24;
              color: #78350f; 
              padding: 3px 8px; 
              border-radius: 4px; 
              font-size: 10px;
              font-weight: 600;
              white-space: nowrap;
              display: inline-block;
            }
            
            .meal-foods{
              padding: 6px 0;
            }
            
            .food-item { 
              display: flex; 
              justify-content: space-between;
              align-items: flex-start;
              padding: 6px 8px; 
              border-radius: 4px;
              background: #f9fafb;
              margin-bottom: 4px;
              border-left: 2px solid #f59e0b;
              font-size: 11px;
            }
            
            .food-item:last-child {
              margin-bottom: 0;
            }
            
            .food-info{
              flex: 1;
            }
            
            .food-name { 
              font-weight: 600;
              color: #1f2937;
              font-size: 11px;
              margin-bottom: 2px;
            }
            
            .food-quantity { 
              color: #f59e0b; 
              font-size: 10px;
              font-weight: 600;
              margin-bottom: 1px;
            }
            
            .food-macros { 
              font-size: 9px; 
              color: #6b7280;
            }
            
            .food-calories { 
              color: #f59e0b; 
              font-size: 11px;
              font-weight: 700;
              text-align: right;
            }
            
            .tips { 
              margin: 12px 0;
              padding: 10px;
              background: #fffbeb;
              border-radius: 8px;
              border-top: 2px solid #f59e0b;
            }
            
            .tips h2 {
              color: #1f2937;
              margin-bottom: 8px;
              font-size: 13px;
              font-weight: 700;
            }
            
            .tips-grid { 
              display: grid; 
              grid-template-columns: repeat(2, 1fr); 
              gap: 8px;
            }
            
            .tip { 
              padding: 8px 10px; 
              border-radius: 6px;
              border-left: 3px solid #f59e0b;
              background: white;
            }
            
            .tip-1 { background: #ecf0f1; border-left-color: #3b82f6; }
            .tip-2 { background: #d1f8e8; border-left-color: #10b981; }
            .tip-3 { background: #fef3c7; border-left-color: #f59e0b; }
            .tip-4 { background: #fee2e2; border-left-color: #ef4444; }
            
            .tip-title { 
              font-weight: 700;
              margin-bottom: 3px;
              font-size: 11px;
              color: #1f2937;
            }
            
            .tip-text{
              font-size: 10px;
              color: #4b5563;
              line-height: 1.3;
            }
            
            .footer { 
              margin-top: 12px; 
              text-align: center; 
              color: #6b7280; 
              font-size: 9px; 
              border-top: 1px solid #e5e7eb; 
              padding-top: 8px;
            }
            
            .logo{
              font-size: 10px;
              font-weight: 700;
              color: #f59e0b;
              margin-bottom: 3px;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>🍽️ Plano de Dieta Personalizado</h1>
            <div class="header-subtitle">
              Gerado em ${new Date().toLocaleDateString("pt-BR")} • Plano científico e personalizado
            </div>
          </div>

          <div class="macros-grid">
            <div class="macro-card active">
              <div class="macro-icon">🔥</div>
              <div class="macro-title">Calorias</div>
              <div class="macro-value calories">${displayTotals.calories}</div>
            </div>
            <div class="macro-card">
              <div class="macro-icon">🍗</div>
              <div class="macro-title">Proteína</div>
              <div class="macro-value protein">${displayTotals.protein}</div>
            </div>
            <div class="macro-card">
              <div class="macro-icon">🌾</div>
              <div class="macro-title">Carbos</div>
              <div class="macro-value carbs">${displayTotals.carbs}</div>
            </div>
            <div class="macro-card">
              <div class="macro-icon">🥑</div>
              <div class="macro-title">Gorduras</div>
              <div class="macro-value fats">${displayTotals.fats}</div>
            </div>
          </div>

          ${Array.isArray(dietPlan.supplements) && dietPlan.supplements.length > 0
            ? '<div class="meal"><div class="meal-header"><div class="meal-title">Suplementação registrada</div></div><div class="meal-foods">' +
              dietPlan.supplements.map(supplement => {
                const nutrition = formattedNutrition(readNutrition(supplement))
                const clean = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
                return '<div class="food-item"><div class="food-info"><div class="food-name">' +
                  clean(supplement.name) + '</div><div class="food-quantity">' + clean(supplementQuantity(supplement)) +
                  '</div><div class="food-macros">P: ' + nutrition.protein + ' | C: ' + nutrition.carbs + ' | G: ' + nutrition.fats +
                  '</div></div><div class="food-calories">' + nutrition.calories + '</div></div>'
              }).join("") + '</div></div>'
            : ""}

          ${dietPlan.meals
            .map((meal, index) => {
              if (!meal || typeof meal !== "object") return ""
              const displayedFoods = [
                ...visibleMealFoods(meal.foods, index, manualAdjustments.removedFoods).map(item => item.food),
                ...manualAdjustments.addedFoods.filter(food => food.mealIndex === index).map(food => ({
                  ...food, quantity: "Quantidade não informada",
                })),
              ]

              return `
            <div class="meal">
              <div class="meal-header">
                <div class="meal-info">
                  <div class="meal-title">🍴 ${meal.name || "Refeição " + (index + 1)}</div>
                  <div class="meal-calories">${calculateMealCalories(meal, index)}</div>
                </div>
                <div class="meal-time">⏰ ${meal.time || "Horário não definido"}</div>
              </div>
              
              <div class="meal-foods">
                ${
                  displayedFoods.length > 0
                    ? displayedFoods
                        .map((food) => {
                          let foodName = ""
                          let foodQuantity = ""
                          let foodCalories = ""
                          let macros = ""

                          if (typeof food === "string") {
                            const patterns = [
                              /(\d+g?)\s*de?\s*(.+)/i,
                              /(.+?)\s*-\s*(\d+g?)/i,
                              /(\d+)\s*unidades?\s*de?\s*(.+)/i,
                              /(\d+)\s*(.+)/i,
                            ]

                            let matched = false
                            for (const pattern of patterns) {
                              const match = food.match(pattern)
                              if (match) {
                                if (/\d/.test(match[1])) {
                                  foodQuantity = match[1]
                                  foodName = match[2]?.trim()
                                } else {
                                  foodName = match[1]?.trim()
                                  foodQuantity = match[2]
                                }
                                matched = true
                                break
                              }
                            }

                            if (!matched) {
                              foodName = food.trim()
                            }

                            foodName = foodName
                              .replace(/^(de\s+|da\s+|do\s+)/i, "")
                              .replace(/\s+/g, " ")
                              .trim()
                          } else if (food && typeof food === "object") {
                            foodName = food.name || "Alimento"
                            foodQuantity = food.quantity || ""
                            foodCalories = food.calories ? food.calories + " kcal" : ""

                            if (food.protein || food.carbs || food.fats) {
                              const macrosParts = []
                              if (food.protein) macrosParts.push("P: " + food.protein + "g")
                              if (food.carbs) macrosParts.push("C: " + food.carbs + "g")
                              if (food.fats) macrosParts.push("G: " + food.fats + "g")
                              macros = macrosParts.join(" | ")
                            }
                          } else {
                            foodName = "Alimento"
                          }

                          if (!foodName || foodName.trim() === "") {
                            foodName = "Alimento"
                          }

                          return `
                            <div class="food-item">
                              <div class="food-info">
                                <div class="food-name">${foodName}</div>
                                ${foodQuantity ? '<div class="food-quantity">' + foodQuantity + '</div>' : ""}
                                ${macros ? '<div class="food-macros">' + macros + '</div>' : ""}
                              </div>
                              ${foodCalories ? '<div class="food-calories">' + foodCalories + '</div>' : ""}
                            </div>
                          `
                        })
                        .join("")
                    : '<div class="food-item"><div class="food-info"><div class="food-name">Nenhum alimento especificado</div></div></div>'
                }
              </div>
            </div>
          `
            })
            .join("")}

          ${
            dietPlan.tips && Array.isArray(dietPlan.tips) && dietPlan.tips.length > 0
              ? `
            <div class="tips">
              <h2>💡 Dicas Nutricionais Importantes</h2>
              <div class="tips-grid">
                ${dietPlan.tips
                  .map(
                    (tip, index) => {
                      const icons = ["💡", "🥗", "⚡", "🎯"];
                      return `
                  <div class="tip tip-${(index % 4) + 1}">
                    <div class="tip-title">${icons[index % 4]} Dica ${index + 1}</div>
                    <div class="tip-text">${tip}</div>
                  </div>
                `;
                    }
                  )
                  .join("")}
              </div>
            </div>
          `
              : ""
          }

          <div class="footer">
            <div class="logo">🍽️ FitGoal</div>
            <p>Seu plano de dieta personalizado e otimizado para seus objetivos</p>
            <p style="margin-top: 10px; font-size: 10px; color: #9ca3af;">
              Gerado em ${new Date().toLocaleDateString("pt-BR")} às ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            </p>
          </div>
        </body>
        </html>
      `

      // Import html2canvas and jsPDF
      const html2canvas = (await import("html2canvas")).default
      const jsPDF = (await import("jspdf")).jsPDF

      // Create a container with proper dimensions
      const container = document.createElement("div")
      container.innerHTML = pdfContent
      container.style.position = "fixed"
      container.style.top = "0"
      container.style.left = "0"
      container.style.width = "800px"
      container.style.height = "auto"
      container.style.backgroundColor = "white"
      container.style.zIndex = "-9999"
      document.body.appendChild(container)

      // Wait for layout to settle
      await new Promise((resolve) => setTimeout(resolve, 50))

      // Capture canvas
      const canvas = await html2canvas(container, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
        logging: false,
      })

      // Create PDF
      const pdf = new jsPDF({
        unit: "mm",
        format: "a4",
        orientation: "portrait",
      })

      const imgWidth = 210 // A4 width in mm
      const imgHeight = (canvas.height * imgWidth) / canvas.width
      let heightLeft = imgHeight
      let position = 0

      const imgData = canvas.toDataURL("image/jpeg", 0.98)

      // Add pages as needed
      while (heightLeft > 0) {
        pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight)
        heightLeft -= 297 // A4 height in mm
        if (heightLeft > 0) {
          pdf.addPage()
          position = -297
        }
      }

      // Download
      pdf.save(`plano-dieta-${new Date().toLocaleDateString("pt-BR").replace(/\//g, "-")}.pdf`)

      // Clean up
      document.body.removeChild(container)
    } catch (error) {
      console.error("[v0] Erro ao gerar PDF:", error)
      alert("Erro ao gerar PDF. Tente novamente.")
    }
  }


  return (
    <ProtectedRoute>
      <div className={styles.page}>
        <div className={styles.container}>
          <div>
            <button
              onClick={() => window.history.back()}
              className={styles.backButton}
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              Voltar
            </button>
          </div>

          <div className={styles.header}>
            <div className={styles.headerTitle}>
              <h1>Plano de dieta</h1>
            </div>
            <div className={styles.headerActions}>
              {dietPlan && (
                <button
                  onClick={downloadDietPDF}
                  className={styles.secondaryButton}
                >
                  <Download className="h-4 w-4" />
                  Baixar PDF
                </button>
              )}
            </div>
          </div>

          {error && <p role="alert" className={`${styles.danger} mb-5`}>{error}</p>}
          {loading && <p role="status" className={`${styles.status} mb-5`}>Carregando plano de dieta...</p>}

          {(displayTotals.calories === "Dados não disponíveis" ||
            displayTotals.protein === "Dados não disponíveis" ||
            displayTotals.carbs === "Dados não disponíveis" ||
            displayTotals.fats === "Dados não disponíveis") && (
            <div className={`${styles.warning} mb-5`}>
              <p className="font-semibold">
                Alguns dados nutricionais não estão disponíveis
              </p>
              <p className="text-sm mt-1">
                Os cálculos podem estar incorretos. Tente regenerar os planos para obter cálculos precisos baseados nas
                fórmulas científicas.
              </p>
              <Button
                onClick={generatePlans}
                variant="outline"
                size="sm"
                className={`${styles.secondaryButton} mt-3`}
              >
                Gerar Dieta Novamente
              </Button>
            </div>
          )}

          {quizData && dietPlan && (
            <div className="hidden mb-6 p-4 bg-[var(--fg-soft)] border border-[var(--fg-border)] rounded-xl">
              <p className="font-semibold text-[var(--fg-text)]">🔄 Sincronizar Valores</p>
              <p className="text-[var(--fg-muted)] text-sm mt-1">
                Atualizar os valores salvos no plano de dieta com o cálculo científico atual (
                {calculateScientificCalories(quizData)} kcal). Valor atual salvo:{" "}
                {dietPlan?.totalDailyCalories || "não encontrado"}.
              </p>
              <button
                onClick={updateSavedValuesWithScientificCalculation}
                className={`${styles.secondaryButton} mt-3`}
              >
                Atualizar Valores Salvos
              </button>
            </div>
          )}

          {dietPlan && needsReview && (
            <div className={`${styles.warning} mb-5 flex flex-wrap items-center justify-between gap-3`}>
              <div>
                <p className="font-semibold">Seu plano foi editado ou ainda precisa de validação.</p>
                <p className="mt-1 text-sm">Os totais abaixo refletem as refeições atuais. Envie uma avaliação para a IA recalcular o plano e preparar os ajustes; você confere a proposta antes de aplicar.</p>
              </div>
              <button type="button" className={styles.secondaryButton} onClick={() => router.push("/dashboard/analise-corporal")}>Reavaliar dieta</button>
            </div>
          )}

          {dietPlan && (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.2fr] gap-4 mb-6">
              <section className={`${styles.card} p-5 sm:p-6 min-w-0`} aria-labelledby="diet-energy-title">
                <div className="flex items-center gap-3 mb-5">
                  <span className={styles.iconTile}><Flame size={20} aria-hidden="true" /></span>
                  <h2 id="diet-energy-title" className={styles.sectionTitle}>Calorias do plano</h2>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <NutritionRing value={actualNutrition.calories} target={scientificTarget}/>
                  <div className="grid grid-cols-2 gap-3 flex-1 min-w-[180px]">
                  <div className="min-w-0">
                    <p className="text-sm text-[var(--fg-muted)]">Total registrado</p>
                    <p className={`${styles.metric} mt-1 break-words`}>{adjustedTotals.calories}</p>
                  </div>
                  <div className="min-w-0 border-l border-[var(--fg-border)] pl-3">
                    <p className="text-sm text-[var(--fg-muted)]">Meta registrada</p>
                    <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums text-[var(--fg-accent)] break-words">
                      {scientificTarget === null ? "—" : `${scientificTarget} kcal`}
                    </p>
                  </div>
                </div>
                </div>
                {(manualAdjustments.addedFoods.length > 0 || manualAdjustments.removedFoods.length > 0) && (
                  <p className="text-xs text-[var(--fg-muted)] mt-4">Plano sem ajustes sobrepostos: {calculatedTotals.calories}</p>
                )}
              </section>
              <section className={`${styles.card} p-5 sm:p-6 min-w-0`} aria-labelledby="diet-macros-title">
                <div className="flex items-center gap-3 mb-5">
                  <span className={styles.iconTile}><PieChart size={20} aria-hidden="true" /></span>
                  <h2 id="diet-macros-title" className={styles.sectionTitle}>Macronutrientes</h2>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: "Proteínas", total: adjustedTotals.protein, target: macroTargets.protein, kind:"protein" as const },
                    { label: "Carboidratos", total: adjustedTotals.carbs, target: macroTargets.carbs, kind:"carbs" as const },
                    { label: "Gorduras", total: adjustedTotals.fats, target: macroTargets.fats, kind:"fats" as const },
                  ].map(({ label, total, target, kind }) => (
                    <div key={label} className="min-w-0 rounded-xl bg-[var(--fg-soft)] p-2.5 sm:p-3">
                      <p className="text-xs text-[var(--fg-muted)] break-words">{label}</p>
                      <p className="mt-2 font-semibold text-base sm:text-xl tracking-tight tabular-nums text-[var(--fg-text)] break-words">{total}</p>
                      <MacroIndicator value={actualNutrition[kind]} target={target} kind={kind}/>
                      <p className="mt-1 text-xs text-[var(--fg-muted)] break-words">Meta: {target === null ? "—" : `${target.toLocaleString("pt-BR",{maximumFractionDigits:1})}g`}</p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {dietPlan && (
            <div className={`${styles.toolbar} mb-6 flex flex-wrap items-center gap-3`}>
              <button
                onClick={() => setShowAddFoodModal(true)}
                className={styles.primaryButton}
              >
                <Plus className="h-4 w-4" />
                Adicionar Alimento
              </button>

              {(manualAdjustments.addedFoods.length > 0 || manualAdjustments.removedFoods.length > 0) && (
                <StyledButton
                  onClick={async () => {
                    if (!user || !window.confirm("Limpar ajustes sobrepostos? Alimentos já removidos ou editados não serão recriados.")) return
                    const empty = { addedFoods: [], removedFoods: [] }
                    try {
                      await saveManualAdjustments(empty)
                    } catch { setError("Não foi possível limpar os ajustes.") }
                  }}
                  variant="outline"
                  className={styles.secondaryButton}
                >
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Limpar Ajustes Sobrepostos
                </StyledButton>
              )}
            </div>
          )}

          {showAddFoodModal && (
            <div className="fixed inset-0 bg-black/65 flex items-center justify-center z-50 p-3 sm:p-4">
              <div role="dialog" aria-modal="true" aria-label="Adicionar alimento" className={`${styles.card} w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 sm:p-6`}>
                <h3 className="text-lg font-semibold mb-4 text-[var(--fg-text)]">Adicionar Alimento</h3>

                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">
                      Nome do Alimento *
                    </label>
                    <FoodAutocomplete
                      value={foodSearchInput}
                      onChange={setFoodSearchInput}
                      onSelectFood={(food) => {
                        setNewFood({
                          ...newFood,
                          name: food.name,
                          calories: String(food.calories),
                          protein: String(food.protein),
                          carbs: String(food.carbs),
                          fats: String(food.fats),
                        })
                      }}
                      placeholder="Digite para buscar alimentos..."
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">
                      Calorias *
                    </label>
                    <input
                      type="number"
                      value={newFood.calories}
                      onChange={(e) => setNewFood({ ...newFood, calories: e.target.value })}
                      className="w-full p-3 min-h-11 border border-[var(--fg-border)] rounded-xl bg-[var(--fg-soft)] text-[var(--fg-text)] placeholder:text-[var(--fg-muted)]"
                      placeholder="Ex: 105"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">
                        Proteína (g)
                      </label>
                      <input
                        type="number"
                        value={newFood.protein}
                        onChange={(e) => setNewFood({ ...newFood, protein: e.target.value })}
                        className="w-full p-3 min-h-11 border border-[var(--fg-border)] rounded-xl bg-[var(--fg-soft)] text-[var(--fg-text)] placeholder:text-[var(--fg-muted)]"
                        placeholder="0"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">
                        Carboidratos (g)
                      </label>
                      <input
                        type="number"
                        value={newFood.carbs}
                        onChange={(e) => setNewFood({ ...newFood, carbs: e.target.value })}
                        className="w-full p-3 min-h-11 border border-[var(--fg-border)] rounded-xl bg-[var(--fg-soft)] text-[var(--fg-text)] placeholder:text-[var(--fg-muted)]"
                        placeholder="0"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">
                        Gorduras (g)
                      </label>
                      <input
                        type="number"
                        value={newFood.fats}
                        onChange={(e) => setNewFood({ ...newFood, fats: e.target.value })}
                        className="w-full p-3 min-h-11 border border-[var(--fg-border)] rounded-xl bg-[var(--fg-soft)] text-[var(--fg-text)] placeholder:text-[var(--fg-muted)]"
                        placeholder="0"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">
                      Adicionar à Refeição
                    </label>
                    <select
                      value={newFood.mealIndex}
                      onChange={(e) => setNewFood({ ...newFood, mealIndex: Number(e.target.value) })}
                      className="w-full p-3 min-h-11 border border-[var(--fg-border)] rounded-xl bg-[var(--fg-soft)] text-[var(--fg-text)] placeholder:text-[var(--fg-muted)]"
                    >
                      {dietPlan?.meals.map((meal, index) => (
                        <option key={index} value={index}>
                          {meal.name || `Refeição ${index + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 mt-6">
                  <StyledButton onClick={handleAddFood} className={`${styles.primaryButton} flex-1`}>
                    Adicionar
                  </StyledButton>
                  <StyledButton onClick={() => setShowAddFoodModal(false)} variant="outline" className={`${styles.secondaryButton} flex-1`}>
                    Cancelar
                  </StyledButton>
                </div>
              </div>
            </div>
          )}

          {addingFood && (
            <div className="fixed inset-0 bg-black/65 flex items-center justify-center z-50 p-3 sm:p-4">
              <div role="dialog" aria-modal="true" aria-label="Recomendar alimento" className={`${styles.card} w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 sm:p-6`}>
                <h3 className="text-lg font-semibold mb-1 text-[var(--fg-text)]">Recomendar Alimento</h3>
                <p className="text-sm text-[var(--fg-muted)] mb-4">
                  {dietPlan?.meals[addingFood.mealIndex]?.name || `Refeição ${addingFood.mealIndex + 1}`}
                </p>
                {dietPlan?.meals[addingFood.mealIndex] && (
                  <MacroCreditDisplay meal={dietPlan.meals[addingFood.mealIndex]} />
                )}

                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">
                      Qual alimento você quer recomendar?
                    </label>
                    <input
                      type="text"
                      value={addFoodInput}
                      disabled={isSubmittingFood}
                      onChange={(e) => setAddFoodInput(e.target.value)}
                      onKeyPress={(e) => {
                        if (e.key === "Enter") {
                          handleAddFoodToMeal(addingFood.mealIndex, addingFood.foodIndex)
                        }
                      }}
                      placeholder="Ex: Batata inglesa, Banana, etc"
                      className="w-full p-3 min-h-11 border border-[var(--fg-border)] rounded-xl bg-[var(--fg-soft)] text-[var(--fg-text)] placeholder:text-[var(--fg-muted)]"
                      autoFocus
                    />
                  </div>

                  {isSubmittingFood && !addFoodMessage && (
                    <div className={`${styles.status} flex items-center gap-2`}>
                      <div className="animate-spin w-4 h-4 border-2 border-[var(--fg-accent)] border-t-transparent rounded-full"></div>
                      <span>Analisando alimento...</span>
                    </div>
                  )}

                  {addFoodMessage && (
                    <div
                      className={addFoodMessage.type === "success" ? styles.status : styles.danger}
                    >
                      {addFoodMessage.text}
                    </div>
                  )}

                  {addFoodMessage?.type === "success" && recommendedFood && (() => {
                    const values = readNutrition(recommendedFood)
                    const formatted = formattedNutrition(values)
                    const credit = dietPlan?.meals[addingFood.mealIndex]?.macroCredit
                    const remaining = credit && spendMacroCredit(credit, values)
                    const labels = { calories: "Calorias", protein: "Proteína", carbs: "Carboidratos", fats: "Gorduras" }
                    return (
                      <div className="rounded-xl border border-[var(--fg-border)] p-3 space-y-2">
                        <p className="text-sm font-medium text-[var(--fg-text)]">Nutrientes da porção</p>
                        <div className="grid grid-cols-2 gap-2">
                          {(["calories", "protein", "carbs", "fats"] as const).map(key => (
                            <div key={key} className="rounded-lg bg-[var(--fg-soft)] px-3 py-2">
                              <p className="text-xs text-[var(--fg-muted)]">{labels[key]}</p>
                              <p className="text-sm font-semibold tabular-nums text-[var(--fg-text)]">{formatted[key]}</p>
                            </div>
                          ))}
                        </div>
                        {recommendedCreditFunded && remaining && (
                          <p className="text-xs text-[var(--fg-muted)]">
                            Saldo após incluir: {(["calories", "protein", "carbs", "fats"] as const).map(key =>
                              `${Number(remaining[key].toFixed(1))}${key === "calories" ? " kcal" : "g " + labels[key].toLowerCase()}`
                            ).join(" • ")}
                          </p>
                        )}
                        {typeof recommendedFood.source === "string" && (
                          <p className="text-xs text-[var(--fg-muted)]">Fonte: {recommendedFood.source}</p>
                        )}
                      </div>
                    )
                  })()}
                </div>

                <div className="flex flex-wrap gap-2 mt-6">
                  {addFoodMessage?.type === "success" ? (
                    <>
                      <StyledButton
                        onClick={handleIncludeRecommendedFood}
                        disabled={isSubmittingFood}
                        className={`${styles.primaryButton} flex-1`}
                      >
                        {isSubmittingFood ? "Incluindo..." : "Incluir"}
                      </StyledButton>
                      <StyledButton
                        onClick={handleCancelRecommendedFood}
                        disabled={isSubmittingFood}
                        variant="outline"
                        className={`${styles.secondaryButton} flex-1`}
                      >
                        Cancelar
                      </StyledButton>
                    </>
                  ) : (
                    <>
                      <StyledButton
                        onClick={() => handleAddFoodToMeal(addingFood.mealIndex, addingFood.foodIndex)}
                        disabled={!addFoodInput.trim() || isSubmittingFood}
                        className={`${styles.primaryButton} flex-1`}
                      >
                        {isSubmittingFood ? "Analisando..." : addFoodMessage?.type === "error" ? "Tentar Novamente" : "Recomendar"}
                      </StyledButton>
                      <StyledButton
                        onClick={handleCancelRecommendedFood}
                        disabled={isSubmittingFood}
                        variant="outline"
                        className={`${styles.secondaryButton} flex-1`}
                      >
                        Cancelar
                      </StyledButton>
                    </>
                  )}
                </div>

                <p className="text-xs text-[var(--fg-muted)] mt-4">
                  Confira a porção e os nutrientes antes de incluir. O crédito não utilizado continua disponível; ajustes manuais não equivalem a uma dieta revalidada.
                </p>
              </div>
            </div>
          )}

          {editingFood && (
            <div className="fixed inset-0 bg-black/65 flex items-center justify-center z-50 p-3 sm:p-4">
              <div role="dialog" aria-modal="true" aria-label={editingFood.isSupplement ? "Editar suplemento" : "Editar alimento"} className={`${styles.card} w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 sm:p-6`}>
                <h3 className="text-lg font-semibold mb-4 text-[var(--fg-text)]">
                  {editingFood.isSupplement ? "Editar Suplemento" : "Editar Alimento"}
                </h3>

                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">Nome *</label>
                    <input
                      type="text"
                      value={editingFood.food.name}
                      onChange={(e) =>
                        setEditingFood({
                          ...editingFood,
                          food: { ...editingFood.food, name: e.target.value },
                        })
                      }
                      className="w-full p-3 min-h-11 border border-[var(--fg-border)] rounded-xl bg-[var(--fg-soft)] text-[var(--fg-text)] placeholder:text-[var(--fg-muted)]"
                      placeholder="Ex: Banana"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">
                      Quantidade
                    </label>
                    <input
                      type="text"
                      value={editingFood.food.quantity || editingFood.food.portion || ""}
                      onChange={(e) =>
                        setEditingFood({
                          ...editingFood,
                          food: { ...editingFood.food, quantity: e.target.value },
                        })
                      }
                      className="w-full p-3 min-h-11 border border-[var(--fg-border)] rounded-xl bg-[var(--fg-soft)] text-[var(--fg-text)] placeholder:text-[var(--fg-muted)]"
                      placeholder="Ex: 100g ou 1 unidade"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">
                      Calorias *
                    </label>
                    <input
                      type="number"
                      value={editingFood.food.calories}
                      onChange={(e) =>
                        setEditingFood({
                          ...editingFood,
                          food: { ...editingFood.food, calories: e.target.value },
                        })
                      }
                      className="w-full p-3 min-h-11 border border-[var(--fg-border)] rounded-xl bg-[var(--fg-soft)] text-[var(--fg-text)] placeholder:text-[var(--fg-muted)]"
                      placeholder="Ex: 105"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">
                        Proteína (g)
                      </label>
                      <input
                        type="number"
                        value={editingFood.food.protein}
                        onChange={(e) =>
                          setEditingFood({
                            ...editingFood,
                            food: { ...editingFood.food, protein: e.target.value },
                          })
                        }
                        className="w-full p-3 min-h-11 border border-[var(--fg-border)] rounded-xl bg-[var(--fg-soft)] text-[var(--fg-text)] placeholder:text-[var(--fg-muted)]"
                        placeholder="0"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">
                        Carboidratos (g)
                      </label>
                      <input
                        type="number"
                        value={editingFood.food.carbs}
                        onChange={(e) =>
                          setEditingFood({
                            ...editingFood,
                            food: { ...editingFood.food, carbs: e.target.value },
                          })
                        }
                        className="w-full p-3 min-h-11 border border-[var(--fg-border)] rounded-xl bg-[var(--fg-soft)] text-[var(--fg-text)] placeholder:text-[var(--fg-muted)]"
                        placeholder="0"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1 text-[var(--fg-muted)]">
                        Gorduras (g)
                      </label>
                      <input
                        type="number"
                        value={editingFood.food.fats || editingFood.food.fat || ""}
                        onChange={(e) =>
                          setEditingFood({
                            ...editingFood,
                            food: { ...editingFood.food, fats: e.target.value },
                          })
                        }
                        className="w-full p-3 min-h-11 border border-[var(--fg-border)] rounded-xl bg-[var(--fg-soft)] text-[var(--fg-text)] placeholder:text-[var(--fg-muted)]"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 mt-6">
                  <StyledButton onClick={handleEditFood} className={`${styles.primaryButton} flex-1`}>
                    Salvar Alterações
                  </StyledButton>
                  <StyledButton onClick={() => setEditingFood(null)} variant="outline" className={`${styles.secondaryButton} flex-1`}>
                    Cancelar
                  </StyledButton>
                </div>
              </div>
            </div>
          )}

          {dietPlan && (
            <Accordion type="multiple" className="space-y-4">
              <h2 className={styles.sectionTitle}>Refeições do dia</h2>
              {dietPlan.supplements && Array.isArray(dietPlan.supplements) && dietPlan.supplements.length > 0 && (
                <AccordionItem
                  value="item-supplements"
                  className={`${styles.card} px-4 sm:px-5 overflow-hidden`}
                >
                  <AccordionTrigger className="text-[var(--fg-accent)] font-semibold py-4 hover:no-underline">
                    <div className="flex items-center">
                      <svg className="h-5 w-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"
                        />
                      </svg>
                      Suplementação Recomendada
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="px-0">
                    <div className="space-y-4">
                      {dietPlan.supplements.map((supplement: any, index: number) => (
                        <div
                          key={index}
                          className="p-4 bg-[var(--fg-soft)] rounded-xl border border-[var(--fg-border)]"
                        >
                          <div className="flex flex-wrap justify-between items-start gap-3 mb-3">
                            <div className="flex-1 min-w-0 break-words">
                              <h3 className="font-bold text-lg text-[var(--fg-text)]">{supplement.name}</h3>
                              <p className="text-sm text-[var(--fg-muted)]">{supplementQuantity(supplement)}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <div className="text-right">
                                <p className="text-lg font-bold text-[var(--fg-accent)]">
                                  {supplement.calories} kcal
                                </p>
                              </div>
                              <Button
                                onClick={() =>
                                  setEditingFood({
                                    mealIndex: -1,
                                    foodIndex: index,
                                    isSupplement: true,
                                    food: {
                                      name: supplement.name,
                                      quantity: supplementQuantity(supplement),
                                      calories: supplement.calories,
                                      protein: supplement.protein,
                                      carbs: supplement.carbs,
                                      fats: readNutrition(supplement).fats,
                                    },
                                  })
                                }
                                variant="outline"
                                size="sm"
                                aria-label={`Editar ${supplement.name}`} className={styles.secondaryButton}
                              >
                                <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                                  />
                                </svg>
                              </Button>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-3">
                            <div className="text-center min-w-0 p-2 bg-[var(--fg-surface)] border border-[var(--fg-border)] rounded-lg break-words">
                              <p className="text-xs text-[var(--fg-muted)]">Proteína</p>
                              <p className="text-sm font-bold text-[var(--fg-text)]">{supplement.protein}g</p>
                            </div>
                            <div className="text-center min-w-0 p-2 bg-[var(--fg-surface)] border border-[var(--fg-border)] rounded-lg break-words">
                              <p className="text-xs text-[var(--fg-muted)]">Carboidratos</p>
                              <p className="text-sm font-bold text-[var(--fg-text)]">
                                {supplement.carbs}g
                              </p>
                            </div>
                            <div className="text-center min-w-0 p-2 bg-[var(--fg-surface)] border border-[var(--fg-border)] rounded-lg break-words">
                              <p className="text-xs text-[var(--fg-muted)]">Gorduras</p>
                              <p className="text-sm font-bold text-[var(--fg-text)]">{formattedNutrition(readNutrition(supplement)).fats}</p>
                            </div>
                          </div>

                          {supplement.timing && (
                            <div className="mb-2 p-3 bg-[var(--fg-surface)] border border-[var(--fg-border)] rounded-lg">
                              <p className="text-xs font-medium text-[var(--fg-muted)]">⏰ Horário ideal:</p>
                              <p className="text-sm text-[var(--fg-text)]">{supplement.timing}</p>
                            </div>
                          )}

                          {supplement.benefits && (
                            <div className="p-3 bg-[var(--fg-surface)] border border-[var(--fg-border)] rounded-lg">
                              <p className="text-xs font-medium text-[var(--fg-muted)]">✨ Benefícios:</p>
                              <p className="text-sm text-[var(--fg-text)]">{supplement.benefits}</p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              )}

              {dietPlan.meals.map((meal, index) => {
                if (!meal || typeof meal !== "object") {
                  return null
                }

                const filteredFoods = visibleMealFoods(meal.foods, index, manualAdjustments.removedFoods)

                const manualFoodsForMeal = manualAdjustments.addedFoods.filter((food) => food.mealIndex === index)

                return (
                  <AccordionItem
                    key={index}
                    value={`meal-${index}`}
                    className={`${styles.card} overflow-hidden`}
                  >
                    <AccordionTrigger className="px-4 sm:px-6 py-4 sm:py-5 hover:no-underline hover:bg-[var(--fg-soft)]">
                      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0 w-full pr-2 sm:pr-4">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className={styles.iconTile}><Clock className="h-5 w-5" aria-hidden="true" /></span>
                          <div className="text-left min-w-0 break-words">
                            <h3 className="text-lg font-semibold text-[var(--fg-text)]">
                              {meal.name || `Refeição ${index + 1}`}
                            </h3>
                            <p className="text-sm text-[var(--fg-muted)]">
                              {filteredFoods.length + manualFoodsForMeal.length} alimentos • {calculateMealCalories(meal, index)}
                            </p>
                          </div>
                        </div>
                        <Badge
                          variant="secondary"
                          className={`${styles.badge} whitespace-normal shrink-0 max-w-full`}
                        >
                          {meal.time || "Horário não definido"}
                        </Badge>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-4 sm:px-6 pb-5">
                      <div className="space-y-3">
                        {/* macroCredit Display */}
                        <MacroCreditDisplay 
                          meal={meal} 
                          onTransferCredit={handleTransferMacroCredit}
                          onUseCreditHere={openRecommendFood}
                          mealIndex={index}
                          totalMeals={dietPlan.meals.length}
                          mealNames={dietPlan.meals.map((m, idx) => m.name || `Refeição ${idx + 1}`)}
                        />
                        
                        {filteredFoods.length > 0 ? (
                          filteredFoods.map(({ food, originalIndex }, foodIndex) => {
                            let foodName = ""
                            let foodQuantity = ""
                            let foodCalories = ""

                            if (typeof food === "string") {
                              const patterns = [
                                /(\d+g?)\s*de?\s*(.+)/i,
                                /(.+?)\s*-\s*(\d+g?)/i,
                                /(.+?)\s*$$(\d+g?)$$/i,
                                /(\d+)\s*unidades?\s*de?\s*(.+)/i,
                                /(\d+)\s*(.+)/i,
                              ]

                              let matched = false
                              for (const pattern of patterns) {
                                const match = food.match(pattern)
                                if (match) {
                                  if (/\d/.test(match[1])) {
                                    foodQuantity = match[1]
                                    foodName = match[2]?.trim()
                                  } else {
                                    foodName = match[1]?.trim()
                                    foodQuantity = match[2]
                                  }
                                  matched = true
                                  break
                                }
                              }

                              if (!matched) {
                                foodName = food.trim()
                              }

                              foodName = foodName
                                .replace(/^(de\s+|da\s+|do\s+)/i, "")
                                .replace(/\s+/g, " ")
                                .trim()
                            } else if (food && typeof food === "object") {
                              foodName = food.name || `Alimento ${foodIndex + 1}`
                              foodQuantity = food.quantity || ""
                              foodCalories = food.calories ? `${food.calories} kcal` : ""
                            } else {
                              foodName = `Alimento ${foodIndex + 1}`
                            }

                            if (!foodName || foodName.trim() === "") {
                              foodName = `Alimento ${foodIndex + 1}`
                            }

                            return (
                              <div
                                key={foodIndex}
                                className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 py-4 border-b border-[var(--fg-border)] last:border-b-0"
                              >
                                <div className="flex-1 min-w-0 break-words">
                                  <p className="font-semibold text-[var(--fg-text)] text-base mb-1">
                                    {foodName}
                                  </p>
                                  {foodQuantity && (
                                    <p className="text-sm text-[var(--fg-accent)] font-medium mb-2">
                                      {foodQuantity}
                                    </p>
                                  )}
                                  {typeof food === "object" && food && (food.protein || food.carbs || food.fats) && (
                                    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs font-medium text-[var(--fg-muted)] tabular-nums">
                                      {food.protein && (
                                        <span className="text-[var(--fg-muted)]">P: {food.protein}g</span>
                                      )}
                                      {food.carbs && (
                                        <span className="text-[var(--fg-muted)]">C: {food.carbs}g</span>
                                      )}
                                      {food.fats && (
                                        <span className="text-[var(--fg-muted)]">G: {food.fats}g</span>
                                      )}
                                    </div>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 min-w-0 sm:justify-end">
                                  {foodCalories && (
                                    <div className="text-left sm:text-right sm:mr-3 shrink-0 tabular-nums">
                                      <p className="text-lg font-bold text-[var(--fg-text)]">{foodCalories}</p>
                                    </div>
                                  )}
                                  <div className="flex flex-wrap items-center gap-1 bg-[var(--fg-soft)] rounded-xl p-1 border border-[var(--fg-border)]">
                                    <button
                                      onClick={() => {
                                        const extractNumber = (value: any) => {
                                          if (!value) return ""
                                          const match = value.toString().match(/(\d+(?:\.\d+)?)/)
                                          return match ? match[1] : ""
                                        }

                                        setEditingFood({
                                          mealIndex: index,
                                          foodIndex: originalIndex,
                                          food: {
                                            name: foodName,
                                            quantity: foodQuantity,
                                            calories: extractNumber(
                                              typeof food === "object" ? food.calories : foodCalories,
                                            ),
                                            protein: extractNumber(typeof food === "object" ? food.protein : ""),
                                            carbs: extractNumber(typeof food === "object" ? food.carbs : ""),
                                            fats: extractNumber(typeof food === "object" ? food.fats : ""),
                                          },
                                        })
                                      }}
                                      aria-label={`Editar ${foodName}`} className="h-10 w-10 rounded-lg flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg-accent)] hover:bg-[var(--fg-surface)] transition-colors"
                                    >
                                      <svg
                                        className="h-3.5 w-3.5"
                                        fill="none"
                                        stroke="currentColor"
                                        viewBox="0 0 24 24"
                                      >
                                        <path
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          strokeWidth={2}
                                          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                                        />
                                      </svg>
                                    </button>
                                    <button
                                      onClick={() => handleRemoveFood(index, originalIndex)}
                                      aria-label={`Remover ${foodName}`} className="h-10 w-10 rounded-lg flex items-center justify-center text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      onClick={() => handleReplaceFood(index, originalIndex)}
                                      disabled={
                                        replacingFood?.mealIndex === index && replacingFood?.foodIndex === originalIndex
                                      }
                                      className="min-h-10 px-3 rounded-lg flex items-center justify-center bg-[var(--fg-surface)] text-[var(--fg-text)] hover:text-[var(--fg-accent)] border border-[var(--fg-border)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                      {replacingFood?.mealIndex === index &&
                                      replacingFood?.foodIndex === originalIndex ? (
                                        <>
                                          <RefreshCw className="h-3 w-3 mr-1.5 animate-spin" />
                                          Substituindo...
                                        </>
                                      ) : (
                                        <>
                                          <Replace className="h-3 w-3 mr-1.5" />
                                          Substituir
                                        </>
                                      )}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )
                          })
                        ) : (
                          <p className={`${styles.empty} text-sm`}>
                            Nenhum alimento nesta refeição
                          </p>
                        )}

                        {manualFoodsForMeal.map((manualFood, manualFoodIndex) => (
                          <div
                            key={`manual-${manualFoodIndex}`}
                            className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 py-4 border-b border-[var(--fg-border)] last:border-b-0 bg-[var(--fg-soft)] rounded-lg px-3"
                          >
                            <div className="flex-1 min-w-0 break-words">
                              <p className="font-semibold text-[var(--fg-text)] text-base mb-1">
                                {manualFood.name}
                              </p>
                              <p className="text-xs text-[var(--fg-accent)] font-medium mb-2">
                                Adicionado manualmente
                              </p>
                              <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs font-medium text-[var(--fg-muted)] tabular-nums">
                                <span className="text-[var(--fg-muted)]">P: {manualFood.protein}g</span>
                                <span className="text-[var(--fg-muted)]">C: {manualFood.carbs}g</span>
                                <span className="text-[var(--fg-muted)]">G: {manualFood.fats}g</span>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
                              <div className="text-left sm:text-right sm:mr-3 shrink-0 tabular-nums">
                                <p className="text-lg font-bold text-[var(--fg-text)]">
                                  {manualFood.calories} kcal
                                </p>
                              </div>
                              <Button
                                onClick={async () => {
                                  const updatedAdjustments = {
                                    ...manualAdjustments,
                                    addedFoods: manualAdjustments.addedFoods.filter(
                                      (_, idx) => manualAdjustments.addedFoods.indexOf(manualFood) !== idx,
                                    ),
                                  }
                                  try { await saveManualAdjustments(updatedAdjustments) }
                                  catch { setError("Não foi possível remover o ajuste.") }
                                }}
                                variant="outline"
                                size="sm"
                                aria-label={`Remover ${manualFood.name}`} className="h-10 px-3 text-red-600 dark:text-red-400 border-[var(--fg-border)] hover:bg-red-500/10"
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>
                        ))}

                        <div className="pt-4 border-t border-[var(--fg-border)] flex flex-wrap gap-2">
                          <button
                            onClick={() => handleReplaceMeal(index)}
                            disabled={replacingMeal === index}
                            className={styles.secondaryButton}
                          >
                            {replacingMeal === index ? (
                              <>
                                <RefreshCw className="h-4 w-4 animate-spin" />
                                Substituindo Refeição...
                              </>
                            ) : (
                              <>
                                <RefreshCw className="h-4 w-4" />
                                Substituir Refeição
                              </>
                            )}
                          </button>
                          <button
                            onClick={() => openRecommendFood(index)}
                            disabled={addingFood?.mealIndex === index && addingFood?.foodIndex === -1}
                            className={styles.secondaryButton}
                          >
                            <Plus className="h-4 w-4" />
                            Recomendar Alimento
                          </button>
                        </div>
                        {meal.macros && typeof meal.macros === "object" && (
                          <div className="mt-4 pt-3 border-t border-[var(--fg-border)]">
                            <div className="flex flex-wrap justify-between items-center gap-2">
                              <span className="text-sm font-medium text-[var(--fg-muted)]">
                                Macros da refeição:
                              </span>
                              <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm font-medium tabular-nums">
                                <span className="text-[var(--fg-text)]">P: {meal.macros.protein || "0g"}</span>
                                <span className="text-[var(--fg-text)]">
                                  C: {meal.macros.carbs || "0g"}
                                </span>
                                <span className="text-[var(--fg-text)]">
                                  G: {meal.macros.fats || "0g"}
                                </span>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                )
              })}
            </Accordion>
          )}

          <div className="mt-8">
            <h2 className={`${styles.sectionTitle} mb-4`}>Dicas Nutricionais</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className={`${styles.card} p-4 sm:p-5`}>
                <p className="font-semibold text-[var(--fg-text)]">Proteínas</p>
                <p className="text-[var(--fg-muted)] text-sm mt-1">
                  Coma alimentos ricos em proteínas para manter seu corpo saudável.
                </p>
              </div>
              <div className={`${styles.card} p-4 sm:p-5`}>
                <p className="font-semibold text-[var(--fg-text)]">Frutas e vegetais</p>
                <p className="text-[var(--fg-muted)] text-sm mt-1">
                  Inclua frutas e vegetais em suas refeições para obter vitaminas e minerais.
                </p>
              </div>
              <div className={`${styles.card} p-4 sm:p-5`}>
                <p className="font-semibold">Porções</p>
                <p className="text-sm mt-1">
                  Controle suas porções para evitar excesso de calorias.
                </p>
              </div>
              <div className={`${styles.card} p-4 sm:p-5`}>
                <p className="font-semibold text-[var(--fg-text)]">Escolhas alimentares</p>
                <p className="text-[var(--fg-muted)] text-sm mt-1">
                  Evite alimentos processados e ricos em açúcares.
                </p>
              </div>
            </div>
          </div>

          {/* Disclaimer Footer */}
          <div className="mt-12 pt-8 border-t border-[var(--fg-border)]">
            <p className="text-xs text-[var(--fg-muted)] leading-relaxed max-w-3xl">
              <strong>Aviso:</strong> Este plano é informativo e educativo, não substitui acompanhamento médico, nutricional ou de um profissional de saúde. Antes de iniciar qualquer dieta ou treino, consulte um profissional habilitado.
            </p>
          </div>
        </div>
      </div>
    </ProtectedRoute>
  )
}

