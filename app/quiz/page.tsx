"use client"

import { useState, useEffect, useRef } from "react"
import type { KeyboardEvent } from "react"

import { Input } from "@/components/ui/input"

import { Slider } from "@/components/ui/slider"

import { Textarea } from "@/components/ui/textarea"

import { ArrowLeft, ArrowRight, CheckCircle, Droplets, X, Dumbbell, Clock, ShieldCheck, Target, Loader2, Leaf, Mail } from "lucide-react"
import styles from "./premium-quiz.module.css"
import { FitGoalOrb, ProfileCheckpoint, RoutineCheckpoint } from "@/components/onboarding-journey"
import { QUIZ_FLOW_VERSION, QUIZ_CANONICAL_TOTAL, getQuizSteps, getAdjacentQuizStep, getQuizPhase } from "./quiz-flow"

import { useRouter } from "next/navigation"

import { db, auth } from "@/lib/firebaseClient"

import { usePixel } from "@/components/pixel-tracker"

import { doc, setDoc, getDoc, runTransaction } from "firebase/firestore"

import { onAuthStateChanged, signInAnonymously } from "firebase/auth"

import { quizRegistrationFields, isoDate } from "@/lib/admin-metrics"
import { calculateScientificCalories } from "@/lib/calorieCalculator"

interface QuizData {
  gender: string
  bodyType: string
  goal: string[]
  subGoal: string
  bodyFat: number
  problemAreas: string[]
  diet: string
  sugarFrequency: string[]
  waterIntake: string
  allergies: string
  allergyDetails: string
  wantsSupplement: string
  supplementType: string
  recommendedSupplement: string
  weightChangeType: string
  height: string
  heightUnit: "cm" | "inches" // Added specific type for heightUnit
  currentWeight: string
  targetWeight: string
  weightUnit: "kg" | "lbs" // Added specific type for weightUnit
  timeToGoal: string
  name: string
  workoutTime: string
  experience: string
  equipment: string[]
  exercisePreferences: {
    cardio: string
    pullups: string
    yoga: string
  }
  trainingDaysPerWeek: number
  email: string
  imc: number
  imcClassification: string
  imcStatus: string
  age: number
  strengthTraining?: string
  weight: string // This seems redundant with currentWeight. Consider unifying.
  healthConditions: string[]
  supplement: string // This seems redundant with wantsSupplement. Consider unifying.
  sweetsFrequency: string[]
  cardioFeeling: string
  strengthFeeling: string
  stretchingFeeling: string
  trainingDays: string // This seems redundant with trainingDaysPerWeek. Consider unifying.
  previousProblems: string[]
  additionalGoals: string[]
  foodPreferences: {
    vegetables: string[]
    grains: string[]
    ingredients: string[]
    meats: string[]
    fruits: string[]
  }
  alcoholFrequency?: string
  letMadMusclesChoose?: boolean // Added for food preference step
}
// </CHANGE>

const initialQuizData: QuizData = {
  gender: "",
  bodyType: "",
  goal: [],
  subGoal: "",
  bodyFat: 15,
  problemAreas: [],
  diet: "",
  sugarFrequency: [],
  waterIntake: "",
  allergies: "",
  allergyDetails: "",
  wantsSupplement: "",
  supplementType: "",
  recommendedSupplement: "",
  weightChangeType: "",
  height: "",
  heightUnit: "cm",
  currentWeight: "",
  targetWeight: "",
  weightUnit: "kg",
  timeToGoal: "",
  name: "",
  workoutTime: "",
  experience: "",
  equipment: [],
  exercisePreferences: {
    cardio: "",
    pullups: "",
    yoga: "",
  },
  trainingDaysPerWeek: 0,
  email: "",
  imc: 0,
  imcClassification: "",
  imcStatus: "",
  age: 0,
  weight: "", // Redundant, consider removing or unifying with currentWeight
  healthConditions: [], // Redundant with allergyDetails, consider unifying.
  supplement: "", // Redundant, consider unifying with wantsSupplement.
  sweetsFrequency: [], // This is likely meant to be sugarFrequency.
  cardioFeeling: "",
  strengthFeeling: "",
  stretchingFeeling: "",
  trainingDays: "", // Will be set by user selection in case 23
  previousProblems: [],
  additionalGoals: [],
  foodPreferences: {
    vegetables: [],
    grains: [],
    ingredients: [],
    meats: [],
    fruits: [],
  },
  alcoholFrequency: "",
  letMadMusclesChoose: false, // Default value for the new toggle
}

const debugDataFlow = (stage: string, data: any) => {
  const timestamp = new Date().toISOString()
  const logEntry = {
    timestamp,
    stage,
    trainingFrequency: data?.trainingDays || "not found",
    exerciseCount: data?.exercises?.length || "not found",
    stackTrace: new Error().stack?.split("\n")[2],
  }

  console.log(`[DATA_FLOW] ${stage}:`, logEntry)

  // Store debug history in sessionStorage for analysis
  if (typeof window !== "undefined") {
    const debugHistory = JSON.parse(sessionStorage.getItem("debugHistory") || "[]")
    debugHistory.push(logEntry)
    sessionStorage.setItem("debugHistory", JSON.stringify(debugHistory))
  }
}

const debugFrequencySelection = (frequency: number) => {
  console.log(`[QUIZ] Frequency selected: ${frequency}`)
  console.log(`[QUIZ] Window available: ${typeof window !== "undefined"}`)
  console.log(
    `[QUIZ] Current localStorage:`,
    typeof window !== "undefined" ? localStorage.getItem("quizData") : "SSR mode",
  )

  // Check for hydration mismatches
  if (typeof window !== "undefined") {
    const stored = localStorage.getItem("quizData")
    if (stored) {
      try {
        const parsed = JSON.parse(stored)
        console.log(`[QUIZ] Stored frequency: ${parsed.trainingDaysPerWeek}`)
      } catch (error) {
        console.error("[QUIZ] localStorage parse error:", error)
      }
    }
  }
}

const normalizeHeight = (value: string): string => {
  // Remove all spaces
  let normalized = value.replace(/\s/g, "")

  // If contains comma or period, treat as meters and convert to cm
  if (normalized.includes(",") || normalized.includes(".")) {
    // Replace comma with period for parseFloat
    normalized = normalized.replace(",", ".")
    const meters = Number.parseFloat(normalized)

    // If valid number and reasonable range (0.5m to 2.5m)
    if (!Number.isNaN(meters) && meters > 0.5 && meters < 2.5) {
      return Math.round(meters * 100).toString()
    }
  }

  // Return as-is if already in cm format or invalid
  return normalized
}

export default function QuizPage() {
  const { trackLead, trackQuizStart, trackViewContent, trackQuizStep } = usePixel()
  const [currentStep, setCurrentStep] = useState(1)
  const [checkpoint, setCheckpoint] = useState<11 | 23 | null>(null)
  const [quizData, setQuizData] = useState<QuizData>(initialQuizData)
  const router = useRouter()
  const [currentUser, setCurrentUser] = useState<any>(null)
  const lockedAccountEmail = currentUser && !currentUser.isAnonymous && currentUser.emailVerified && currentUser.email ? String(currentUser.email) : ""
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState("")
  const [debugMode, setDebugMode] = useState(false)
  const sessionIdRef = useRef<string | null>(null)
  const lastViewedRef = useRef<number | null>(null)
  const hasInteractedRef = useRef(false)
  const entryTrackedRef = useRef(false)
  const submitLock = useRef(false)
  const questionRef = useRef<HTMLElement>(null)
  const visibleSteps = getQuizSteps(quizData.allergies)
  const progressIndex = Math.max(1, visibleSteps.indexOf(currentStep) + 1)

  useEffect(() => {
    if (!sessionIdRef.current) {
      sessionIdRef.current = `quiz_premium_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`
    }
    if (!entryTrackedRef.current) {
      entryTrackedRef.current = true
      trackViewContent({ content_name: "Quiz FitGoal", content_category: "quiz" })
    }
  }, [trackViewContent])

  useEffect(() => {
    if (lastViewedRef.current !== currentStep) {
      lastViewedRef.current = currentStep
      trackQuizStep(currentStep, QUIZ_CANONICAL_TOTAL)
      if (sessionIdRef.current) {
        void fetch("/api/track-quiz-step", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            sessionId: sessionIdRef.current,
            step: currentStep,
            totalSteps: QUIZ_CANONICAL_TOTAL,
            flowVersion: QUIZ_FLOW_VERSION,
            event: "view",
          }),
        }).catch(() => {})
      }
    }
    window.scrollTo({ top: 0, behavior: "auto" })
    questionRef.current?.focus({ preventScroll: true })
  }, [currentStep])

  useEffect(() => {
    if (checkpoint !== null) {
      window.scrollTo({ top: 0, behavior: "auto" })
      questionRef.current?.focus({ preventScroll: true })
    }
  }, [checkpoint])

  const [debugValues, setDebugValues] = useState({
    chest_left: { top: 23, left: 33, width: 14, height: 6, rotate: -90 },
    chest_right: { top: 23, right: 38, width: 14, height: 6, rotate: -90 },
    arm_upper_left: { top: 22, left: 23, width: 6, height: 12, rotate: 4 },
    arm_lower_left: { top: 37, left: 21, width: 5, height: 11, rotate: 2 },
    arm_upper_right: { top: 20, right: 27, width: 5, height: 11, rotate: -25 },
    arm_lower_right: { top: 32, right: 24, width: 5, height: 8, rotate: 29 },
    belly: { top: 31, left: 49, width: 22, height: 13, rotate: 0 },
    leg_upper_left: { top: 54, left: 34, width: 11, height: 14, rotate: -2 },
    leg_lower_left: { top: 73, left: 42, width: 5, height: 9, rotate: -17 },
    leg_upper_right: { top: 54, right: 40, width: 10, height: 14, rotate: 6 },
    leg_lower_right: { top: 72, right: 44, width: 6, height: 14, rotate: 9 },
    // Masculine markings
    m_chest_left: { top: 21, left: 34, width: 21, height: 11, rotate: -90 },
    m_chest_right: { top: 21, right: 32, width: 21, height: 11, rotate: -89 },
    m_arm_upper_left: { top: 23, left: 20, width: 9, height: 10, rotate: 4 },
    m_arm_lower_left: { top: 36, left: 17, width: 8, height: 12, rotate: 6 },
    m_arm_upper_right: { top: 23, right: 19, width: 9, height: 10, rotate: -12 },
    m_arm_lower_right: { top: 36, right: 15, width: 8, height: 12, rotate: -1 },
    m_abs_1_left: { top: 31, left: 40, width: 12, height: 4.5, rotate: 0 },
    m_abs_1_right: { top: 31, right: 40, width: 10, height: 4.5, rotate: 0 },
    m_abs_2_left: { top: 35, left: 40, width: 11, height: 4.5, rotate: 0 },
    m_abs_2_right: { top: 35, right: 40, width: 11, height: 4.5, rotate: 0 },
    m_abs_3_left: { top: 39, left: 41, width: 11, height: 4, rotate: 0 },
    m_abs_3_right: { top: 39, right: 41, width: 10, height: 4, rotate: 0 },
    m_leg_upper_left: { top: 50, left: 31, width: 16, height: 15, rotate: 12 },
    m_leg_lower_left: { top: 72, left: 23, width: 11, height: 16, rotate: 10 },
    m_leg_upper_right: { top: 50, right: 31, width: 16, height: 15, rotate: -12 },
    m_leg_lower_right: { top: 72, right: 25, width: 11, height: 16, rotate: -6 },
  })

  const updateDebugValue = (key: string, property: string, value: number) => {
    setDebugValues((prev) => ({
      ...prev,
      [key]: { ...prev[key], [property]: value },
    }))
  }

  const copyDebugValues = () => {
    navigator.clipboard.writeText(JSON.stringify(debugValues, null, 2))
    alert("Valores copiados para área de transferência!")
  }

  useEffect(() => {
    let active = true
    let authRevision = 0

    const restoreQuiz = async (user: any, revision: number) => {
      if (!active || revision !== authRevision || auth.currentUser?.uid !== user.uid) return
      setCurrentUser(user)
      try {
        localStorage.setItem("clientUid", user.uid)
      } catch {}
      if (!db) return
      try {
        const userDocSnap = await getDoc(doc(db, "users", user.uid))
        if (!active || revision !== authRevision || auth.currentUser?.uid !== user.uid || hasInteractedRef.current) return
        const saved = userDocSnap.data()?.quizData
        if (saved && typeof saved === "object") {
          setQuizData({
            ...initialQuizData,
            ...saved,
            cardioFeeling: saved.cardioFeeling || saved.exercisePreferences?.cardio || "",
            strengthFeeling: saved.strengthFeeling || saved.exercisePreferences?.pullups || "",
            stretchingFeeling: saved.stretchingFeeling || saved.exercisePreferences?.yoga || "",
            exercisePreferences: { ...initialQuizData.exercisePreferences, ...(saved.exercisePreferences || {}) },
            foodPreferences: { ...initialQuizData.foodPreferences, ...(saved.foodPreferences || {}) },
          })
        }
      } catch (error) {
        console.error("Erro ao carregar respostas existentes:", error)
      }
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const revision = ++authRevision
      if (user) {
        await restoreQuiz(user, revision)
        return
      }
      setCurrentUser(null)
      try {
        // The subsequent auth event restores its own UID; the revision guard
        // also allows this path if that event has not occurred yet.
        const anonymousUser = await signInAnonymously(auth)
        await restoreQuiz(anonymousUser.user, revision)
      } catch (error) {
        console.error("Error signing in anonymously:", error)
      }
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    const prefetchImages = () => {
      const imagesToPrefetch: string[] = []

      // Prefetch images for next step based on current step
      if (currentStep === 1) {
        // Next: Body type images
        imagesToPrefetch.push(
          "/images/male-ectomorph-real-new.webp",
          "/images/male-mesomorph-real-new.webp",
          "/images/male-endomorph-real-new.webp",
          "/images/female-ectomorph-real-new.webp",
          "/images/female-mesomorph-real-new.webp",
          "/images/female-endomorph-real-new.webp",
        )
      } else if (currentStep === 2) {
        // Based on gender, prefetch body type images
        if (quizData.gender === "mulher") {
          imagesToPrefetch.push(
            "/images/female-ectomorph-real-new.webp",
            "/images/female-mesomorph-real-new.webp",
            "/images/female-endomorph-real-new.webp",
          )
        } else {
          imagesToPrefetch.push(
            "/images/male-ectomorph-real-new.webp",
            "/images/male-mesomorph-real-new.webp",
            "/images/male-endomorph-real-new.webp",
          )
        }
      } else if (currentStep === 3) {
        // Next: Goals images
        imagesToPrefetch.push(
          "/images/calories-icon.webp",
          "/images/body-icon.webp",
          "/images/slim-body-icon.webp",
          "/images/better-health-icon.webp",
          "/images/training-icon.webp",
        )
      } else if (currentStep === 4) {
        // Next: Sub-goal images based on gender
        if (quizData.gender === "mulher") {
          imagesToPrefetch.push(
            "/images/female-ectomorph-real-new.webp",
            "/images/female-mesomorph-real-new.webp",
            "/images/female-endomorph-real-new.webp",
          )
        } else {
          imagesToPrefetch.push(
            "/images/male-ectomorph-real-new.webp",
            "/images/male-mesomorph-real-new.webp",
            "/images/male-endomorph-real-new.webp",
          )
        }
      } else if (currentStep === 16) {
        // Next: Exercise preferences images
        if (quizData.gender === "mulher") {
          imagesToPrefetch.push(
            "/images/female-cardio-real.webp",
            "/images/female-pullup-real.webp",
            "/images/female-stretching-real.webp",
          )
        } else {
          imagesToPrefetch.push(
            "/images/male-cardio-real.webp",
            "/images/male-pullup-real.webp",
            "/images/male-stretching-real.webp",
          )
        }
      }

      // Prefetch all images
      imagesToPrefetch.forEach((src) => {
        const img = new Image()
        img.src = src
      })
    }

    prefetchImages()
  }, [currentStep, quizData.gender, quizData.bodyType]) // Added quizData.bodyType to dependency array

  const calculateIMC = (weight: number, height: number): { imc: number; classification: string; status: string } => {
    const heightInMeters = height / 100
    const imc = weight / (heightInMeters * heightInMeters)

    let classification = ""
    let status = ""

    if (imc < 18.5) {
      classification = "Abaixo do peso"
      status = "underweight"
    } else if (imc < 25) {
      classification = "Peso normal"
      status = "normal"
    } else if (imc < 30) {
      classification = "Sobrepeso"
      status = "overweight"
    } else {
      classification = "Obesidade"
      status = "obese"
    }

    return { imc: Math.round(imc * 10) / 10, classification, status }
  }

  const updateQuizData = (key: keyof QuizData, value: any) => {
    setQuizData((prev) => {
      const normalizedValue = key === "height" ? normalizeHeight(value) : value
      const updated = { ...prev, [key]: normalizedValue }

      // Recalcular IMC se necessário
      if (key === "currentWeight" || key === "height" || key === "weight") {
        const weight = Number.parseFloat(
          key === "currentWeight" ? normalizedValue : prev.currentWeight || (key === "weight" ? normalizedValue : "0"),
        )

        const height = Number.parseFloat(key === "height" ? normalizedValue : prev.height || "0")

        if (weight > 0 && height > 0) {
          const imcData = calculateIMC(weight, height)
          updated.imc = imcData.imc
          updated.imcClassification = imcData.classification
          updated.imcStatus = imcData.status
        }
      }

      return updated
    })
  }

  const updateExercisePreference = (exercise: string, preference: string) => {
    setQuizData((prev) => ({
      ...prev,
      exercisePreferences: {
        ...prev.exercisePreferences,
        [exercise]: preference,
      },
    }))
  }

  const handleArrayUpdate = (field: keyof QuizData, value: string, checked: boolean) => {
    setQuizData((prev) => {
      const currentArray = prev[field] as string[]
      if (checked) {
        return { ...prev, [field]: [...currentArray, value] }
      } else {
        return { ...prev, [field]: currentArray.filter((item) => item !== value) }
      }
    })
  }

  const calculateTimeToGoal = () => {
    const current = Number.parseFloat(quizData.weight)
    const target = Number.parseFloat(quizData.targetWeight)
    if (isNaN(current) || isNaN(target) || current <= 0 || target <= 0) return ""

    const weightDifference = Math.abs(current - target)
    const weeksNeeded = Math.ceil(weightDifference / 0.75)
    const targetDate = new Date()
    targetDate.setDate(targetDate.getDate() + weeksNeeded * 7)

    const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
    const day = targetDate.getDate()
    const month = months[targetDate.getMonth()]
    const year = targetDate.getFullYear()

    return `${day} de ${month}. de ${year}`
  }

  const getCurrentDate = () => {
    const currentDate = new Date()
    const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
    const day = currentDate.getDate()
    const month = months[currentDate.getMonth()]
    const year = currentDate.getFullYear()
    return `${day} de ${month}. de ${year}`
  }

  const generateAndSavePlan = async (data: QuizData, userId: string) => {
    console.log("generateAndSavePlan: Iniciando para userId:", userId)

    if (!db) {
      console.error("generateAndSavePlan: Firestore DB não inicializado.")
      return false
    }

    const session = auth.currentUser
    if (!session || session.uid !== userId) return false

    try {
      // Salva quizData no Firestore (coleção users)
      const userDocRef = doc(db, "users", userId)
      await setDoc(
        userDocRef,
        {
          quizData: data,
          lastActivity: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      )
      console.log("generateAndSavePlan: Quiz data saved to Firestore (users collection) successfully:", userId)

      // Salva dados do lead no Firestore (coleção leads)
      const leadDocRef = doc(db, "leads", userId)
      await setDoc(
        leadDocRef,
        {
          quizData: data,
          email: data.email,
          name: data.name,
          leadSource: "quiz_completion",
          completedAt: new Date().toISOString(),
          status: "quiz_completed",
          imc: data.imc, // Agora vem do quizData
          imcClassification: data.imcClassification, // Agora vem do quizData
          primaryGoals: data.goal,
          bodyType: data.bodyType,
          experience: data.strengthTraining, // Mapear strengthTraining para experience
          gender: data.gender,
          age: data.age,
          dietPreferences: data.diet,
          hasAllergies: data.allergies === "sim",
          waterIntake: data.waterIntake,
          workoutTime: data.workoutTime,
          equipment: data.equipment,
          trainingDaysPerWeek: Number.parseInt(data.trainingDays || "3"), // Ensure it's a number
          lastActivity: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
        { merge: true },
      )
      console.log("generateAndSavePlan: Lead data saved to Firestore (leads collection) successfully:", userId)

      console.log("generateAndSavePlan: Chamando API /api/generate-plans-on-demand...")
      const controller = new AbortController()
      // Aumentar o tempo limite para 120 segundos (2 minutos)
      const timeoutId = setTimeout(() => {
        controller.abort()
        console.warn(
          "generateAndSavePlan: Requisição para /api/generate-plans-on-demand excedeu o tempo limite (120s).",
        )
      }, 120000) // 120 segundos

      const response = await (async () => {
        try {
          if (auth.currentUser?.uid !== session.uid) throw new Error("Sessão alterada")
          return await fetch("/api/generate-plans-on-demand", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${await session.getIdToken()}` },
            body: JSON.stringify({ userId: session.uid, scope: "both" }),
            signal: controller.signal,
          })
        } finally {
          clearTimeout(timeoutId)
        }
      })()

      if (response.ok) {
        const result = await response.json()
        console.log("generateAndSavePlan: API /api-generate-plans-on-demand response:", result)
        // A API agora é responsável por salvar dietPlan e workoutPlan no Firestore
        // Não é necessário salvá-los aqui novamente.
      } else {
        const errorData = await response.json()
        console.error("generateAndSavePlan: Erro da API /api/generate-plans-on-demand:", {
          status: response.status,
          statusText: response.statusText,
          error: errorData,
        })
        console.warn("generateAndSavePlan: A geração falhou. Mantendo os planos existentes.")
        return false
      }
      return true
    } catch (error) {
      console.error("generateAndSavePlan: Erro geral na função:", error)
      return false
    } finally {
      console.log("generateAndSavePlan: Finalizado.")
    }
  }

  const getBodyImage = (gender: string) => {
    if (gender === "mulher") {
      return "/images/female-ectomorph-real-new.webp"
    }
    return "/images/male-ectomorph-real-new.webp"
  }

  const getBodyTypeImageForFocus = () => {
    const isWoman = quizData.gender === "mulher"
    const bodyType = quizData.bodyType
    if (!bodyType) return getBodyImage(quizData.gender)

    switch (bodyType) {
      case "ectomorfo":
        return isWoman ? "/images/female-ectomorph-real-new.webp" : "/images/male-ectomorph-real-new.webp"
      case "mesomorfo":
        return isWoman ? "/images/female-mesomorph-real-new.webp" : "/images/male-mesomorph-real-new.webp"
      case "endomorfo":
        return isWoman ? "/images/female-endomorph-real-new.webp" : "/images/male-endomorph-real-new.webp"
      default:
        return getBodyImage(quizData.gender)
    }
  }

  const markInteraction = () => {
    if (!hasInteractedRef.current) {
      hasInteractedRef.current = true
      trackQuizStart()
    }
  }

  const nextStep = () => {
    markInteraction()
    if (currentStep === 11 || currentStep === 23) {
      setCheckpoint(currentStep)
      return
    }
    setCurrentStep(getAdjacentQuizStep(currentStep, quizData.allergies, 1))
  }

  const continueCheckpoint = () => {
    if (checkpoint === null || checkpoint !== currentStep) return
    setCheckpoint(null)
    setCurrentStep(getAdjacentQuizStep(currentStep, quizData.allergies, 1))
  }

  const prevStep = () => {
    if (isSubmitting) return
    if (checkpoint !== null) {
      setCheckpoint(null)
      return
    }
    setCurrentStep(getAdjacentQuizStep(currentStep, quizData.allergies, -1))
  }

  const activateOption = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      event.currentTarget.click()
    }
  }

  const handleSubmit = async () => {
    if (submitLock.current) return
    if (!currentUser?.uid || auth.currentUser?.uid !== currentUser.uid) {
      setSubmitError("Não foi possível conectar sua sessão. Aguarde um instante e tente novamente.")
      return
    }
    submitLock.current = true
    setIsSubmitting(true)
    setSubmitError("")

    try {
      // Use quizData.weight for IMC calculation as it's the most current weight input.
      const weightForIMC = Number.parseFloat(quizData.weight || "0")
      const heightForIMC = Number.parseFloat(quizData.height || "0")

      const { imc, classification, status } = calculateIMC(weightForIMC, heightForIMC)

      // Prepare updated quiz data before saving
      const normalizedQuizData = {
        ...quizData,
        email: lockedAccountEmail || quizData.email.trim(),
        name: quizData.name.trim(),
        uid: currentUser.uid, // Adicionar UID explicitamente
        currentWeight: quizData.weight, // Add currentWeight for results page
        imc: imc,
        imcClassification: classification,
        imcStatus: status,
        // </CHANGE> Renaming fields for consistency with the canProceed updates
        sweetsFrequency: quizData.sugarFrequency, // Use sweetsFrequency
        trainingDays: quizData.trainingDays, // Use trainingDays as string from slider
        trainingDaysPerWeek: Number(quizData.trainingDays ?? 5), // Add trainingDaysPerWeek synchronized with trainingDays
        exercisePreferences: {
          cardio: quizData.cardioFeeling || quizData.exercisePreferences.cardio,
          pullups: quizData.strengthFeeling || quizData.exercisePreferences.pullups,
          yoga: quizData.stretchingFeeling || quizData.exercisePreferences.yoga,
        },
        cardioFeeling: quizData.cardioFeeling || quizData.exercisePreferences.cardio,
        strengthFeeling: quizData.strengthFeeling || quizData.exercisePreferences.pullups,
        stretchingFeeling: quizData.stretchingFeeling || quizData.exercisePreferences.yoga,
        healthConditions: quizData.allergies === "sim" && quizData.allergyDetails.trim() ? [quizData.allergyDetails] : [], // Convert allergyDetails to healthConditions array
        supplement: quizData.wantsSupplement, // Use supplement field
        previousProblems: quizData.previousProblems, // Include previousProblems
        letMadMusclesChoose: quizData.letMadMusclesChoose, // Include letMadMusclesChoose
      }
      const updatedQuizData = {
        ...normalizedQuizData,
        calorieGoal: calculateScientificCalories(normalizedQuizData),
      }
      setQuizData(updatedQuizData)

      const userDocRef = doc(db, "users", currentUser.uid)
      const leadDocRef = doc(db, "leads", currentUser.uid)

      // Read both documents before committing. Re-answering the quiz updates
      // the same UID without resetting trial/payment or the original date.
      await runTransaction(db, async tx => {
        const [existingUserDoc, existingLeadDoc] = await Promise.all([tx.get(userDocRef),tx.get(leadDocRef)])
        if(auth.currentUser?.uid!==currentUser.uid) throw new Error("Sessão alterada")
        const existingUser=existingUserDoc.data()??{}, existingLead=existingLeadDoc.data()??{}
        const now=new Date().toISOString()
        const finalQuizData={...updatedQuizData,initialWeight:existingUser.quizData?.initialWeight||updatedQuizData.weight}
        const leadFields=quizRegistrationFields(existingLead,now)
        tx.set(userDocRef,{
          quizData:finalQuizData,email:updatedQuizData.email,name:updatedQuizData.name,updatedAt:now,
          ...(!isoDate(existingUser.createdAt)?{createdAt:isoDate(existingLead.createdAt)??leadFields.createdAt??now}:{}),
        },{merge:true})
        tx.set(leadDocRef,{
          quizData:finalQuizData,email:updatedQuizData.email,name:updatedQuizData.name,
          primaryGoals:updatedQuizData.goal,leadSource:"quiz_completion",...leadFields,
        },{merge:true})
      })

      try {
        localStorage.setItem("quizData", JSON.stringify(updatedQuizData))
        debugDataFlow("QUIZ_LOCALSTORAGE_SAVE", updatedQuizData)
      } catch (error) {
        console.error("[QUIZ] Storage failed:", error)
      }

      // Completion is recorded only after both documents are persisted.
      try {
        trackLead({ content_name: "Quiz FitGoal Completo", content_category: "quiz" })
      } catch (error) {
        console.warn("Não foi possível registrar o evento de lead:", error)
      }
      if (sessionIdRef.current) {
        try {
          const token = await currentUser.getIdToken()
          void fetch("/api/track-quiz-step", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            keepalive: true,
            body: JSON.stringify({
              sessionId: sessionIdRef.current,
              step: 30,
              totalSteps: QUIZ_CANONICAL_TOTAL,
              flowVersion: QUIZ_FLOW_VERSION,
              event: "complete",
            }),
          }).catch(() => {})
        } catch (error) {
          console.warn("Não foi possível registrar a conclusão do quiz:", error)
        }
      }
      router.push("/quiz/results")
    } catch (error) {
      console.error("handleSubmit: Erro no handleSubmit:", error)
      setSubmitError("Não conseguimos salvar suas respostas. Seus dados continuam nesta tela; tente novamente.")
      submitLock.current = false
      setIsSubmitting(false)
    }
  }

  const BodyIllustration = ({
    type = "normal",
    highlightAreas = [],
    className = "w-32 h-48",
    gender = "male",
  }: {
    type?: string
    highlightAreas?: string[]
    className?: string
    gender?: string
  }) => {
    const getBodyImage = () => {
      if (currentStep === 1) {
        return gender === "female" ? "/images/female-ectomorph-real-new.webp" : "/images/male-ectomorph-real-new.webp"
      }
      if (type === "ectomorfo") {
        return gender === "female" ? "/images/female-ectomorph-real-new.webp" : "/images/male-ectomorph-real-new.webp"
      }
      if (type === "mesomorfo") {
        return gender === "female" ? "/images/female-mesomorph-real-new.webp" : "/images/male-mesomorph-real-new.webp"
      }
      if (type === "endomorfo") {
        return gender === "female" ? "/images/female-endomorph-real-new.webp" : "/images/male-endomorph-real-new.webp"
      }
      return gender === "female" ? "/images/female-ectomorph-real-new.webp" : "/images/male-ectomorph-real-new.webp"
    }
    return (
      <div className={`${className} relative`}>
        <img
          src={getBodyImage() || "/placeholder.svg"}
          alt={`${gender} ${type} body type`}
          className="w-full h-full object-contain"
          onError={(e) => {
            e.currentTarget.style.display = "none"
            e.currentTarget.nextElementSibling.style.display = "block"
          }}
        />
        <svg viewBox="0 0 100 150" className="w-full h-full" style={{ display: "none" }}>
          <path
            d="M50 10 C45 10 40 15 40 25 L40 35 C35 40 35 50 40 55 L40 90 C40 95 35 100 30 105 L30 140 C30 145 35 150 40 150 L60 150 C65 150 70 145 70 140 L70 105 C65 100 60 95 60 90 L60 55 C65 50 65 40 60 35 L60 25 C60 15 55 10 50 10 Z"
            fill="#D4A574"
            stroke="#B8956A"
            strokeWidth="1"
          />
          <circle cx="50" cy="20" r="12" fill="#D4A574" stroke="#B8956A" strokeWidth="1" />
          <ellipse cx="25" cy="45" rx="8" ry="20" fill="#D4A574" stroke="#B8956A" strokeWidth="1" />
          <ellipse cx="75" cy="45" rx="8" ry="20" fill="#D4A574" stroke="#B8956A" strokeWidth="1" />
          <rect x="35" y="85" width="30" height="20" rx="3" fill="#4A90A4" />
        </svg>
        {highlightAreas.length > 0 && (
          <div className="absolute inset-0 pointer-events-none">
            {highlightAreas.map((area) => (
              <div
                key={area}
                className="absolute bg-lime-500 bg-opacity-30 rounded-full animate-pulse"
                style={{
                  ...(area === "Peito" && { top: "25%", left: "35%", width: "30%", height: "15%" }),
                  ...(area === "Braços" && { top: "20%", left: "10%", width: "20%", height: "40%" }),
                  ...(area === "Barriga" && { top: "45%", left: "30%", width: "40%", height: "20%" }),
                  ...(area === "Pernas" && { top: "65%", left: "25%", width: "50%", height: "35%" }),
                }}
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  const ExerciseIllustration = ({ type, className = "w-full h-48" }: { type: string; className?: string }) => {
    const getExerciseImage = () => {
      const isWoman = quizData.gender === "mulher"
      switch (type) {
        case "cardio":
          return isWoman ? "/images/female-cardio-real.webp" : "/images/male-cardio-real.webp"
        case "pullups":
          return isWoman ? "/images/female-pullup-real.webp" : "/images/male-pullup-real.webp"
        case "yoga":
          return isWoman ? "/images/female-stretching-real.webp" : "/images/male-stretching-real.webp"
        default:
          return isWoman ? "/images/female-cardio-real.webp" : "/images/male-cardio-real.webp"
      }
    }
    const getSVGFallback = () => {
      const illustrations = {
        cardio: (
          <svg viewBox="0 0 200 200" className={className}>
            <defs>
              <linearGradient id="bodyGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#D4A574" />
                <stop offset="100%" stopColor="#B8956A" />
              </linearGradient>
            </defs>
            <ellipse cx="100" cy="40" rx="15" ry="18" fill="url(#bodyGradient)" />
            <circle cx="100" cy="25" r="12" fill="url(#bodyGradient)" />
            <rect x="85" y="55" width="30" height="40" rx="15" fill="url(#bodyGradient)" />
            <ellipse cx="70" cy="65" rx="8" ry="20" fill="url(#bodyGradient)" transform="rotate(-30 70 65)" />
            <ellipse cx="130" cy="65" rx="8" ry="20" fill="url(#bodyGradient)" transform="rotate(30 130 65)" />
            <ellipse cx="90" cy="120" rx="8" ry="25" fill="url(#bodyGradient)" transform="rotate(-20 90 120)" />
            <ellipse cx="110" cy="120" rx="8" ry="25" fill="url(#bodyGradient)" transform="rotate(20 110 120)" />
            <rect x="85" y="85" width="30" height="20" rx="3" fill="#4A90A4" />
            <ellipse cx="85" cy="155" rx="12" ry="6" fill="#84CC16" />
            <ellipse cx="115" cy="155" rx="12" ry="6" fill="#84CC16" />
            <path d="M 60 80 Q 50 85 55 90" stroke="#84CC16" strokeWidth="2" fill="none" />
            <path d="M 140 80 Q 150 85 145 90" stroke="#84CC16" strokeWidth="2" fill="none" />
          </svg>
        ),
        pullups: (
          <svg viewBox="0 0 200 200" className={className}>
            <defs>
              <linearGradient id="bodyGradient2" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#D4A574" />
                <stop offset="100%" stopColor="#B8956A" />
              </linearGradient>
            </defs>
            <rect x="50" y="20" width="100" height="8" rx="4" fill="#666" />
            <circle cx="100" cy="45" r="12" fill="url(#bodyGradient2)" />
            <rect x="85" y="55" width="30" height="50" rx="15" fill="url(#bodyGradient2)" />
            <ellipse cx="85" cy="40" rx="6" ry="18" fill="url(#bodyGradient2)" />
            <ellipse cx="120" cy="40" rx="6" ry="18" fill="url(#bodyGradient2)" />
            <ellipse cx="90" cy="130" rx="8" ry="20" fill="url(#bodyGradient2)" transform="rotate(20 90 130)" />
            <ellipse cx="110" cy="130" rx="8" ry="20" fill="url(#bodyGradient2)" transform="rotate(-20 110 130)" />
            <rect x="85" y="95" width="30" height="20" rx="3" fill="#4A90A4" />
            <ellipse cx="85" cy="155" rx="10" ry="5" fill="#84CC16" />
            <ellipse cx="115" cy="155" rx="10" ry="5" fill="#84CC16" />
          </svg>
        ),
        yoga: (
          <svg viewBox="0 0 200 200" className={className}>
            <defs>
              <linearGradient id="bodyGradient4" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#D4A574" />
                <stop offset="100%" stopColor="#B8956A" />
              </linearGradient>
            </defs>
            <rect x="40" y="140" width="120" height="8" rx="4" fill="#8B4513" />
            <circle cx="100" cy="60" r="12" fill="url(#bodyGradient4)" />
            <rect x="85" y="70" width="30" height="35" rx="15" fill="url(#bodyGradient4)" />
            <ellipse cx="85" cy="85" rx="6" ry="15" fill="url(#bodyGradient4)" transform="rotate(-20 85 85)" />
            <ellipse cx="115" cy="85" rx="6" ry="15" fill="url(#bodyGradient4)" transform="rotate(20 115 85)" />
            <ellipse cx="85" cy="120" rx="12" ry="8" fill="url(#bodyGradient4)" transform="rotate(30 85 120)" />
            <ellipse cx="115" cy="120" rx="12" ry="8" fill="url(#bodyGradient4)" transform="rotate(-30 115 120)" />
            <rect x="85" y="95" width="30" height="15" rx="3" fill="#4A90A4" />
            <circle cx="100" cy="80" r="3" fill="#D4A574" />
            <circle cx="60" cy="50" r="2" fill="#84CC16" opacity="0.7" />
            <circle cx="140" cy="45" r="2" fill="#84CC16" opacity="0.7" />
            <circle cx="70" cy="40" r="1.5" fill="#84CC16" opacity="0.5" />
          </svg>
        ),
      }
      return illustrations[type as keyof typeof illustrations]
    }
    return (
      <div className="flex justify-center">
        <img
          src={getExerciseImage() || "/placeholder.svg"}
          alt={`${type} exercise`}
          className={`${className} object-contain`}
          onError={(e) => {
            e.currentTarget.style.display = "none"
            e.currentTarget.nextElementSibling.style.display = "block"
          }}
        />
        <div style={{ display: "none" }}>{getSVGFallback()}</div>
      </div>
    )
  }

  const getBodyFatImage = () => {
    const isMale = quizData.gender === "homem"

    if (isMale) {
      // Male images: mone.webp to meight.webp
      if (quizData.bodyFat <= 10) return "/images/mone.webp"
      if (quizData.bodyFat <= 15) return "/images/mtwo.webp"
      if (quizData.bodyFat <= 20) return "/images/mthree.webp"
      if (quizData.bodyFat <= 25) return "/images/mfour.webp"
      if (quizData.bodyFat <= 30) return "/images/mfive.webp"
      if (quizData.bodyFat <= 35) return "/images/msix.webp"
      if (quizData.bodyFat <= 39) return "/images/mseven.webp"
      return "/images/meight.webp"
    } else {
      // Female images: bodyfat-one.webp to bodyfat-eight.webp
      const imagePath =
        quizData.bodyFat <= 10
          ? "/images/bodyfat-one.webp"
          : quizData.bodyFat <= 15
            ? "/images/bodyfat-two.webp"
            : quizData.bodyFat <= 20
              ? "/images/bodyfat-three.webp"
              : quizData.bodyFat <= 25
                ? "/images/bodyfat-four.webp"
                : quizData.bodyFat <= 30
                  ? "/images/bodyfat-five.webp"
                  : quizData.bodyFat <= 35
                    ? "/images/bodyfat-six.webp"
                    : quizData.bodyFat <= 39
                      ? "/images/bodyfat-seven.webp"
                      : "/images/bodyfat-eight.webp"

      return imagePath
    }
  }

  const getBodyFatRange = () => {
    if (quizData.bodyFat <= 10) return "5-10%"
    if (quizData.bodyFat <= 15) return "11-15%"
    if (quizData.bodyFat <= 20) return "16-20%"
    if (quizData.bodyFat <= 25) return "21-25%"
    if (quizData.bodyFat <= 30) return "26-30%"
    if (quizData.bodyFat <= 35) return "31-35%"
    if (quizData.bodyFat <= 39) return "36-39%"
    return ">40%"
  }

  const canProceed = () => {
    switch (currentStep) {
      case 1:
        return quizData.gender !== ""
      case 2:
        return quizData.bodyType !== ""
      case 3:
        return quizData.goal.length > 0
      case 4:
        return quizData.weightChangeType !== ""
      // </CHANGE>
      case 5: // Updated from 4
        return quizData.bodyFat !== 0
      case 6: // Updated from 5
        return quizData.problemAreas.length > 0
      case 7: // Updated from 6. Sweets Frequency
        return quizData.diet !== ""
      case 8: // Updated from 7. Alcohol Frequency
        return quizData.sugarFrequency.length > 0
      case 9: // Updated from 8. Water Intake
        return quizData.alcoholFrequency !== undefined && quizData.alcoholFrequency !== ""
      case 10: // Updated from 9. Age
        return quizData.waterIntake !== ""
      case 11: {
        const height = Number(normalizeHeight(quizData.height))
        const weight = Number(quizData.weight)
        const target = Number(quizData.targetWeight)
        return Number.isInteger(quizData.age) && quizData.age >= 16 && quizData.age <= 80
          && Number.isFinite(height) && height >= 50 && height <= 250
          && Number.isFinite(weight) && weight >= 1 && weight <= 500
          && Number.isFinite(target) && target >= 1 && target <= 500
      }
      case 15:
        return Boolean(quizData.strengthTraining)
      case 16:
        return Boolean(quizData.cardioFeeling && quizData.strengthFeeling && quizData.stretchingFeeling)
      case 19: // Updated from 18. Additional Goals
        // Allow proceeding even if no previous problems are selected, as user can select "Não tenho"
        return true
      case 20: // Updated from 19. Equipment
        return quizData.additionalGoals.length > 0
      case 21: // Updated from 20. Workout Time
        return quizData.equipment.length > 0
      case 22: // Updated from 21. Food Preferences
        return quizData.workoutTime !== ""
      case 23:
        return Number(quizData.trainingDays) >= 1 && Number(quizData.trainingDays) <= 7
      case 24: // Updated from 22. Allergies
        // Allow proceeding if "Let Mad Muscles Choose" is true or if at least one food preference is selected
        return quizData.letMadMusclesChoose || Object.values(quizData.foodPreferences).some((arr) => arr.length > 0)
      case 25: // Updated from 23. Allergy Details (only if allergies is 'sim')
        return quizData.allergies !== ""
      case 26: // Updated from 24. Supplement Interest
        return quizData.allergies === "sim" && Boolean(quizData.allergyDetails.trim())
      case 27: // Updated from 25. Supplement Recommendation
        return quizData.wantsSupplement !== ""
      case 28:
        return Boolean(quizData.name.trim()) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lockedAccountEmail || quizData.email.trim())
      case 30: // Final submit
        // Training days per week is now handled by step 23.
        // This step is now the final submit.
        return true

      // </CHANGE>
      default:
        return true
    }
  }

  const renderStep = () => {
    switch (currentStep) {
      case 1:
        return (
          <div className={styles.screen}>
            <div className="relative z-10 text-center space-y-2 sm:space-y-4">
              <h2 className="text-2xl sm:text-3xl font-bold text-white">Qual o seu gênero?</h2>
            </div>
            <div className="relative z-10 grid grid-cols-2 gap-3 sm:gap-4 max-w-lg w-full mx-auto">
              {[
                {
                  value: "homem",
                  label: "Homem",
                  icon: "/images/male-gender-icon.webp",
                },
                {
                  value: "mulher",
                  label: "Mulher",
                  icon: "/images/female-gender-icon.webp",
                },
              ].map((gender) => (
                <div
                  role="button" tabIndex={0} onKeyDown={activateOption} aria-pressed={quizData.gender === gender.value}
                  key={gender.value}
                  onClick={() => {
                    updateQuizData("gender", gender.value)
                    nextStep()
                  }}
                  className={`${styles.option} backdrop-blur-sm rounded-lg p-4 sm:p-6 transition-all cursor-pointer flex flex-col items-center justify-center gap-3 sm:gap-4
                    ${quizData.gender === gender.value
                      ? "border-2 border-lime-500 bg-lime-500/10"
                      : "border border-white/10 bg-white/5"
                    }`}
                >
                  <img
                    src={gender.icon || "/placeholder.svg"}
                    alt={gender.label}
                    className="w-16 h-16 sm:w-20 sm:h-20 object-contain"
                  />
                  <h3 className="text-lg sm:text-xl font-bold text-white">{gender.label}</h3>
                </div>
              ))}
            </div>
          </div>
        )

      case 2:
        const getBodyTypeImage = (type: string) => {
          const isWoman = quizData.gender === "mulher"
          switch (type) {
            case "ectomorfo":
              return isWoman ? "/images/female-ectomorph-real-new.webp" : "/images/male-ectomorph-real-new.webp"
            case "mesomorfo":
              return isWoman ? "/images/female-mesomorph-real-new.webp" : "/images/male-mesomorph-real-new.webp"
            case "endomorfo":
              return isWoman ? "/images/female-endomorph-real-new.webp" : "/images/male-endomorph-real-new.webp"
            default:
              return "/placeholder.svg"
          }
        }
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-2 sm:space-y-4">
              <h2 className="text-2xl sm:text-2xl md:text-3xl font-bold text-white">Qual imagem mais se aproxima do seu perfil?</h2>
              <p>Escolha uma referência visual. Ela não determina seu potencial físico.</p>
            </div>
            <div className={styles.options}>
              {[
                { value: "ectomorfo", label: "Ectomorfo", desc: "Estrutura mais estreita" },
                { value: "mesomorfo", label: "Mesomorfo", desc: "Estrutura mais atlética" },
                { value: "endomorfo", label: "Endomorfo", desc: "Estrutura mais larga" },
              ].map((type) => (
                <div
                  role="button" tabIndex={0} onKeyDown={activateOption} aria-pressed={quizData.bodyType === type.value}
                  key={type.value}
                  className={`${styles.option} backdrop-blur-sm rounded-lg p-4 sm:p-4 md:p-6 cursor-pointer transition-all flex items-center justify-between gap-3 sm:gap-4
                    ${quizData.bodyType === type.value
                      ? "border-2 border-lime-500 bg-lime-500/10"
                      : "border border-white/10 bg-white/5"
                    }`}
                  onClick={() => {
                    updateQuizData("bodyType", type.value)
                    nextStep()
                  }}
                >
                  <div className="flex-1">
                    <h3 className="text-lg sm:text-xl md:text-2xl font-bold text-white mb-1 sm:mb-2">{type.label}</h3>
                    <p className="text-gray-400 text-sm sm:text-sm md:text-lg">{type.desc}</p>
                  </div>
                  <div className="flex-shrink-0 ml-3 sm:ml-4 md:ml-6">
                    <img
                      src={getBodyTypeImage(type.value) || "/placeholder.svg"}
                      alt={`${type.label} body type`}
                      className="w-auto h-24 sm:h-28 object-contain"
                      onError={(e) => {
                        e.currentTarget.src = "/placeholder.svg"
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )

      case 3:
        const getGoalIcon = (goalValue: string) => {
          switch (goalValue) {
            case "perder-peso":
              return "/images/calories-icon.webp"
            case "ganhar-massa":
              return quizData.gender === "mulher" ? "/images/slim-body-icon.webp" : "/images/body-icon.webp"
            case "melhorar-saude":
              return "/images/better-health-icon.webp"
            case "aumentar-resistencia":
              return "/images/training-icon.webp"
            default:
              return "/placeholder.svg"
          }
        }
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-2 sm:space-y-4">
              <h2 className="text-2xl sm:text-2xl md:text-3xl font-bold text-white">O que você deseja conquistar?</h2>
              <p className="text-base sm:text-base text-gray-300">Selecione todos que se aplicam</p>
            </div>
            <div className={styles.options}>
              {[
                { value: "perder-peso", label: "Perder peso e queimar gordura" },
                { value: "ganhar-massa", label: "Ganhar massa muscular e definir o corpo" },
                { value: "melhorar-saude", label: "Melhorar minha saúde, disposição e bem-estar" },
                { value: "aumentar-resistencia", label: "Aumentar a minha resistência física" },
              ].map((goal) => (
                <div
                  role="button" tabIndex={0} onKeyDown={activateOption} aria-pressed={quizData.goal.includes(goal.value)}
                  key={goal.value}
                  className={`${styles.option} backdrop-blur-sm rounded-lg p-4 sm:p-4 md:p-6 cursor-pointer transition-all flex items-center gap-4 ${quizData.goal.includes(goal.value)
                    ? "border-2 border-lime-500 bg-lime-500/10"
                    : "border border-white/10 bg-white/5"
                    }`}
                  onClick={() => handleArrayUpdate("goal", goal.value, !quizData.goal.includes(goal.value))}
                >
                  <img
                    src={getGoalIcon(goal.value) || "/placeholder.svg"}
                    alt={goal.label}
                    className="w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 object-contain flex-shrink-0"
                    onError={(e) => {
                      e.currentTarget.src = "/placeholder.svg"
                    }}
                  />
                  <h3 className="text-base sm:text-lg md:text-xl font-bold text-white">{goal.label}</h3>
                </div>
              ))}
            </div>
            <button
              onClick={nextStep}
              disabled={!canProceed()}
              className={styles.primary}
            >
              Continuar <ArrowRight size={18} aria-hidden="true"/>
            </button>
          </div>
        )

      case 4: // Renamed from 3.5
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">Como o seu peso costuma mudar?</h2>
            </div>
            <div className="space-y-4">
              {[
                { value: "gain-fast-lose-slow", label: "Ganho peso rápido, mas perco devagar" },
                { value: "gain-lose-easily", label: "Ganho e perco peso facilmente" },
                { value: "struggle-to-gain", label: "Tenho dificuldade para ganhar peso ou músculos" },
              ].map((option) => (
                <button
                  type="button" aria-pressed={quizData.weightChangeType === option.value}
                  key={option.value}
                  onClick={() => {
                    updateQuizData("weightChangeType", option.value)
                    nextStep()
                  }}
                  className={`${styles.option} w-full backdrop-blur-sm rounded-lg p-5 sm:p-6 cursor-pointer transition-all text-left ${quizData.weightChangeType === option.value
                    ? "border-2 border-lime-500 bg-lime-500/10"
                    : "border border-white/10 bg-white/5 hover:bg-white/10"
                    }`}
                >
                  <div className="flex items-center gap-4">
                    <div
                      className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${quizData.weightChangeType === option.value ? "border-lime-500 bg-lime-500" : "border-white/30"
                        }`}
                    >
                      {quizData.weightChangeType === option.value && <div className="w-3 h-3 rounded-full bg-white" />}
                    </div>
                    <span className="text-base sm:text-lg text-white">{option.label}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )

      case 5: // Updated from 4
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">Qual referência de gordura corporal mais se aproxima da sua?</h2>
              <p className="text-gray-300">Deslize para comparar as imagens. É apenas uma referência visual, não uma medição.</p>
            </div>
            <div className="relative flex flex-col items-center">
              {/* Body fat image */}
              <div className={styles.bodyFatFigure}>
                

                <img
                  src={getBodyFatImage() || "/placeholder.svg"}
                  alt={`Referência visual de composição corporal: ${getBodyFatRange()}`}
                  className="relative w-full h-full object-contain transition-opacity duration-500"
                  onError={(e) => {
                    e.currentTarget.src = "/placeholder.svg"
                  }}
                />
              </div>

              {/* Slider stays below the full illustration */}
              <div className="relative max-w-md w-full z-20">
                <div className={styles.sliderCard}>
                  <div className={styles.sliderValue} aria-live="polite">
                    <span>Faixa selecionada</span>
                    <strong>{getBodyFatRange()}</strong>
                  </div>
                  {/* Custom styled slider */}
                  <div className="relative">
                    <Slider
                      value={[quizData.bodyFat]}
                      onValueChange={(value) => updateQuizData("bodyFat", value[0])}
                      max={45}
                      min={5}
                      step={1}
                      className="w-full body-fat-slider"
                      aria-label="Faixa ilustrativa de gordura corporal"
                      aria-valuetext={getBodyFatRange()}
                    />
                  </div>

                  {/* Min and max labels below slider */}
                  <div className="flex justify-between text-gray-400 text-sm">
                    <span>5–10%</span>
                    <span>{">40%"}</span>
                  </div>
                </div>
              </div>
            </div>
            <div className={styles.actionRow}>
              <button
                onClick={nextStep}
                disabled={!canProceed()}
                className={styles.primary}
              >
                Continuar <ArrowRight size={18} aria-hidden="true"/>
              </button>
            </div>
          </div>
        )

      case 6:
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">Qual área você quer focar mais?</h2>
              <p className="text-gray-300">Selecione todos que se aplicam</p>
            </div>
            <div className={styles.bodyFocusGrid}>
              <div
                className={`${styles.bodyFocusFigure} ${quizData.gender === "mulher" ? styles.femaleFigure : ""}`}
              >
                <img
                  src={quizData.gender === "mulher" ? "/images/wbody.webp" : "/images/body.webp"}
                  alt="Corpo base"
                  className="w-full h-full object-contain relative z-10"
                  style={quizData.gender === "mulher" ? { mixBlendMode: "lighten" } : {}}
                />

                {/* MASCULINE PROBLEM AREAS */}
                {quizData.gender !== "mulher" &&
                  (quizData.problemAreas.includes("Peito") || quizData.problemAreas.includes("Tudo")) && (
                    <>
                      {/* Peitoral esquerdo */}
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.m_chest_left.top}%`,
                          left: `${debugValues.m_chest_left.left}%`,
                          width: `${debugValues.m_chest_left.width}%`,
                          height: `${debugValues.m_chest_left.height}%`,
                          borderRadius: "50% 50% 45% 55% / 55% 45% 60% 40%",
                          transform: `rotate(${debugValues.m_chest_left.rotate}deg)`,
                          boxShadow: "inset 0 0 20px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                      {/* Peitoral direito */}
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.m_chest_right.top}%`,
                          right: `${debugValues.m_chest_right.right}%`,
                          width: `${debugValues.m_chest_right.width}%`,
                          height: `${debugValues.m_chest_right.height}%`,
                          borderRadius: "50% 50% 55% 45% / 45% 55% 40% 60%",
                          transform: `rotate(${debugValues.m_chest_right.rotate}deg)`,
                          boxShadow: "inset 0 0 20px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                    </>
                  )}

                {quizData.gender !== "mulher" &&
                  (quizData.problemAreas.includes("Braços") || quizData.problemAreas.includes("Tudo")) && (
                    <>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.m_arm_upper_left.top}%`,
                          left: `${debugValues.m_arm_upper_left.left}%`,
                          width: `${debugValues.m_arm_upper_left.width}%`,
                          height: `${debugValues.m_arm_upper_left.height}%`,
                          borderRadius: "45% 55% 50% 50% / 50% 50% 45% 55%",
                          transform: `rotate(${debugValues.m_arm_upper_left.rotate}deg)`,
                          boxShadow: "inset 0 0 15px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/90"
                        style={{
                          top: `${debugValues.m_arm_lower_left.top}%`,
                          left: `${debugValues.m_arm_lower_left.left}%`,
                          width: `${debugValues.m_arm_lower_left.width}%`,
                          height: `${debugValues.m_arm_lower_left.height}%`,
                          borderRadius: "40% 60% 50% 50% / 60% 40% 50% 50%",
                          transform: `rotate(${debugValues.m_arm_lower_left.rotate}deg)`,
                          boxShadow: "inset 0 0 12px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.m_arm_upper_right.top}%`,
                          right: `${debugValues.m_arm_upper_right.right}%`,
                          width: `${debugValues.m_arm_upper_right.width}%`,
                          height: `${debugValues.m_arm_upper_right.height}%`,
                          borderRadius: "55% 45% 50% 50% / 50% 50% 55% 45%",
                          transform: `rotate(${debugValues.m_arm_upper_right.rotate}deg)`,
                          boxShadow: "inset 0 0 15px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/90"
                        style={{
                          top: `${debugValues.m_arm_lower_right.top}%`,
                          right: `${debugValues.m_arm_lower_right.right}%`,
                          width: `${debugValues.m_arm_lower_right.width}%`,
                          height: `${debugValues.m_arm_lower_right.height}%`,
                          borderRadius: "60% 40% 50% 50% / 40% 60% 50% 50%",
                          transform: `rotate(${debugValues.m_arm_lower_right.rotate}deg)`,
                          boxShadow: "inset 0 0 12px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                    </>
                  )}

                {quizData.gender !== "mulher" &&
                  (quizData.problemAreas.includes("Barriga") || quizData.problemAreas.includes("Tudo")) && (
                    <>
                      {/* Abdômen superior esquerdo */}
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.m_abs_1_left.top}%`,
                          left: `${debugValues.m_abs_1_left.left}%`,
                          width: `${debugValues.m_abs_1_left.width}%`,
                          height: `${debugValues.m_abs_1_left.height}%`,
                          borderRadius: "45% 55% 40% 60%",
                          boxShadow: "inset 0 0 10px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                      {/* Abdômen superior direito */}
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.m_abs_1_right.top}%`,
                          right: `${debugValues.m_abs_1_right.right}%`,
                          width: `${debugValues.m_abs_1_right.width}%`,
                          height: `${debugValues.m_abs_1_right.height}%`,
                          borderRadius: "55% 45% 60% 40%",
                          boxShadow: "inset 0 0 10px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                      {/* Abdômen médio esquerdo */}
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.m_abs_2_left.top}%`,
                          left: `${debugValues.m_abs_2_left.left}%`,
                          width: `${debugValues.m_abs_2_left.width}%`,
                          height: `${debugValues.m_abs_2_left.height}%`,
                          borderRadius: "40% 60% 45% 55%",
                          boxShadow: "inset 0 0 10px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                      {/* Abdômen médio direito */}
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.m_abs_2_right.top}%`,
                          right: `${debugValues.m_abs_2_right.right}%`,
                          width: `${debugValues.m_abs_2_right.width}%`,
                          height: `${debugValues.m_abs_2_right.height}%`,
                          borderRadius: "60% 40% 55% 45%",
                          boxShadow: "inset 0 0 10px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                      {/* Abdômen inferior esquerdo */}
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.m_abs_3_left.top}%`,
                          left: `${debugValues.m_abs_3_left.left}%`,
                          width: `${debugValues.m_abs_3_left.width}%`,
                          height: `${debugValues.m_abs_3_left.height}%`,
                          borderRadius: "45% 55% 50% 50%",
                          boxShadow: "inset 0 0 10px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                      {/* Abdômen inferior direito */}
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.m_abs_3_right.top}%`,
                          right: `${debugValues.m_abs_3_right.right}%`,
                          width: `${debugValues.m_abs_3_right.width}%`,
                          height: `${debugValues.m_abs_3_right.height}%`,
                          borderRadius: "55% 45% 50% 50%",
                          boxShadow: "inset 0 0 10px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                    </>
                  )}

                {quizData.gender !== "mulher" &&
                  (quizData.problemAreas.includes("Pernas") || quizData.problemAreas.includes("Tudo")) && (
                    <>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.m_leg_upper_left.top}%`,
                          left: `${debugValues.m_leg_upper_left.left}%`,
                          width: `${debugValues.m_leg_upper_left.width}%`,
                          height: `${debugValues.m_leg_upper_left.height}%`,
                          borderRadius: "50% 50% 45% 55% / 60% 60% 40% 40%",
                          transform: `rotate(${debugValues.m_leg_upper_left.rotate}deg)`,
                          boxShadow: "inset 0 0 15px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/90"
                        style={{
                          top: `${debugValues.m_leg_lower_left.top}%`,
                          left: `${debugValues.m_leg_lower_left.left}%`,
                          width: `${debugValues.m_leg_lower_left.width}%`,
                          height: `${debugValues.m_leg_lower_left.height}%`,
                          borderRadius: "50% 50% 40% 60% / 60% 60% 50% 50%",
                          transform: `rotate(${debugValues.m_leg_lower_left.rotate}deg)`,
                          boxShadow: "inset 0 0 12px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.m_leg_upper_right.top}%`,
                          right: `${debugValues.m_leg_upper_right.right}%`,
                          width: `${debugValues.m_leg_upper_right.width}%`,
                          height: `${debugValues.m_leg_upper_right.height}%`,
                          borderRadius: "50% 50% 55% 45% / 60% 60% 40% 40%",
                          transform: `rotate(${debugValues.m_leg_upper_right.rotate}deg)`,
                          boxShadow: "inset 0 0 15px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/90"
                        style={{
                          top: `${debugValues.m_leg_lower_right.top}%`,
                          right: `${debugValues.m_leg_lower_right.right}%`,
                          width: `${debugValues.m_leg_lower_right.width}%`,
                          height: `${debugValues.m_leg_lower_right.height}%`,
                          borderRadius: "50% 50% 60% 40% / 60% 60% 50% 50%",
                          transform: `rotate(${debugValues.m_leg_lower_right.rotate}deg)`,
                          boxShadow: "inset 0 0 12px rgba(0, 255, 255, 0.3)",
                        }}
                      ></div>
                    </>
                  )}

                {/* FEMININE PROBLEM AREAS */}
                {quizData.gender === "mulher" &&
                  (quizData.problemAreas.includes("Peito") || quizData.problemAreas.includes("Tudo")) && (
                    <>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/90 animate-pulse"
                        style={{
                          top: `${debugValues.chest_left.top}%`,
                          left: `${debugValues.chest_left.left}%`,
                          width: `${debugValues.chest_left.width}%`,
                          height: `${debugValues.chest_left.height}%`,
                          borderRadius: "50% 50% 45% 55% / 55% 55% 45% 45%",
                          transform: `rotate(${debugValues.chest_left.rotate}deg)`,
                          boxShadow: "inset 0 0 25px rgba(0, 255, 255, 0.5), 0 0 15px rgba(0, 200, 200, 0.3)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/90 animate-pulse"
                        style={{
                          top: `${debugValues.chest_right.top}%`,
                          right: `${debugValues.chest_right.right}%`,
                          width: `${debugValues.chest_right.width}%`,
                          height: `${debugValues.chest_right.height}%`,
                          borderRadius: "50% 50% 55% 45% / 55% 55% 45% 45%",
                          transform: `rotate(${debugValues.chest_right.rotate}deg)`,
                          boxShadow: "inset 0 0 25px rgba(0, 255, 255, 0.5), 0 0 15px rgba(0, 200, 200, 0.3)",
                        }}
                      ></div>
                    </>
                  )}

                {quizData.gender === "mulher" &&
                  (quizData.problemAreas.includes("Braços") || quizData.problemAreas.includes("Tudo")) && (
                    <>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.arm_upper_left.top}%`,
                          left: `${debugValues.arm_upper_left.left}%`,
                          width: `${debugValues.arm_upper_left.width}%`,
                          height: `${debugValues.arm_upper_left.height}%`,
                          borderRadius: "50% 50% 45% 55% / 55% 55% 45% 45%",
                          transform: `rotate(${debugValues.arm_upper_left.rotate}deg)`,
                          boxShadow: "inset 0 0 18px rgba(0, 255, 255, 0.4)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/90"
                        style={{
                          top: `${debugValues.arm_lower_left.top}%`,
                          left: `${debugValues.arm_lower_left.left}%`,
                          width: `${debugValues.arm_lower_left.width}%`,
                          height: `${debugValues.arm_lower_left.height}%`,
                          borderRadius: "45% 55% 50% 50% / 60% 60% 40% 40%",
                          transform: `rotate(${debugValues.arm_lower_left.rotate}deg)`,
                          boxShadow: "inset 0 0 15px rgba(0, 255, 255, 0.4)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.arm_upper_right.top}%`,
                          right: `${debugValues.arm_upper_right.right}%`,
                          width: `${debugValues.arm_upper_right.width}%`,
                          height: `${debugValues.arm_upper_right.height}%`,
                          borderRadius: "50% 50% 55% 45% / 55% 55% 45% 45%",
                          transform: `rotate(${debugValues.arm_upper_right.rotate}deg)`,
                          boxShadow: "inset 0 0 18px rgba(0, 255, 255, 0.4)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/90"
                        style={{
                          top: `${debugValues.arm_lower_right.top}%`,
                          right: `${debugValues.arm_lower_right.right}%`,
                          width: `${debugValues.arm_lower_right.width}%`,
                          height: `${debugValues.arm_lower_right.height}%`,
                          borderRadius: "55% 45% 50% 50% / 60% 60% 40% 40%",
                          transform: `rotate(${debugValues.arm_lower_right.rotate}deg)`,
                          boxShadow: "inset 0 0 15px rgba(0, 255, 255, 0.4)",
                        }}
                      ></div>
                    </>
                  )}

                {quizData.gender === "mulher" &&
                  (quizData.problemAreas.includes("Barriga") || quizData.problemAreas.includes("Tudo")) && (
                    <div
                      className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                      style={{
                        top: `${debugValues.belly.top}%`,
                        left: `${debugValues.belly.left}%`,
                        transform: `translateX(-50%) rotate(${debugValues.belly.rotate}deg)`,
                        width: `${debugValues.belly.width}%`,
                        height: `${debugValues.belly.height}%`,
                        borderRadius: "45% 55% 50% 50% / 40% 40% 60% 60%",
                        boxShadow: "inset 0 0 25px rgba(0, 255, 255, 0.4)",
                      }}
                    ></div>
                  )}

                {quizData.gender === "mulher" &&
                  (quizData.problemAreas.includes("Pernas") || quizData.problemAreas.includes("Tudo")) && (
                    <>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.leg_upper_left.top}%`,
                          left: `${debugValues.leg_upper_left.left}%`,
                          width: `${debugValues.leg_upper_left.width}%`,
                          height: `${debugValues.leg_upper_left.height}%`,
                          borderRadius: "50% 50% 45% 55% / 60% 60% 40% 40%",
                          transform: `rotate(${debugValues.leg_upper_left.rotate}deg)`,
                          boxShadow: "inset 0 0 20px rgba(0, 255, 255, 0.4)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/90"
                        style={{
                          top: `${debugValues.leg_lower_left.top}%`,
                          left: `${debugValues.leg_lower_left.left}%`,
                          width: `${debugValues.leg_lower_left.width}%`,
                          height: `${debugValues.leg_lower_left.height}%`,
                          borderRadius: "50% 50% 45% 55% / 65% 65% 35% 35%",
                          transform: `rotate(${debugValues.leg_lower_left.rotate}deg)`,
                          boxShadow: "inset 0 0 18px rgba(0, 255, 255, 0.4)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/95 animate-pulse"
                        style={{
                          top: `${debugValues.leg_upper_right.top}%`,
                          right: `${debugValues.leg_upper_right.right}%`,
                          width: `${debugValues.leg_upper_right.width}%`,
                          height: `${debugValues.leg_upper_right.height}%`,
                          borderRadius: "50% 50% 55% 45% / 60% 60% 40% 40%",
                          transform: `rotate(${debugValues.leg_upper_right.rotate}deg)`,
                          boxShadow: "inset 0 0 20px rgba(0, 255, 255, 0.4)",
                        }}
                      ></div>
                      <div
                        className="absolute pointer-events-none z-20 bg-cyan-600/90"
                        style={{
                          top: `${debugValues.leg_lower_right.top}%`,
                          right: `${debugValues.leg_lower_right.right}%`,
                          width: `${debugValues.leg_lower_right.width}%`,
                          height: `${debugValues.leg_lower_right.height}%`,
                          borderRadius: "50% 50% 60% 40% / 60% 60% 50% 50%",
                          transform: `rotate(${debugValues.leg_lower_right.rotate}deg)`,
                          boxShadow: "inset 0 0 18px rgba(0, 255, 255, 0.4)",
                        }}
                      ></div>
                    </>
                  )}
              </div>

              {debugMode && (
                <div className="w-96 max-h-[600px] overflow-y-auto bg-gray-900/95 rounded-lg p-4 space-y-4 border border-purple-500">
                  <div className="flex justify-between items-center sticky top-0 bg-gray-900 pb-2 border-b border-purple-500">
                    <h3 className="text-lg font-bold text-white">
                      Ajustar Marcações ({quizData.gender === "mulher" ? "Feminino" : "Masculino"})
                    </h3>
                    <button
                      onClick={copyDebugValues}
                      className="px-3 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-sm"
                    >
                      Copiar Valores
                    </button>
                  </div>

                  {Object.entries(debugValues)
                    .filter(([key]) => (quizData.gender === "mulher" ? !key.startsWith("m_") : key.startsWith("m_")))
                    .map(([key, values]) => (
                      <div key={key} className="space-y-2 border-b border-gray-700 pb-3">
                        <h4 className="text-sm font-semibold text-purple-300">
                          {key.replace(/m_/g, "").replace(/_/g, " ").toUpperCase()}
                        </h4>

                        <div className="space-y-1">
                          <label className="text-xs text-gray-400 flex justify-between">
                            <span>Top: {values.top}%</span>
                            <input
                              type="range"
                              min="0"
                              max="100"
                              value={values.top}
                              onChange={(e) => updateDebugValue(key, "top", Number(e.target.value))}
                              className="w-48"
                            />
                          </label>

                          {"left" in values && (
                            <label className="text-xs text-gray-400 flex justify-between">
                              <span>Left: {values.left}%</span>
                              <input
                                type="range"
                                min="0"
                                max="100"
                                value={values.left}
                                onChange={(e) => updateDebugValue(key, "left", Number(e.target.value))}
                                className="w-48"
                              />
                            </label>
                          )}

                          {"right" in values && (
                            <label className="text-xs text-gray-400 flex justify-between">
                              <span>Right: {values.right}%</span>
                              <input
                                type="range"
                                min="0"
                                max="100"
                                value={values.right}
                                onChange={(e) => updateDebugValue(key, "right", Number(e.target.value))}
                                className="w-48"
                              />
                            </label>
                          )}

                          <label className="text-xs text-gray-400 flex justify-between">
                            <span>Width: {values.width}%</span>
                            <input
                              type="range"
                              min="1"
                              max="50"
                              value={values.width}
                              onChange={(e) => updateDebugValue(key, "width", Number(e.target.value))}
                              className="w-48"
                            />
                          </label>

                          <label className="text-xs text-gray-400 flex justify-between">
                            <span>Height: {values.height}%</span>
                            <input
                              type="range"
                              min="1"
                              max="50"
                              value={values.height}
                              onChange={(e) => updateDebugValue(key, "height", Number(e.target.value))}
                              className="w-48"
                            />
                          </label>

                          <label className="text-xs text-gray-400 flex justify-between">
                            <span>Rotate: {values.rotate}°</span>
                            <input
                              type="range"
                              min="-90"
                              max="90"
                              value={values.rotate}
                              onChange={(e) => updateDebugValue(key, "rotate", Number(e.target.value))}
                              className="w-48"
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                </div>
              )}

              <div className={styles.bodyFocusOptions}>
                {["Peito", "Braços", "Barriga", "Pernas", "Tudo"].map((area) => (
                  <div
                    role="button" tabIndex={0} onKeyDown={activateOption} aria-pressed={quizData.problemAreas.includes(area)}
                    key={area}
                    className={`${styles.option} rounded-lg p-6 cursor-pointer transition-all border-2 ${quizData.problemAreas.includes(area)
                      ? "border-lime-500 bg-lime-500/10 text-white"
                      : "bg-white/5 backdrop-blur-sm border-white/10 hover:border-lime-500"
                      }`}
                    onClick={() => {
                      if (area === "Tudo") {
                        updateQuizData("problemAreas", quizData.problemAreas.includes("Tudo") ? [] : ["Tudo"])
                      } else {
                        updateQuizData("problemAreas", quizData.problemAreas.includes(area)
                          ? quizData.problemAreas.filter((item) => item !== area)
                          : [...quizData.problemAreas.filter((item) => item !== "Tudo"), area])
                      }
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-bold">{area}</h3>
                      <div
                        className={`w-6 h-6 rounded border-2 flex items-center justify-center ${quizData.problemAreas.includes(area) ? "bg-white border-white" : "border-white/30"
                          }`}
                      >
                        {quizData.problemAreas.includes(area) && <CheckCircle className="h-4 w-4 text-lime-500" />}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className={styles.actionRow}>
              <button
                onClick={nextStep}
                disabled={!canProceed()}
                className={styles.primary}
              >
                Continuar <ArrowRight size={18} aria-hidden="true"/>
              </button>
            </div>
          </div>
        )

      case 7: // Updated from 5
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">Você segue alguma dessas dietas?</h2>
            </div>
            <div className={styles.options}>
              {[
                { value: "vegetariano", label: "Vegetariano", desc: "Exclui carne", icon: "🌱" },
                { value: "vegano", label: "Vegano", desc: "Exclui todos os produtos de origem animal", icon: "🌿" },
                { value: "keto", label: "Keto", desc: "Baixo teor de carboidratos e alto teor de gordura", icon: "🥑" },
                {
                  value: "mediterraneo",
                  label: "Mediterrâneo",
                  desc: "Rico em alimentos à base de plantas",
                  icon: "🫒",
                },
              ].map((diet) => (
                <div
                  role="button" tabIndex={0} onKeyDown={activateOption} aria-pressed={quizData.diet === diet.value}
                  key={diet.value}
                  className={`${styles.option} backdrop-blur-sm rounded-lg p-3 sm:p-4 md:p-6 cursor-pointer transition-all flex items-center space-x-3 sm:space-x-4 border ${quizData.diet === diet.value
                    ? "border-2 border-lime-500 bg-lime-500/10"
                    : "border border-white/10 bg-white/5"
                    }`}
                  onClick={() => {
                    updateQuizData("diet", diet.value)
                    nextStep()
                  }}
                >
                  <span className="text-xl sm:text-2xl">{diet.icon}</span>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-white">{diet.label}</h3>
                    <p className="text-gray-400 text-sm sm:text-sm">{diet.desc}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-gray-700 pt-3 sm:pt-4">
              <div
                role="button" tabIndex={0} onKeyDown={activateOption} aria-pressed={quizData.diet === "nao-sigo"}
                className={`${styles.option} backdrop-blur-sm rounded-lg p-3 sm:p-4 md:p-6 cursor-pointer transition-all flex items-center space-x-3 sm:space-x-4 border ${quizData.diet === "nao-sigo"
                  ? "border-2 border-red-500 bg-red-500/20"
                  : "border border-white/10 bg-white/5"
                  }`}
                onClick={() => {
                  updateQuizData("diet", "nao-sigo")
                  nextStep()
                }}
              >
                <X className="h-5 w-5 sm:h-6 sm:w-6 text-red-500" />

                <h3 className="text-base sm:text-lg font-bold text-white">Não, não sigo dieta</h3>
              </div>
            </div>
          </div>
        )

      case 8: // Updated from 7
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">Com que frequência você consome doces?</h2>
              <p className="text-gray-300">Selecione uma opção</p>
            </div>
            <div className="space-y-4">
              {[
                { value: "esporadicamente", label: "Às vezes", icon: "🍬" },
                { value: "com-frequencia", label: "Com frequência", icon: "🍭" },
                { value: "todos-dias", label: "Todos os dias", icon: "🍫" },
                { value: "nao-consumo", label: "Não consumo", icon: "🚫" },
              ].map((freq) => (
                <div
                  role="button" tabIndex={0} onKeyDown={activateOption} aria-pressed={quizData.sugarFrequency.includes(freq.value)}
                  key={freq.value}
                  className={`${styles.option} backdrop-blur-sm rounded-lg p-6 cursor-pointer transition-all border ${quizData.sugarFrequency.includes(freq.value)
                    ? "border-2 border-lime-500 bg-lime-500/10"
                    : "border border-white/10 bg-white/5"
                    }`}
                  onClick={() => {
                    updateQuizData("sugarFrequency", [freq.value])
                    nextStep()
                  }}
                >
                  <div className="flex items-center space-x-4">
                    <span className="text-3xl">{freq.icon}</span>
                    <h3 className="text-lg font-bold text-white">{freq.label}</h3>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )

      case 9: // Updated from 8
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">Com que frequência você consome álcool?</h2>
              <p className="text-gray-300">Selecione uma opção</p>
            </div>
            <div className="space-y-4">
              {[
                { value: "esporadicamente", label: "Às vezes", icon: "🍻" },
                { value: "com-frequencia", label: "Com frequência", icon: "🥂" },
                { value: "todos-dias", label: "Todos os dias", icon: "🍷" },
                { value: "nao-consumo", label: "Não consumo", icon: "🚫" },
              ].map((freq) => (
                <div
                  role="button" tabIndex={0} onKeyDown={activateOption} aria-pressed={quizData.alcoholFrequency === freq.value}
                  key={freq.value}
                  className={`${styles.option} backdrop-blur-sm rounded-lg p-6 cursor-pointer transition-all border ${quizData.alcoholFrequency === freq.value
                    ? "border-2 border-lime-500 bg-lime-500/10"
                    : "border border-white/10 bg-white/5"
                    }`}
                  onClick={() => {
                    updateQuizData("alcoholFrequency", freq.value)
                    nextStep()
                  }}
                >
                  <div className="flex items-center space-x-4">
                    <span className="text-3xl">{freq.icon}</span>
                    <h3 className="text-lg font-bold text-white">{freq.label}</h3>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )

      case 10: // Updated from 9
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">Quanta água você bebe por dia?</h2>
            </div>
            <div className="space-y-4">
              {[
                { value: "menos-2", label: "Menos de 2 copos", desc: "até 0,5 l", icon: Droplets },
                { value: "2-6", label: "2-6 copos", desc: "0,5-1,5 l", icon: Droplets },
                { value: "6-10", label: "7-10 copos", desc: "1,5-2,5 l", icon: Droplets },
                { value: "mais-10", label: "Mais de 10 copos", desc: "mais de 2,5 l", icon: Droplets },
              ].map((water) => {
                const Icon = water.icon
                return (
                  <div
                    role="button" tabIndex={0} onKeyDown={activateOption} aria-pressed={quizData.waterIntake === water.value}
                    key={water.value}
                    className={`${styles.option} backdrop-blur-sm rounded-lg p-6 cursor-pointer transition-all border ${quizData.waterIntake === water.value
                      ? "border-2 border-lime-500 bg-lime-500/10"
                      : "border border-white/10 bg-white/5"
                      }`}
                    onClick={() => {
                      updateQuizData("waterIntake", water.value)
                      nextStep()
                    }}
                  >
                    <div className="flex items-center gap-4">
                      <Icon className="w-8 h-8 text-blue-400 flex-shrink-0" />
                      <div>
                        <h3 className="text-lg font-bold text-white mb-1">{water.label}</h3>
                        <p className="text-sm text-gray-400">{water.desc}</p>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )

      case 11:
        return (
          <form className={styles.form} onSubmit={(event) => {
            event.preventDefault()
            if (!canProceed()) return
            const calculatedTime = calculateTimeToGoal()
            updateQuizData("height", normalizeHeight(quizData.height))
            updateQuizData("timeToGoal", calculatedTime)
            nextStep()
          }}>
            <div className="text-center space-y-4">
              <h2>Conte mais sobre você</h2>
              <p>Usamos suas medidas para personalizar o plano.</p>
            </div>
            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span>Idade <small>anos</small></span>
                <Input type="number" inputMode="numeric" min="16" max="80" placeholder="Ex.: 26"
                  value={quizData.age || ""} onChange={(e) => updateQuizData("age", Number.parseInt(e.target.value, 10) || 0)} required/>
              </label>
              <label className={styles.field}>
                <span>Altura <small>cm ou m</small></span>
                <Input type="text" inputMode="decimal" placeholder="Ex.: 178 ou 1,78"
                  value={quizData.height}
                  onChange={(e) => setQuizData((prev) => ({ ...prev, height: e.target.value.replace(/[^\d.,]/g, "") }))}
                  onBlur={(e) => updateQuizData("height", normalizeHeight(e.target.value))} required/>
              </label>
              <label className={styles.field}>
                <span>Peso atual <small>kg</small></span>
                <Input type="number" inputMode="decimal" min="1" max="500" step="0.1" placeholder="Ex.: 75"
                  value={quizData.weight} onChange={(e) => updateQuizData("weight", e.target.value)} required/>
              </label>
              <label className={styles.field}>
                <span>Peso desejado <small>kg</small></span>
                <Input type="number" inputMode="decimal" min="1" max="500" step="0.1" placeholder="Ex.: 80"
                  value={quizData.targetWeight} onChange={(e) => updateQuizData("targetWeight", e.target.value)} required/>
              </label>
            </div>
            <aside className={styles.info}><Target aria-hidden="true" size={20}/><p>Sua meta é um ponto de partida. O progresso não precisa se resumir ao peso na balança.</p></aside>
            <button type="submit" disabled={!canProceed()} className={styles.primary}>Continuar <ArrowRight size={18}/></button>
          </form>
        )

      case 15: // Updated from 14
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">Qual seu nível de experiência com treinos?</h2>
            </div>

            <div className={styles.options}>
              {[
                {
                  value: "beginner",
                  label: "Iniciante",
                  desc: "Menos de 6 meses de treino",
                  icon: <Dumbbell className="w-6 h-6 text-lime-500" />,
                },
                {
                  value: "intermediate",
                  label: "Intermediário",
                  desc: "6 meses a 2 anos de treino",
                  icon: <Dumbbell className="w-6 h-6 text-lime-500" />,
                },
                {
                  value: "advanced",
                  label: "Avançado",
                  desc: "Mais de 2 anos de treino",
                  icon: <Dumbbell className="w-6 h-6 text-lime-500" />,
                },
              ].map((option) => (
                <button
                  type="button" aria-pressed={quizData.strengthTraining === option.value}
                  key={option.value}
                  onClick={() => {
                    updateQuizData("strengthTraining", option.value)
                    nextStep()
                  }}
                  className={`${styles.option} p-4 rounded-lg border-2 transition-all ${quizData.strengthTraining === option.value
                    ? "border-lime-500 bg-lime-500/10"
                    : "border-white/10 bg-white/5 hover:border-lime-500/50"
                    }`}
                >
                  <div className="flex items-center space-x-3 sm:space-x-4">
                    <div className="flex-shrink-0">{option.icon}</div>
                    <div className="text-left flex-1">
                      <h3 className="text-white font-medium">{option.label}</h3>
                      <p className="text-white/50 text-sm mt-1">{option.desc}</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )

      case 16: {
        const movementGroups = [
          { field: "cardioFeeling", nested: "cardio", label: "Cardio", illustration: "cardio", negative: "avoid" },
          { field: "strengthFeeling", nested: "pullups", label: "Flexões", illustration: "pullups", negative: "modify" },
          { field: "stretchingFeeling", nested: "yoga", label: "Alongamentos", illustration: "yoga", negative: "skip" },
        ] as const
        return (
          <div className={styles.form}>
            <div className="text-center space-y-4">
              <h2>Quais movimentos você prefere?</h2>
              <p>Suas preferências ajudam a adaptar a experiência de treino e os ajustes futuros.</p>
            </div>
            {movementGroups.map(({ field, nested, label, illustration, negative }) => (
              <fieldset key={field} className={styles.movementGroup}>
                <legend>{label}</legend>
                <div className={styles.movementContent}>
                  <ExerciseIllustration type={illustration} className={styles.movementImage}/>
                  <div className={styles.movementChoices}>
                    {[{ value: "love", label: "Gosto" }, { value: "neutral", label: "Neutro" }, { value: negative, label: "Não gosto" }].map((option) => (
                      <button type="button" key={option.value}
                        aria-pressed={quizData[field] === option.value}
                        className={styles.option}
                        onClick={() => {
                          updateQuizData(field, option.value)
                          updateExercisePreference(nested, option.value)
                        }}>
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              </fieldset>
            ))}
            <button type="button" onClick={nextStep} disabled={!canProceed()} className={styles.primary}>Continuar <ArrowRight size={18}/></button>
          </div>
        )
      }

      case 19: // Updated from 18
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">
                O que já dificultou a sua rotina de treino?
              </h2>
              <p className="text-gray-300">Selecione todos que se aplicam</p>
            </div>
            <div className="space-y-4">
              {[
                { value: "no-motivation", label: "Falta de motivação", icon: "�����" },
                { value: "no-plan", label: "Não tinha um plano claro", icon: "📅" },
                { value: "too-hard", label: "Meus treinos eram muito difíceis", icon: "🏋️" },
                { value: "bad-training", label: "Treinamento ruim", icon: "👤" },
              ].map((option) => (
                <button
                  type="button" aria-pressed={quizData.previousProblems.includes(option.value)}
                  key={option.value}
                  onClick={() =>
                    updateQuizData(
                      "previousProblems",
                      quizData.previousProblems.includes(option.value)
                        ? quizData.previousProblems.filter((p) => p !== option.value)
                        : [...quizData.previousProblems.filter((p) => p !== "no-problems"), option.value],
                    )
                  }
                  className={`${styles.option} w-full p-4 rounded-lg border-2 transition-all ${quizData.previousProblems.includes(option.value)
                    ? "border-lime-500 bg-lime-500/10"
                    : "border-white/10 bg-white/5 hover:border-lime-500/50"
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-white text-left">{option.label}</span>
                    <div
                      className={`w-6 h-6 rounded border-2 flex items-center justify-center ${quizData.previousProblems.includes(option.value) ? "bg-white border-white" : "border-white/30"
                        }`}
                    >
                      {quizData.previousProblems.includes(option.value) && (
                        <CheckCircle className="h-4 w-4 text-emerald-500" />
                      )}
                    </div>
                  </div>
                </button>
              ))}
              <button
                type="button" aria-pressed={quizData.previousProblems.includes("no-problems")}
                onClick={() => {
                  updateQuizData("previousProblems", ["no-problems"])
                  nextStep()
                }}
                className={`${styles.option} w-full p-4 rounded-lg border-2 transition-all ${quizData.previousProblems.includes("no-problems")
                  ? "border-red-500 bg-red-500/10"
                  : "border-white/10 bg-white/5 hover:border-red-500/50"
                  }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-white text-left">Não, eu não tenho</span>
                  <div
                    className={`w-6 h-6 rounded border-2 flex items-center justify-center ${quizData.previousProblems.includes("no-problems")
                      ? "bg-red-500 border-red-500"
                      : "border-white/30"
                      }`}
                  >
                    {quizData.previousProblems.includes("no-problems") && <X className="h-4 w-4 text-white" />}
                  </div>
                </div>
              </button>
            </div>
            <div className={styles.actionRow}>
              <button
                onClick={nextStep}
                disabled={!canProceed()}
                className={styles.primary}
              >
                Continuar <ArrowRight size={18} aria-hidden="true"/>
              </button>
            </div>
          </div>
        )

      case 20: // Updated from 19
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">O que mais você gostaria de melhorar?</h2>
              <p className="text-gray-400 text-sm">
                Selecione os objetivos extras que fazem sentido para você.
              </p>
            </div>
            <div className="space-y-4">
              {[
                { value: "better-sleep", label: "Melhorar o sono", icon: "😴" },
                { value: "feel-healthier", label: "Ter mais saúde", icon: "➕" },
                { value: "reduce-stress", label: "Reduzir o estresse", icon: "🧘" },
                { value: "increase-energy", label: "Ter mais energia", icon: "⚡" },
              ].map((option) => (
                <button
                  type="button" aria-pressed={quizData.additionalGoals.includes(option.value)}
                  key={option.value}
                  onClick={() =>
                    updateQuizData(
                      "additionalGoals",
                      quizData.additionalGoals.includes(option.value)
                        ? quizData.additionalGoals.filter((g) => g !== option.value)
                        : [...quizData.additionalGoals.filter((g) => g !== "none"), option.value],
                    )
                  }
                  className={`${styles.option} w-full p-4 rounded-lg border-2 transition-all ${quizData.additionalGoals.includes(option.value)
                    ? "border-lime-500 bg-lime-500/10"
                    : "border-white/10 bg-white/5 hover:border-lime-500/50"
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-white text-left">{option.label}</span>
                    <div
                      className={`w-6 h-6 rounded border-2 flex items-center justify-center ${quizData.additionalGoals.includes(option.value) ? "bg-white border-white" : "border-white/30"
                        }`}
                    >
                      {quizData.additionalGoals.includes(option.value) && (
                        <CheckCircle className="h-4 w-4 text-emerald-500" />
                      )}
                    </div>
                  </div>
                </button>
              ))}
              <button
                type="button" aria-pressed={quizData.additionalGoals.includes("none")}
                onClick={() => {
                  updateQuizData("additionalGoals", ["none"])
                  nextStep()
                }}
                className={`${styles.option} w-full p-4 rounded-lg border-2 transition-all ${quizData.additionalGoals.includes("none")
                  ? "border-red-500 bg-red-500/10"
                  : "border-white/10 bg-white/5 hover:border-red-500/50"
                  }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-white text-left">Nenhuma das acima</span>
                  <div
                    className={`w-6 h-6 rounded border-2 flex items-center justify-center ${quizData.additionalGoals.includes("none") ? "bg-red-500 border-red-500" : "border-white/30"
                      }`}
                  >
                    {quizData.additionalGoals.includes("none") && <X className="h-4 w-4 text-white" />}
                  </div>
                </div>
              </button>
            </div>
            <div className={styles.actionRow}>
              <button
                onClick={nextStep}
                disabled={!canProceed()}
                className={styles.primary}
              >
                Continuar <ArrowRight size={18} aria-hidden="true"/>
              </button>
            </div>
          </div>
        )

      case 21: // Updated from 20
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">Que equipamentos você tem acesso?</h2>
              <p className="text-gray-300">Selecione todos que se aplicam</p>
            </div>
            <div className="space-y-4">
              {[
                { value: "gym", label: "Academia completa" },
                { value: "dumbbells", label: "Halteres" },
                { value: "bodyweight", label: "Apenas peso corporal" },
              ].map((option) => (
                <button
                  type="button" aria-pressed={quizData.equipment.includes(option.value)}
                  key={option.value}
                  onClick={() =>
                    updateQuizData(
                      "equipment",
                      quizData.equipment.includes(option.value)
                        ? quizData.equipment.filter((e) => e !== option.value)
                        : [...quizData.equipment, option.value],
                    )
                  }
                  className={`${styles.option} w-full p-4 rounded-lg border-2 transition-all ${quizData.equipment.includes(option.value)
                    ? "border-lime-500 bg-lime-500/10"
                    : "border-white/10 bg-white/5 hover:border-lime-500/50"
                    }`}
                >
                  <span className="text-white">{option.label}</span>
                </button>
              ))}
            </div>
            <div className={styles.actionRow}>
              <button
                onClick={nextStep}
                disabled={!canProceed()}
                className={styles.primary}
              >
                Continuar <ArrowRight size={18} aria-hidden="true"/>
              </button>
            </div>
          </div>
        )

      case 22: // Updated from 21
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl md:text-3xl font-bold text-white">Qual é o seu tempo disponível para treino?</h2>
              <p className="text-gray-300">Quanto tempo você pode dedicar por sessão?</p>
            </div>

            <div className={styles.options}>
              {[
                {
                  value: "15-30",
                  label: "15-30 minutos",
                  desc: "Treinos rápidos e eficientes",
                  icon: <Clock className="w-6 h-6 text-lime-500" />,
                },
                {
                  value: "30-45",
                  label: "30-45 minutos",
                  desc: "Tempo ideal para maioria dos treinos",
                  icon: <Clock className="w-6 h-6 text-lime-500" />,
                },
                {
                  value: "45-60",
                  label: "45-60 minutos",
                  desc: "Treinos completos e detalhados",
                  icon: <Clock className="w-6 h-6 text-lime-500" />,
                },
                {
                  value: "60+",
                  label: "Mais de 60 minutos",
                  desc: "Treinos extensos e avançados",
                  icon: <Clock className="w-6 h-6 text-lime-500" />,
                },
              ].map((option) => (
                <button
                  type="button" aria-pressed={quizData.workoutTime === option.value}
                  key={option.value}
                  onClick={() => {
                    updateQuizData("workoutTime", option.value)
                    nextStep()
                  }}
                  className={`${styles.option} p-4 rounded-lg border-2 transition-all ${quizData.workoutTime === option.value
                    ? "border-lime-500 bg-lime-500/10"
                    : "border-white/10 bg-white/5 hover:border-lime-500/50 backdrop-blur-sm"
                    }`}
                >
                  <div className="flex items-center space-x-3 sm:space-x-4">
                    <div className="flex-shrink-0">{option.icon}</div>
                    <div className="text-left flex-1">
                      <h3 className="text-white font-medium">{option.label}</h3>
                      <p className="text-white/50 text-sm mt-1">{option.desc}</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )

      case 23:
        return (
          <div className={styles.form}>
            <div className="text-center space-y-4">
              <h2>Quantos dias por semana você pode treinar?</h2>
              <p>Escolha uma frequência que faça sentido na sua rotina.</p>
            </div>
            <div className={styles.daySelector} role="group" aria-label="Dias de treino por semana">
              {[1,2,3,4,5,6,7].map((day) => (
                <button key={day} type="button" className={styles.day} aria-pressed={Number(quizData.trainingDays) === day}
                  onClick={() => updateQuizData("trainingDays", String(day))}>
                  {day}<small>{day === 1 ? "dia" : "dias"}</small>
                </button>
              ))}
            </div>
            <button type="button" onClick={nextStep} disabled={!canProceed()} className={styles.primary}>Continuar <ArrowRight size={18}/></button>
          </div>
        )

      case 24: // Updated from 22
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">Quais alimentos você gosta de comer?</h2>
              <p className="text-gray-300 text-sm">
                Vamos criar um plano alimentar com base nas suas preferências. Você sempre poderá ajustá-lo
                posteriormente.
              </p>
            </div>

            {/* Toggle switch */}
            <div className="flex items-center justify-between bg-white/5 backdrop-blur-sm rounded-lg p-4 border border-white/10">
              <span className="text-white font-medium">Deixar o FitGoal escolher</span>
              <button
                type="button"
                role="switch"
                aria-label="Deixar o FitGoal escolher os alimentos"
                aria-checked={Boolean(quizData.letMadMusclesChoose)}
                onClick={() => updateQuizData("letMadMusclesChoose", !quizData.letMadMusclesChoose)}
                className={`relative inline-flex h-8 w-14 items-center rounded-full transition-colors ${quizData.letMadMusclesChoose ? "bg-lime-500" : "bg-gray-600"
                  }`}
              >
                <span
                  className={`inline-block h-6 w-6 transform rounded-full bg-white transition-transform ${quizData.letMadMusclesChoose ? "translate-x-7" : "translate-x-1"
                    }`}
                />
              </button>
            </div>

            {/* Food categories */}
            <div className={styles.foodCategories}>
              {/* Vegetables */}
              <div>
                <h3 className="text-white font-bold mb-3">Vegetais</h3>
                <div className="flex flex-wrap gap-2">
                  {["Brócolis", "Alface", "Cebola", "Pimentão", "Repolho", "Cenoura", "Tomate"].map((item) => (
                    <button
                      type="button" aria-pressed={quizData.foodPreferences.vegetables.includes(item)}
                      key={item}
                      onClick={() => {
                        const current = quizData.foodPreferences.vegetables
                        const updated = current.includes(item) ? current.filter((i) => i !== item) : [...current, item]
                        updateQuizData("foodPreferences", { ...quizData.foodPreferences, vegetables: updated })
                      }}
                      className={`${styles.chip} px-4 py-2 rounded-full border-2 transition-all ${quizData.foodPreferences.vegetables.includes(item)
                        ? "border-lime-500 bg-lime-500/10 text-white"
                        : "border-gray-300 bg-transparent text-white hover:bg-gray-300/10"
                        }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              {/* Grains */}
              <div>
                <h3 className="text-white font-bold mb-3">Grãos e cereais</h3>
                <div className="flex flex-wrap gap-2">
                  {["Arroz", "Quinoa", "Cuscuz", "Fubá", "Farinha"].map((item) => (
                    <button
                      type="button" aria-pressed={quizData.foodPreferences.grains.includes(item)}
                      key={item}
                      onClick={() => {
                        const current = quizData.foodPreferences.grains
                        const updated = current.includes(item) ? current.filter((i) => i !== item) : [...current, item]
                        updateQuizData("foodPreferences", { ...quizData.foodPreferences, grains: updated })
                      }}
                      className={`${styles.chip} px-4 py-2 rounded-full border-2 transition-all ${quizData.foodPreferences.grains.includes(item)
                        ? "border-lime-500 bg-lime-500/10 text-white"
                        : "border-gray-300 bg-transparent text-white hover:bg-gray-300/10"
                        }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              {/* Ingredients */}
              <div>
                <h3 className="text-white font-bold mb-3">Ingredientes</h3>
                <div className="flex flex-wrap gap-2">
                  {["Abacate", "Feijões", "Ovos", "Aveia", "Granola", "Queijo", "Leite", "Leite vegetal"].map(
                    (item) => (
                      <button
                        type="button" aria-pressed={quizData.foodPreferences.ingredients.includes(item)}
                        key={item}
                        onClick={() => {
                          const current = quizData.foodPreferences.ingredients
                          const updated = current.includes(item)
                            ? current.filter((i) => i !== item)
                            : [...current, item]
                          updateQuizData("foodPreferences", { ...quizData.foodPreferences, ingredients: updated })
                        }}
                        className={`${styles.chip} px-4 py-2 rounded-full border-2 transition-all ${quizData.foodPreferences.ingredients.includes(item)
                          ? "border-lime-500 bg-lime-500/10 text-white"
                          : "border-gray-300 bg-transparent text-white hover:bg-gray-300/10"
                          }`}
                      >
                        {item}
                      </button>
                    ),
                  )}
                  {/* </CHANGE> */}
                </div>
              </div>

              {/* Meats and Fish - Optional */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-white font-bold">Carnes e peixes</h3>
                  <span className="text-gray-400 text-sm">Opcional</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {["Carne moida", "Carne bovina", "Frango", "Carne de porco", "Peixe"].map((item) => (
                    <button
                      type="button" aria-pressed={quizData.foodPreferences.meats.includes(item)}
                      key={item}
                      onClick={() => {
                        const current = quizData.foodPreferences.meats
                        const updated = current.includes(item) ? current.filter((i) => i !== item) : [...current, item]
                        updateQuizData("foodPreferences", { ...quizData.foodPreferences, meats: updated })
                      }}
                      className={`${styles.chip} px-4 py-2 rounded-full border-2 transition-all ${quizData.foodPreferences.meats.includes(item)
                        ? "border-lime-500 bg-lime-500/10 text-white"
                        : "border-gray-300 bg-transparent text-white hover:bg-gray-300/10"
                        }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              {/* Fruits and Berries - Optional */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-white font-bold">Frutas</h3>
                  <span className="text-gray-400 text-sm">Opcional</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    "Maçã",
                    "Pera",
                    "Kiwi",
                    "Bananas",
                    "Caqui",
                    "Pêssego",
                    "Frutas vermelhas",
                    "Uva",
                    "Romã",
                    "Frutas tropicais (abacaxi, mamão, pitaya)",
                  ].map((item) => (
                    <button
                      type="button" aria-pressed={quizData.foodPreferences.fruits.includes(item)}
                      key={item}
                      onClick={() => {
                        const current = quizData.foodPreferences.fruits
                        const updated = current.includes(item) ? current.filter((i) => i !== item) : [...current, item]
                        updateQuizData("foodPreferences", { ...quizData.foodPreferences, fruits: updated })
                      }}
                      className={`${styles.chip} px-4 py-2 rounded-full border-2 transition-all ${quizData.foodPreferences.fruits.includes(item)
                        ? "border-lime-500 bg-lime-500/10 text-white"
                        : "border-gray-300 bg-transparent text-white hover:bg-gray-300/10"
                        }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Continue button */}
            <div className={styles.foodActions}>
              <button
                onClick={nextStep}
                disabled={!canProceed()}
                className={styles.primary}
              >
                Continuar <ArrowRight size={18} aria-hidden="true"/>
              </button>
            </div>
          </div>
        )

      case 25: // Updated from 23
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">Você possui alergias ou restrições alimentares?</h2>
            </div>
            <div className="space-y-4">
              <div
                role="button" tabIndex={0} onKeyDown={activateOption} aria-pressed={quizData.allergies === "sim"}
                className={`${styles.option} backdrop-blur-sm rounded-lg p-6 cursor-pointer transition-all flex items-center space-x-3 sm:space-x-4 border-2 hover:border-lime-400 ${quizData.allergies === "sim" ? "border-lime-500 bg-lime-500/10" : "border-white/10 bg-white/5"
                  }`}
                onClick={() => {
                  updateQuizData("allergies", "sim")
                  markInteraction()
                  setCurrentStep(26)
                }}
              >
                <CheckCircle
                  className={`h-6 w-6 flex-shrink-0 ${quizData.allergies === "sim" ? "text-lime-500" : "text-gray-500"}`}
                />
                <h3 className="text-lg font-bold text-white">Sim, possuo alergias ou restrições</h3>
              </div>
              <div
                role="button" tabIndex={0} onKeyDown={activateOption} aria-pressed={quizData.allergies === "nao"}
                className={`${styles.option} backdrop-blur-sm rounded-lg p-6 cursor-pointer transition-all flex items-center space-x-3 sm:space-x-4 border-2 hover:border-red-400 ${quizData.allergies === "nao" ? "border-red-500 bg-red-500/20" : "border-white/10 bg-white/5"
                  }`}
                onClick={() => {
                  updateQuizData("allergies", "nao")
                  updateQuizData("allergyDetails", "")
                  markInteraction()
                  setCurrentStep(27)
                }}
              >
                <X
                  className={`h-6 w-6 flex-shrink-0 ${quizData.allergies === "nao" ? "text-red-500" : "text-gray-500"}`}
                />
                <h3 className="text-lg font-bold text-white">Não possuo alergias ou restrições</h3>
              </div>
            </div>
          </div>
        )

      case 26: // Updated from 24
        if (quizData.allergies !== "sim") {
          return null
        }
        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl font-bold text-white">Quais são suas alergias ou restrições alimentares?</h2>
              <p className="text-gray-300">Descreva suas alergias, intolerâncias ou restrições alimentares</p>
            </div>
            <div className="space-y-6">
              <Textarea
                aria-label="Detalhes de alergias ou restrições alimentares"
                placeholder="Ex.: Alergia a amendoim, intolerância à lactose…"
                value={quizData.allergyDetails}
                onChange={(e) => updateQuizData("allergyDetails", e.target.value)}
                className="
                w-full p-3 sm:p-4 text-lg sm:text-xl text-center bg-white/5 backdrop-blur-sm border border-white/10 rounded-lg text-white font-bold focus:border-lime-500 focus:outline-none placeholder:text-gray-500
                
                [--muted-foreground:theme(colors.gray.500)]
                "
              />
            </div>
            <div className={styles.actionRow}>
              <button
                onClick={nextStep}
                disabled={!canProceed()}
                className={styles.primary}
              >
                Continuar <ArrowRight size={18} aria-hidden="true"/>
              </button>
            </div>
          </div>
        )

      case 27: // Updated from 25. Now Supplement Interest
        const shouldRecommendHipercalorico = () => {
          // Factor 1: Low IMC (underweight)
          if (quizData.imc && quizData.imc < 18.5) {
            return true
          }

          // Factor 2: Body type is ectomorph or "magro" (thin)
          if (quizData.bodyType === "ectomorfo" || quizData.bodyType === "magro") {
            return true
          }

          // Factor 3: Goal is to gain weight/muscle mass
          const hasGainGoal = quizData.goal?.some(
            (g) =>
              g.toLowerCase().includes("ganhar") ||
              g.toLowerCase().includes("massa") ||
              g.toLowerCase().includes("muscular"),
          )

          // Factor 4: Current weight is significantly lower than target weight
          const currentWeight = Number.parseFloat(quizData.currentWeight)
          const targetWeight = Number.parseFloat(quizData.targetWeight)

          if (currentWeight && targetWeight && hasGainGoal) {
            const weightDifference = targetWeight - currentWeight
            // If needs to gain more than 3kg, recommend hypercaloric
            if (weightDifference > 3) {
              return true
            }
          }

          // Factor 5: Difficulty gaining weight (weightChange)
          if (quizData.weightChangeType === "struggle-gain") {
            return true
          }

          return false
        }

        const supplementRecommendation = shouldRecommendHipercalorico()
          ? {
            name: "Hipercalórico Growth",
            description: "Ideal para ganho de massa muscular e atingir suas calorias diárias",
          }
          : {
            name: "Whey Protein",
            description: "Ideal para ganho de massa muscular e recuperação pós-treino",
          }

        const supplementType = shouldRecommendHipercalorico() ? "hipercalorico" : "whey-protein"

        return (
          <div className={styles.screen}>
            <div className="text-center space-y-4">
              <h2 className="text-2xl sm:text-3xl font-bold text-white">
                Podemos adicionar algum suplemento à sua dieta?
              </h2>
              <p className="text-gray-400">Por exemplo: Hipercalórico, Whey Protein...</p>
            </div>

            <div className="max-w-2xl mx-auto space-y-4">
              {/* Yes option with recommendation */}
              <button
                type="button" aria-pressed={quizData.wantsSupplement === "sim"}
                onClick={() => {
                  updateQuizData("wantsSupplement", "sim")
                  updateQuizData("recommendedSupplement", supplementRecommendation.name)
                  updateQuizData("supplementType", supplementType)
                  nextStep()
                }}
                className={`${styles.option} w-full p-6 rounded-xl border-2 transition-all duration-300 text-left ${quizData.wantsSupplement === "sim"
                  ? "border-lime-500 bg-lime-500/10"
                  : "border-white/20 bg-white/5 hover:border-lime-500/50"
                  }`}
              >
                <div className="flex items-center gap-4">
                  <div
                    className={`w-8 h-8 rounded-full border-2 flex items-center justify-center ${quizData.wantsSupplement === "sim" ? "border-lime-500 bg-lime-500" : "border-white/30"
                      }`}
                  >
                    {quizData.wantsSupplement === "sim" && (
                      <svg className="w-5 h-5 text-black" fill="currentColor" viewBox="0 0 20 20">
                        <path
                          fillRule="evenodd"
                          d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                          clipRule="evenodd"
                        />
                      </svg>
                    )}
                  </div>
                  <span className="text-white font-bold text-lg">Sim, pode adicionar</span>
                </div>
              </button>

              {/* No option */}
              <button
                type="button" aria-pressed={quizData.wantsSupplement === "nao"}
                onClick={() => {
                  updateQuizData("wantsSupplement", "nao")
                  updateQuizData("recommendedSupplement", "")
                  updateQuizData("supplementType", "")
                  nextStep()
                }}
                className={`${styles.option} w-full p-6 rounded-xl border-2 transition-all duration-300 text-left ${quizData.wantsSupplement === "nao"
                  ? "border-red-500 bg-red-500/10"
                  : "border-white/20 bg-white/5 hover:border-red-500/50"
                  }`}
              >
                <div className="flex items-center gap-4">
                  <div
                    className={`w-8 h-8 rounded-full border-2 flex items-center justify-center ${quizData.wantsSupplement === "nao" ? "border-red-500 bg-red-500/10" : "border-white/30"
                      }`}
                  >
                    {quizData.wantsSupplement === "nao" && (
                      <svg className="w-5 h-5 text-red-500" fill="currentColor" viewBox="0 0 20 20">
                        <path
                          fillRule="evenodd"
                          d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                          clipRule="evenodd"
                        />
                      </svg>
                    )}
                  </div>
                  <span className="text-white font-bold text-lg">Não, prefiro sem suplementos</span>
                </div>
              </button>

              <aside className={styles.info}>
                <Leaf aria-hidden="true" size={20}/>
                <p>Suplementos são opcionais. Seu plano alimentar também pode ser elaborado sem eles.</p>
              </aside>
            </div>
          </div>
        )

      case 28:
        return (
          <form className={styles.form} onSubmit={(event) => {
            event.preventDefault()
            if (!canProceed()) return
            updateQuizData("name", quizData.name.trim())
            updateQuizData("email", lockedAccountEmail || quizData.email.trim())
            nextStep()
          }}>
            <div className="text-center space-y-4">
              <h2>Como podemos te chamar?</h2>
              <p>Use seu e-mail para vincular as respostas e continuar seu cadastro.</p>
            </div>
            <aside className={styles.info}><CheckCircle aria-hidden="true" size={20}/><p>Preferências alimentares e sua escolha sobre suplementos registradas. Seu plano levará essas respostas em conta.</p></aside>
            <label className={styles.field}>
              <span>Seu nome</span>
              <Input name="name" autoComplete="name" placeholder="Seu nome" value={quizData.name}
                onChange={(e) => updateQuizData("name", e.target.value)} required/>
            </label>
            <label className={styles.field}>
              <span>E-mail</span>
              <Input name="email" type="email" autoComplete="email" placeholder="seu@email.com" value={lockedAccountEmail || quizData.email}
                readOnly={Boolean(lockedAccountEmail)}
                onChange={(e) => updateQuizData("email", e.target.value)} required/>
              {lockedAccountEmail && <small>Este é o e-mail verificado da sua conta.</small>}
            </label>
            <aside className={styles.info}><ShieldCheck aria-hidden="true" size={20}/><p>Seus dados serão vinculados ao seu perfil. Saiba mais na <a href="/politica-privacidade" target="_blank" rel="noopener noreferrer">Política de Privacidade</a>.</p></aside>
            <button type="submit" disabled={!canProceed()} className={styles.primary}>Revisar minhas respostas <ArrowRight size={18}/></button>
          </form>
        )

      case 30:
        return (
          <div className={styles.form} aria-busy={isSubmitting}>
            <FitGoalOrb compact/>
            <div className="text-center space-y-4">
              <h2>{isSubmitting ? "Vinculando seu perfil…" : "Seu perfil está completo"}</h2>
              <p>Confira os principais dados que vamos usar para elaborar sua estratégia personalizada.</p>
            </div>
            <dl className={styles.review}>
              <div><dt><Dumbbell size={18} aria-hidden="true"/> Rotina de treino</dt><dd>{quizData.trainingDays} dias/semana</dd></div>
              <div><dt><Clock size={18} aria-hidden="true"/> Tempo por treino</dt><dd>{quizData.workoutTime} min</dd></div>
              <div><dt><Target size={18} aria-hidden="true"/> Objetivo de peso</dt><dd>{quizData.targetWeight} kg</dd></div>
              <div><dt><Mail size={18} aria-hidden="true"/> Perfil vinculado</dt><dd>{lockedAccountEmail || quizData.email}</dd></div>
            </dl>
            {submitError && <p className={styles.error} role="alert">{submitError}</p>}
            <button type="button" onClick={handleSubmit} disabled={isSubmitting} className={styles.primary}>
              {isSubmitting ? <><Loader2 className={styles.spinner} size={20} aria-hidden="true"/> Salvando suas respostas…</> : <>Ver minha estratégia <ArrowRight size={18}/></>}
            </button>
            <p className={styles.finishNote} role="status" aria-live="polite">{isSubmitting ? "Aguarde enquanto vinculamos seu perfil." : "Você poderá conferir a proposta e escolher como acessar o FitGoal na próxima etapa."}</p>
          </div>
        )

      // </CHANGE>
      default:
        return true
    }
  }

  return (
    <div className={styles.shell}>
      <div className={styles.layout}>
        <header className={styles.header}>
          <div className={styles.topBar}>
            <button type="button" className={styles.back} onClick={prevStep} disabled={currentStep === 1 || isSubmitting} aria-label="Voltar à etapa anterior">
              <ArrowLeft size={19} aria-hidden="true"/>
              <span>Voltar</span>
            </button>
            <div className={styles.logo}><img src="/brand/fitgoal-dark.png" width="130" height="40" alt="FitGoal" /></div>
            <span className={styles.stepCount} aria-live="polite">Etapa {progressIndex}/{visibleSteps.length}</span>
          </div>
          <div className={styles.progressRow}>
            <div className={styles.progressTrack} role="progressbar" aria-label="Progresso do quiz" aria-valuemin={0} aria-valuemax={visibleSteps.length} aria-valuenow={progressIndex}>
              <div className={styles.progressFill} style={{ width: `${(progressIndex / visibleSteps.length) * 100}%` }}/>
            </div>
          </div>
        </header>
        <main ref={questionRef} tabIndex={-1} className={styles.question} aria-label={checkpoint !== null ? "Resumo das suas respostas" : `Etapa ${progressIndex}: ${getQuizPhase(currentStep)}`}>
          <div className={styles.chapter}>{checkpoint !== null ? "Seu resumo personalizado" : getQuizPhase(currentStep)}</div>
          {checkpoint === null ? renderStep() : (
            <div className={styles.screen}>
              {checkpoint === 11
                ? <ProfileCheckpoint goals={quizData.goal} current={quizData.weight} target={quizData.targetWeight} age={quizData.age} height={quizData.height} experience={quizData.strengthTraining || quizData.experience} weightUnit={quizData.weightUnit}/>
                : <RoutineCheckpoint trainingDays={quizData.trainingDays} workoutTime={quizData.workoutTime} equipment={quizData.equipment} previousProblems={quizData.previousProblems}/>}
              <button type="button" className={styles.primary} onClick={continueCheckpoint}>Continuar <ArrowRight size={18} aria-hidden="true"/></button>
            </div>
          )}
        </main>
        <footer className={styles.footer}><a href="/politica-privacidade" target="_blank" rel="noopener noreferrer"><ShieldCheck aria-hidden="true" size={15}/> Privacidade</a></footer>
      </div>
    </div>
  )
}
