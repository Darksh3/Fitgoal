"use client"

import HalLoader from "@/components/hal-loader"
import { useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { onAuthStateChanged, signOut } from "firebase/auth"
import { auth, db } from "@/lib/firebaseClient"
import { doc, getDoc, updateDoc, onSnapshot } from "firebase/firestore"
import { ThemeToggle } from "@/components/theme-toggle"
import { SUPPORT_CHAT } from "@/lib/fitgoal-contact"
import { pendingActivationDestination } from "@/lib/trial-journey"
import ProfilePhoto from "@/components/profile-photo"
import HalPortrait from "@/components/hal-portrait"
import { readProfilePhoto } from "@/lib/profile-photo"
import { nutritionNumber, planNutrition, mealNutrition, visibleMealFoods, readUserCache, writeUserCache, type ManualDietAdjustments } from "@/lib/client-plan-view"
import {
  User, TrendingUp, Database, Phone, CreditCard, LogOut, Utensils,
  Dumbbell, Menu, Lock, LockOpen, Gift, Lightbulb, Target, X, ArrowRight,
  ArrowUpRight, ChevronRight, CalendarDays, Clock3, Scale, LayoutDashboard, Camera, Download,
} from "lucide-react"
import styles from "./premium-dashboard.module.css"
import { WorkoutWeekPanel, useWorkoutWeek } from "@/components/fitgoal-weekly-workout"
import { useFitGoalInstall } from "@/components/fitgoal-install-provider"
import { MacroIndicator } from "@/components/fitgoal-nutrition-indicators"

const formatNumber = (value: number, decimals = 1) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: decimals }).format(value)
function readWeight(value: unknown): number | null {
  const parsed = nutritionNumber(typeof value === "string" ? value.replace(/\s*kg\s*$/i, "") : value)
  return parsed !== null && parsed > 0 ? parsed : null
}
function workoutTimeLabel(value: unknown): string {
  const key = typeof value === "string" ? value.trim().toLowerCase() : ""
  const labels: Record<string, string> = {
    "15-30": "15–30 min", "30-45": "30–45 min", "45-60": "45–60 min", "60+": "Mais de 60 min",
    "30min": "30 min", "45min": "45 min", "1h": "1 hora", "mais-1h": "Mais de 60 min",
  }
  return key ? labels[key] || String(value) : "Não informado"
}

interface QuizData {
  gender: string
  name: string // Ensure this is correctly typed
  bodyType: string
  goal: string[]
  currentWeight: string
  targetWeight: string
  timeToGoal: string
  workoutTime: string
  experience: string
  height: string
  age: string
  trainingDaysPerWeek: string
  calorieGoal?: number | string
  initialWeight?: string
}

interface DietPlan {
  calories?: string
  protein?: string
  carbs?: string
  fats?: string
  totalDailyCalories?: number | string
  totalProtein?: number | string
  totalCarbs?: number | string
  totalFats?: number | string
  meals?: any[]
  supplements?: any[]
}

interface Meal {
  name?: string
  time?: string
  calories?: string
  foods?: any[]
  macros?: {
    protein?: string
    carbs?: string
    fats?: string
  }
}

export default function DashboardPage() {
  const router = useRouter()
  const { installed: appInstalled } = useFitGoalInstall()
  const [user, setUser] = useState<any>(null)
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [quizData, setQuizData] = useState<QuizData | null>(null)
  const [preparationStatus, setPreparationStatus] = useState<string>("")
  const [dietPlan, setDietPlan] = useState<DietPlan | null>(null)
  const [scientificTarget, setScientificTarget] = useState<number | null>(null)
  const [macroTargets, setMacroTargets] = useState<{protein:number|null;carbs:number|null;fats:number|null}>({protein:null,carbs:null,fats:null})

  const [manualAdjustments, setManualAdjustments] = useState<ManualDietAdjustments | undefined>()
  const [currentTime, setCurrentTime] = useState("")
  const [isDemoMode, setIsDemoMode] = useState(false)
  const workoutWeek = useWorkoutWeek(isDemoMode ? null : user?.uid)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const generationInFlight = useRef(new Set<string>())
  const drawerRef = useRef<HTMLDialogElement>(null)
  const menuRef = useRef<HTMLButtonElement>(null)
  const [weightEditBounds, setWeightEditBounds] = useState<{ min: number; max: number } | null>(null)
  const [initialWeight, setInitialWeight] = useState<number | null>(null)
  const [currentWeightSlider, setCurrentWeightSlider] = useState<number | null>(null)
  const [isWeightSliderLocked, setIsWeightSliderLocked] = useState(true)
  const [weightDirty, setWeightDirty] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [subscriptionExpired, setSubscriptionExpired] = useState(false)
  const [activationRedirect, setActivationRedirect] = useState(false)
  const [subscriptionExpiresAt, setSubscriptionExpiresAt] = useState<Date | null>(null)
  const [progressData, setProgressData] = useState({
    consecutiveDays: 0,
    completedWorkouts: 0,
    goalsAchieved: 0,
    totalGoals: 18,
    overallProgress: 0,
    caloriesConsumed: 0,
    caloriesTarget: 0, // Unavailable until a registered target is loaded
    proteins: 0,
    carbs: 0,
    fats: 0,
  })
  const [initialHeight, setInitialHeight] = useState<number>(0) // Declared variable for initialHeight

  useEffect(() => {
    const drawer = drawerRef.current
    if (!drawer) return
    if (sidebarOpen && !drawer.open) drawer.showModal()
    else if (!sidebarOpen && drawer.open) drawer.close()
  }, [sidebarOpen, loading, subscriptionExpired])

  useEffect(() => {
    if (!sidebarOpen) return
    const desktop = window.matchMedia("(min-width: 1024px)")
    const closeOnDesktop = () => { if (desktop.matches) setSidebarOpen(false) }
    closeOnDesktop()
    desktop.addEventListener("change", closeOnDesktop)
    const old = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      desktop.removeEventListener("change", closeOnDesktop)
      document.body.style.overflow = old
    }
  }, [sidebarOpen])

  useEffect(() => {
    const demoMode = localStorage.getItem("demoMode")
    if (demoMode === "true") {
      setIsDemoMode(true)
      setLoading(false)
      try {
        const savedQuizData = localStorage.getItem("quizData")
        const demoData = savedQuizData ? JSON.parse(savedQuizData) : null
        // Do not turn real account data into an unauthenticated demo.
        if (demoData && !demoData.uid) setQuizData(demoData)
      } catch { }
      return
    }

    let disposed = false
    let authRevision = 0
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const revision = ++authRevision
      const isCurrent = () => !disposed && revision === authRevision && auth.currentUser?.uid === user?.uid
      if (disposed) return
      console.log("[v0] Usuário autenticado:", user ? user.uid : "anonymous")
      setLoading(true)
      setUser(user)
      setProfilePhoto(null)
      setQuizData(null)
      setDietPlan(null)
      setPreparationStatus("")
      setScientificTarget(null)
      setMacroTargets({protein:null,carbs:null,fats:null})
      setManualAdjustments(undefined)
      setSubscriptionExpired(false)
      setActivationRedirect(false)
      setSubscriptionExpiresAt(null)
      setInitialWeight(null)
      setCurrentWeightSlider(null)
      setWeightDirty(false)
      setWeightEditBounds(null)
      setIsWeightSliderLocked(true)
      if (user) {
        loadProgressData(user.uid)
        await loadQuizDataAndGeneratePlans(user, isCurrent)
        if (isCurrent()) setLoading(false)
      } else {
        console.log("[v0] Usuário não autenticado, redirecionando para /auth")
        router.push("/auth")
        setLoading(false)
      }
    })

    const updateTime = () => {
      const now = new Date()
      const hour = now.getHours()
      let greeting = "Bom dia"
      if (hour >= 12 && hour < 18) greeting = "Boa tarde"
      if (hour >= 18) greeting = "Boa noite"
      setCurrentTime(greeting)
    }

    updateTime()
    const interval = setInterval(updateTime, 60000)

    return () => {
      disposed = true
      unsubscribe()
      clearInterval(interval)
    }
  }, [router])

  useEffect(() => {
    if (!quizData) return

    // currentWeight é o peso atual do quizz (pode mudar)
    const currentW = readWeight(quizData.currentWeight)

    // initialWeight é o peso inicial fixo (de quando o quiz foi feito)
    // Se não existir, usar currentWeight como fallback (primeira vez)
    const initialW = readWeight(quizData.initialWeight)

    if (initialWeight === null && initialW !== null) {
      setInitialWeight(initialW)
    }

    if (!weightDirty && currentWeightSlider === null && currentW !== null) {
      setCurrentWeightSlider(currentW)
    }

    if (quizData.height) {
      const initialH = Number.parseFloat(quizData.height)
      if (initialH > 0 && initialHeight === 0) {
        setInitialHeight(initialH)
      }
    }
  }, [quizData])

  useEffect(() => {
    if (!user?.uid || !db || isDemoMode) return
    const uid = user.uid
    const ref = doc(db, "users", uid)
    return onSnapshot(ref, snap => {
      if (auth.currentUser?.uid !== uid || !snap.exists()) return
      const data = snap.data()
      const diet = [data.dietPlan, data.plans?.dietPlan].find(plan => Array.isArray(plan?.meals) && plan.meals.length > 0)
      setDietPlan(diet || null)
      if (typeof data.quizData?.workoutTime === "string") setQuizData(previous => previous && previous.workoutTime !== data.quizData.workoutTime ? {...previous, workoutTime: data.quizData.workoutTime} : previous)
      setScientificTarget(nutritionNumber(data.scientificCalculations?.finalCalories) ?? nutritionNumber(data.finalResults?.scientificTarget))
      setManualAdjustments(data.manualDietAdjustments)
      setMacroTargets({protein:nutritionNumber(data.scientificCalculations?.protein),carbs:nutritionNumber(data.scientificCalculations?.carbs),fats:nutritionNumber(data.scientificCalculations?.fats)})
    }, () => {})
  }, [user?.uid,isDemoMode])

  useEffect(() => {
    if (!user?.uid || !user.emailVerified || isDemoMode) return
    const uid = user.uid
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const started = Date.now()
    const poll = async () => {
      const current = auth.currentUser
      if (stopped || current?.uid !== uid) return
      try {
        const headers = {Authorization:"Bearer " + await current.getIdToken()}
        const response = await fetch("/api/activation-preparation", {headers,cache:"no-store"})
        const result = await response.json()
        if (stopped || auth.currentUser?.uid !== uid) return
        if (!response.ok) return
        setPreparationStatus(result.status)
        if (result.canRetry) {
          const resumed = await fetch("/api/activation-preparation", {method:"POST",headers})
          const status = await resumed.json().catch(()=>null)
          if (!stopped && auth.currentUser?.uid === uid && resumed.ok && status) setPreparationStatus(status.status)
        }
        if (result.status !== "not_started" && (!result.plansReady || !result.emailSent) && Date.now()-started < 5*60_000 && !stopped) timer=setTimeout(poll,10000)
      } catch {}
    }
    timer=setTimeout(poll,1000)
    return () => { stopped=true;clearTimeout(timer) }
  }, [user?.uid,isDemoMode])

  const loadQuizDataAndGeneratePlans = async (user: any, isCurrent: () => boolean) => {
    let foundQuizData = null

    if (db) {
      try {
        const userDocRef = doc(db, "users", user.uid)
        const docSnap = await getDoc(userDocRef)
        if (!isCurrent()) return
        const destination = pendingActivationDestination(docSnap.exists()?docSnap.data():null)
        if (destination) {
          setActivationRedirect(true)
          router.replace(destination)
          return
        }
        if (docSnap.exists()) {
          const data = docSnap.data()
          setProfilePhoto(readProfilePhoto(data.profilePhoto))
          console.log("[v0] Dados do usuário encontrados no Firestore")

          // VERIFICAR EXPIRAÇÃO DA ASSINATURA
          if (data.subscriptionExpiresAt) {
            let expiresAt: Date

            // Converter Firestore Timestamp para Date
            if (data.subscriptionExpiresAt.toDate && typeof data.subscriptionExpiresAt.toDate === 'function') {
              // É um Firestore Timestamp
              expiresAt = data.subscriptionExpiresAt.toDate()
            } else if (data.subscriptionExpiresAt instanceof Date) {
              expiresAt = data.subscriptionExpiresAt
            } else if (typeof data.subscriptionExpiresAt === 'string') {
              expiresAt = new Date(data.subscriptionExpiresAt)
            } else if (typeof data.subscriptionExpiresAt === 'number') {
              // Se for número (timestamp em ms)
              expiresAt = new Date(data.subscriptionExpiresAt)
            } else {
              console.error("[v0] Formato de data inválido:", data.subscriptionExpiresAt)
              expiresAt = new Date(0) // Data no passado = expirada
            }

            const now = new Date()
            const daysRemaining = Math.ceil((expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))

            console.log("[v0] SUBSCRIPTION_CHECK - Expires:", expiresAt.toISOString(), "Now:", now.toISOString(), "Expired:", expiresAt < now, "Days:", daysRemaining)

            if (expiresAt < now) {
              console.log("[v0] SUBSCRIPTION_EXPIRED - Bloqueando acesso ao usuário")
              setSubscriptionExpired(true)
              setSubscriptionExpiresAt(expiresAt)
              setLoading(false)
              return // Não carregar mais dados, bloquear aqui
            } else {
              setSubscriptionExpiresAt(expiresAt)
              console.log("[v0] SUBSCRIPTION_ACTIVE - Dias restantes:", daysRemaining)
            }
          }

          if (data.quizData) {
            foundQuizData = { ...data.quizData } as QuizData
            if (data.currentWeight != null) foundQuizData.currentWeight = String(data.currentWeight)

            const initial = nutritionNumber(data.initialWeight) ?? nutritionNumber(foundQuizData.initialWeight)
            if (initial !== null && initial > 0) {
              // A conta antiga pode ter apenas quizData.initialWeight. Não sobrescrever.
              foundQuizData.initialWeight = String(initial)
            } else if (foundQuizData.currentWeight && nutritionNumber(foundQuizData.currentWeight) !== null) {
              const value = String(foundQuizData.currentWeight)
              foundQuizData.initialWeight = value
              console.log("[v0] Definindo peso inicial do usuário");
              try {
                await updateDoc(userDocRef, {
                  initialWeight: value,
                  "quizData.initialWeight": value,
                })
              } catch (error) {
                console.error("[v0] Erro ao salvar initialWeight:", error)
              }
            }
            if (!isCurrent()) return
            setQuizData(foundQuizData)
            writeUserCache(localStorage, user.uid, "quizData", { ...foundQuizData, uid: user.uid })
          }

          const existingDiet = [data.dietPlan, data.plans?.dietPlan].find(plan =>
            Array.isArray(plan?.meals) && plan.meals.length > 0)
          const existingWorkout = [data.workoutPlan, data.plans?.workoutPlan].find(plan =>
            Array.isArray(plan?.days) && plan.days.length > 0)
          setDietPlan(existingDiet || null)
          setScientificTarget(nutritionNumber(data.scientificCalculations?.finalCalories) ??
            nutritionNumber(data.finalResults?.scientificTarget))
          setManualAdjustments(data.manualDietAdjustments)
          setMacroTargets({protein:nutritionNumber(data.scientificCalculations?.protein),carbs:nutritionNumber(data.scientificCalculations?.carbs),fats:nutritionNumber(data.scientificCalculations?.fats)})

          if (foundQuizData && (!existingDiet || !existingWorkout) && !data.planGenerationStatus?.checkedAt) {
            const scope = existingDiet ? "workout" : existingWorkout ? "diet" : "both"
            // New activations own a durable job; never launch the legacy direct
            // generator while that job is running or retryable.
            const token = await user.getIdToken()
            if (!isCurrent()) return
            const prep = await fetch("/api/activation-preparation", {headers:{Authorization:"Bearer " + token},cache:"no-store"}).then(async response => response.ok ? response.json() : null).catch(()=>null)
            if (!isCurrent()) return
            if (prep?.status === "not_started" || (!user.emailVerified && !prep)) await generatePlans(user, scope, isCurrent)
            else if (prep) setPreparationStatus(prep.status)
            // A resposta 422 pode incluir uma gravação parcial válida. O Firestore é a autoridade.
            const refreshed = await getDoc(userDocRef)
            if (!isCurrent()) return
            const fresh = refreshed.data()
            const freshDiet = [fresh?.dietPlan, fresh?.plans?.dietPlan].find(plan =>
              Array.isArray(plan?.meals) && plan.meals.length > 0)
            setDietPlan(freshDiet || null)
            setScientificTarget(nutritionNumber(fresh?.scientificCalculations?.finalCalories) ??
              nutritionNumber(fresh?.finalResults?.scientificTarget))
            setManualAdjustments(fresh?.manualDietAdjustments)
            setMacroTargets({protein:nutritionNumber(fresh?.scientificCalculations?.protein),carbs:nutritionNumber(fresh?.scientificCalculations?.carbs),fats:nutritionNumber(fresh?.scientificCalculations?.fats)})
          }
        } else {
          console.warn("No user document found in Firestore for this UID.")
        }
      } catch (error) {
        console.error("Error fetching quiz data from Firestore:", error)
      }
    }

    if (!foundQuizData && isCurrent()) {
      const cached = readUserCache<QuizData>(localStorage, user.uid, "quizData")
      if (cached) setQuizData(cached)
    }
  }

  const generatePlans = async (user: any, scope: "diet" | "workout" | "both", isCurrent: () => boolean) => {
    const uid = user.uid
    if (!isCurrent() || generationInFlight.current.has(uid)) return
    generationInFlight.current.add(uid)
    try {
      const token = await user.getIdToken()
      if (!isCurrent()) return
      const response = await fetch("/api/generate-plans-on-demand", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userId: uid, scope, autoInitial: true }),
      })
      const result = await response.json().catch(() => null)
      if (!isCurrent()) return
      if (response.status === 409 && result?.code === "GENERATION_IN_PROGRESS") {
        setPreparationStatus("preparing")
      } else if (response.ok && (result?.success || result?.alreadyChecked)) {
        console.log("[v0] Geração solicitada concluída")
      } else {
        console.warn("[v0] Geração parcial ou não concluída:", response.status, result?.plansStatus)
      }
    } catch (error) {
      console.error("[v0] Erro ao gerar planos:", error)
    } finally {
      generationInFlight.current.delete(uid)
    }
  }

  const loadProgressData = (uid: string) => {
    const initialProgress = {
      consecutiveDays: 0,
      completedWorkouts: 0,
      goalsAchieved: 0,
      totalGoals: 18,
      overallProgress: 0,
      caloriesConsumed: 0,
      caloriesTarget: 0,
      proteins: 0,
      carbs: 0,
      fats: 0,
    }
    const cached = readUserCache<typeof initialProgress>(localStorage, uid, "userProgress")
    setProgressData({ ...initialProgress, ...cached })
    if (!cached) writeUserCache(localStorage, uid, "userProgress", initialProgress)
  }

  const handleSignOut = async () => {
    try {
      if (isDemoMode) {
        localStorage.removeItem("demoMode")
        localStorage.removeItem("quizData")
        router.push("/")
      } else {
        await signOut(auth)
        router.push("/")
      }
    } catch (error) {
      console.error("Erro ao fazer logout:", error)
    }
  }

  const handleOpenChat = () => {
    setSidebarOpen(false)
    window.dispatchEvent(new Event("openFloatingChat"))
  }

  const getUserName = () => {
    if (quizData?.name && quizData.name.trim() !== "") {
      return quizData.name.charAt(0).toUpperCase() + quizData.name.slice(1).toLowerCase()
    }

    if (user) {
      const cached = readUserCache<QuizData>(localStorage, user.uid, "quizData")
      if (cached?.name?.trim()) return cached.name.charAt(0).toUpperCase() + cached.name.slice(1).toLowerCase()
    }

    return user?.email?.split("@")[0] || "Usuário"
  }

  const getMainGoal = () => {
    const raw: unknown = quizData?.goal
    const goals = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",").map(goal => goal.trim()) : []
    if (goals.includes("perder-peso") && goals.includes("ganhar-massa")) return "Recomposição corporal"
    const labels: Record<string, string> = {
      "perder-peso": "Perder peso", "ganhar-massa": "Ganhar massa muscular",
      "melhorar-saude": "Saúde e bem-estar", "aumentar-resistencia": "Aumentar resistência física",
    }
    const first = goals[0]
    return typeof first === "string" && first ? labels[first] || first : "Objetivo não informado"
  }

  const handleWeightChange = async (newWeight: number) => {
    setWeightDirty(true)
    setCurrentWeightSlider(newWeight)

    if (isDemoMode) return
    if (!user || !db) return

    setIsSaving(true)

    try {
      const userRef = doc(db, "users", user.uid)

      await updateDoc(userRef, {
        currentWeight: newWeight.toString(),
        "quizData.currentWeight": newWeight.toString(),
      })

      if (quizData) {
        setQuizData({ ...quizData, currentWeight: newWeight.toString() })
      }

      const cached = readUserCache<QuizData>(localStorage, user.uid, "quizData")
      if (cached) {
        writeUserCache(localStorage, user.uid, "quizData", { ...cached, uid: user.uid, currentWeight: String(newWeight) })
      }
    } catch (error) {
      console.error("[v0] Erro ao salvar peso:", error)
    } finally {
      setIsSaving(false)
    }
  }

  useEffect(() => {
    const target = scientificTarget ?? nutritionNumber(quizData?.calorieGoal)
    const totals = planNutrition(dietPlan, manualAdjustments)
    setProgressData((prev) => ({
      ...prev,
      caloriesTarget: target ?? 0,
      proteins: totals.protein ?? 0,
      carbs: totals.carbs ?? 0,
      fats: totals.fats ?? 0,
    }))
  }, [dietPlan, quizData, scientificTarget, manualAdjustments])

  if (subscriptionExpired) {
    return (
      <div className={styles.shell}>
        <div className={styles.stateScreen}>
          <section className={styles.stateCard}>
            <Lock size={30} aria-hidden="true" />
            <h1>Assinatura expirada</h1>
            {subscriptionExpiresAt && <p>Expirou em {subscriptionExpiresAt.toLocaleDateString("pt-BR")}</p>}
            <p>Renove sua assinatura para continuar acessando seu plano personalizado.</p>
            <button type="button" className={styles.primaryButton} onClick={() => router.push("/pricing")}>Renovar assinatura <ArrowRight size={18} /></button>
            <button type="button" className={styles.secondaryButton} onClick={async () => { await signOut(auth); router.push("/") }}>Sair</button>
          </section>
        </div>
      </div>
    )
  }

  if (loading || activationRedirect) {
    return (
      <div className={styles.shell}>
        <div className={styles.stateScreen} role="status">
          <HalLoader size={37} />
          <p>Carregando seu dashboard…</p>
        </div>
      </div>
    )
  }

  const displayName = getUserName()
  const firstName = displayName.trim().split(/\s+/)[0] || "Usuário"
  const objective = getMainGoal()
  const totals = planNutrition(dietPlan, manualAdjustments)
  const target = scientificTarget ?? nutritionNumber(quizData?.calorieGoal)
  const ratio = totals.calories !== null && target !== null && target > 0 ? totals.calories / target : null
  const days = nutritionNumber(quizData?.trainingDaysPerWeek)
  const frequency = days !== null && Number.isInteger(days) && days >= 1 && days <= 7 ? `${days} ${days === 1 ? "dia" : "dias"}/semana` : "Não informada"
  const startWeight = readWeight(quizData?.initialWeight)
  const loggedWeight = readWeight(quizData?.currentWeight)
  const currentWeight = weightDirty ? readWeight(currentWeightSlider) ?? loggedWeight : loggedWeight
  const goalWeight = readWeight(quizData?.targetWeight)
  const known = [startWeight, currentWeight, goalWeight].filter((value): value is number => value !== null)
  const weightMin = weightEditBounds?.min ?? (known.length ? Math.floor(Math.min(...known) * 7) / 10 : 0)
  const weightMax = weightEditBounds?.max ?? (known.length ? Math.ceil(Math.max(...known) * 13) / 10 : 0)
  const weightProgress = startWeight !== null && goalWeight !== null && currentWeight !== null && goalWeight !== startWeight
    ? Math.max(0, Math.min(100, (currentWeight - startWeight) / (goalWeight - startWeight) * 100)) : null
  const weightDifference = startWeight !== null && currentWeight !== null ? currentWeight - startWeight : null
  const weightLabel = (value: number | null) => value === null ? "—" : `${formatNumber(value)} kg`

  const goTo = (path: string) => { setSidebarOpen(false); router.push(path) }
  const primaryNav = [
    { icon: LayoutDashboard, label: "Visão geral", path: "/dashboard" },
    { icon: Dumbbell, label: "Treino", path: "/dashboard/treino" },
    { icon: Utensils, label: "Dieta", path: "/dashboard/dieta" },
    { icon: Camera, label: "Análise corporal", path: "/dashboard/analise-corporal" },
    { icon: TrendingUp, label: "Progresso", path: "/dashboard/progresso" },
  ]
  const secondaryNav = [
    { icon: HalPortrait, label: "Falar com Hal", action: handleOpenChat },
    { icon: Lightbulb, label: "Recomendações", action: () => goTo("/dashboard/recomendacoes") },
    { icon: Gift, label: "Complementos", action: () => goTo("/dashboard/complementos") },
    { icon: Database, label: "Meus dados", action: () => goTo("/dashboard/dados") },
    { icon: CreditCard, label: "Assinaturas", action: () => goTo("/dashboard/assinatura") },
    ...(!appInstalled ? [{ icon: Download, label: "Instalar aplicativo", action: () => goTo("/instalar") }] : []),
    { icon: Phone, label: "Entre em contato", action: () => { setSidebarOpen(false); window.open(SUPPORT_CHAT, "_blank", "noopener,noreferrer") } },
  ]
  const navContents = (mobile: boolean) => (
    <>
      <div className={styles.brand}>
        <button type="button" onClick={() => goTo("/dashboard")} aria-label="FitGoal — visão geral">
          <img src="/brand/logo-black.svg" alt="FitGoal" className={styles.logoLight} />
          <img src="/brand/logo-primary.svg" alt="FitGoal" className={styles.logoDark} />
        </button>
        {mobile && <button className={styles.iconButton} type="button" aria-label="Fechar navegação" onClick={() => setSidebarOpen(false)}><X size={21} aria-hidden="true" /></button>}
      </div>
      <nav className={styles.nav} aria-label={mobile ? "Menu móvel" : "Menu principal"}>
        {primaryNav.map(({ icon: Icon, label, path }) => (
          <button key={path} type="button" className={`${styles.navItem} ${path === "/dashboard" ? styles.navActive : ""}`} aria-current={path === "/dashboard" ? "page" : undefined} onClick={() => goTo(path)}><Icon size={19} aria-hidden="true" /><span>{label}</span></button>
        ))}
        <hr />
        {secondaryNav.map(({ icon: Icon, label, action }) => (
          <button key={label} type="button" className={styles.navItem} onClick={action}><Icon size={19} aria-hidden="true" /><span>{label}</span></button>
        ))}
      </nav>
      <div className={styles.navFooter}>
        <div><span>Tema</span><ThemeToggle /></div>
        <button type="button" className={styles.navItem} onClick={() => { setSidebarOpen(false); handleSignOut() }}><LogOut size={19} aria-hidden="true" /><span>{isDemoMode ? "Sair do demo" : "Sair"}</span></button>
      </div>
    </>
  )
  const macros = [
    { label: "Proteínas", value: totals.protein, kind: "protein" as const },
    { label: "Carboidratos", value: totals.carbs, kind: "carbs" as const },
    { label: "Gorduras", value: totals.fats, kind: "fats" as const },
  ]

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>{navContents(false)}</aside>
      <dialog className={styles.drawer} ref={drawerRef} aria-label="Navegação FitGoal" onCancel={() => setSidebarOpen(false)} onClose={() => { setSidebarOpen(false); menuRef.current?.focus() }} onClick={event => {
        const rect = event.currentTarget.getBoundingClientRect()
        if (event.target === event.currentTarget && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) setSidebarOpen(false)
      }}>{navContents(true)}</dialog>
      <main className={styles.main}>
        <header className={styles.topbar}>
          <div>
            <button ref={menuRef} type="button" className={`${styles.iconButton} ${styles.mobileMenu}`} aria-label="Abrir navegação" aria-expanded={sidebarOpen} aria-haspopup="dialog" onClick={() => setSidebarOpen(true)}><Menu size={21} aria-hidden="true" /></button>
            <span>Visão geral</span>
          </div>
          <div>
            {isDemoMode && <small>Demonstração</small>}
            <ProfilePhoto key={user?.uid || "demo"} uid={isDemoMode ? null : user?.uid || null} initial={firstName.charAt(0).toUpperCase()}
              name={displayName} photo={profilePhoto} onPhotoChange={setProfilePhoto} onOpenData={() => goTo("/dashboard/dados")} />
          </div>
        </header>
        <div className={styles.content}>
          <section className={styles.hero} aria-labelledby="greeting">
            <div className={styles.heroContent}>
              <h1 id="greeting">{currentTime || "Olá"},<br /> {firstName}.</h1>
              {objective !== "Objetivo não informado" && <p><Target size={18} aria-hidden="true" /> {objective}</p>}
              <div className={styles.heroActions}><button type="button" className={styles.primaryButton} onClick={() => goTo("/dashboard/treino")}>Meu treino <ArrowRight size={18} aria-hidden="true" /></button></div>
            </div>
          </section>

          <div className={styles.planGrid}>
            <section className={styles.card} aria-labelledby="nutrition-title">
              <div className={styles.cardHeader}>
                <div className={styles.cardTitle}><span className={styles.cardIcon}><Utensils size={21} aria-hidden="true" /></span><h2 id="nutrition-title">Nutrição</h2></div>
                <button type="button" className={styles.cardLink} onClick={() => goTo("/dashboard/dieta")}>Ver dieta <ArrowUpRight size={16} aria-hidden="true" /></button>
              </div>
              <div className={styles.calorieLine}>
                <div>
                  <p className={styles.metricLabel}>Calorias do plano</p>
                  <p className={styles.metricValue}>{totals.calories === null ? "—" : <>{formatNumber(totals.calories)} <span>kcal</span></>}</p>
                  <p className={styles.metricCaption}>Meta registrada: {target === null ? "não informada" : `${formatNumber(target)} kcal`}</p>
                </div>
                {ratio !== null && (
                  <div className={styles.calorieRing} style={{ background: `conic-gradient(var(--fg-accent) ${Math.max(0, Math.min(100, ratio * 100))}%, var(--fg-track) 0%)` }} role="img" aria-label={`Calorias do plano equivalem a ${formatNumber(ratio * 100)}% da meta registrada`}>
                    <div><strong>{formatNumber(ratio * 100, 0)}%</strong><span>da meta</span></div>
                  </div>
                )}
              </div>
              <div className={styles.macroGrid}>
                {macros.map(({label,value,kind}) => <div key={label} className={styles.macroItem}><span className={styles.macroLabel}>{label}</span><strong>{value === null ? "—" : <>{formatNumber(value)} <small>g</small></>}</strong><MacroIndicator value={value} target={macroTargets[kind]} kind={kind}/>{macroTargets[kind] !== null && <p className={styles.metricCaption}>Meta: {formatNumber(macroTargets[kind]!)}g</p>}</div>)}
              </div>
              {!!dietPlan?.meals?.length && <details className={styles.dailyDetails}>
                <summary>Refeições do plano <ChevronRight size={16} aria-hidden="true"/></summary>
                <div className={styles.mealPreviewList}>{dietPlan.meals.map((meal, index) => {
                  if (!meal) return null
                  const nutrients=mealNutrition(meal,index,manualAdjustments)
                  const foodNames=[...visibleMealFoods(meal.foods,index,manualAdjustments?.removedFoods).map(({food}:any)=>typeof food==="string"?food:food?.name),...(manualAdjustments?.addedFoods??[]).filter(food=>food.mealIndex===index).map(food=>food.name)].filter(Boolean)
                  return <div key={index} className={styles.mealPreview}><span className={styles.cardIcon}><Utensils size={15} aria-hidden="true"/></span><div><strong>{meal.name || "Refeição"}</strong><small>{foodNames.slice(0,3).join(" · ")}{foodNames.length>3?` +${foodNames.length-3}`:""}</small><small>{nutrients.calories===null?"Calorias indisponíveis":`${formatNumber(nutrients.calories)} kcal`}</small></div><time>{meal.time}</time></div>
                })}</div>
              </details>}
              {!dietPlan && <p className={styles.emptyNote}>{preparationStatus === "preparing" ? "Preparando seu plano alimentar. Aguarde ou volte em alguns minutos." : "Plano alimentar ainda não disponível."}</p>}
            </section>

            <section className={styles.card} aria-labelledby="training-title">
              <div className={styles.cardHeader}>
                <div className={styles.cardTitle}><span className={styles.cardIcon}><Dumbbell size={21} aria-hidden="true" /></span><h2 id="training-title">Treino</h2></div>
              </div>
              {!isDemoMode && <WorkoutWeekPanel key={user?.uid || "none"} uid={user?.uid} days={workoutWeek.days} week={workoutWeek.week} weekday={workoutWeek.date.day} ready={workoutWeek.ready} error={workoutWeek.error} onOpenTraining={()=>goTo("/dashboard/treino")} />}
              <details className={styles.dailyDetails}>
                <summary>Detalhes do treino <ChevronRight size={16} aria-hidden="true"/></summary>
                <div className={styles.trainingData}>
                <div className={styles.trainingRow}><CalendarDays size={20} aria-hidden="true" /><div><p className={styles.metricLabel}>Frequência escolhida</p><strong>{frequency}</strong></div></div>
                <div className={styles.trainingRow}><Clock3 size={20} aria-hidden="true" /><div><p className={styles.metricLabel}>Tempo disponível</p><strong>{workoutTimeLabel(quizData?.workoutTime)}</strong></div></div>
                {progressData.completedWorkouts > 0 && <div className={styles.trainingRow}><Dumbbell size={20} aria-hidden="true" /><div><p className={styles.metricLabel}>Treinos registrados</p><strong>{formatNumber(progressData.completedWorkouts, 0)}</strong></div></div>}
              </div>
                </details>
              {isDemoMode && <button className={styles.cardLink} type="button" onClick={() => goTo("/dashboard/treino")}>Ver ficha de treino <ArrowUpRight size={16} aria-hidden="true" /></button>}
            </section>
          </div>
          <div className={styles.detailGrid}>
            <section className={styles.card} aria-labelledby="weight-title">
              <div className={styles.cardHeader}>
                <div className={styles.cardTitle}><span className={styles.cardIcon}><Scale size={21} aria-hidden="true" /></span><h2 id="weight-title">Seu peso</h2></div>
                {currentWeight !== null && <button className={styles.weightEdit} type="button" aria-pressed={!isWeightSliderLocked} onClick={() => { setWeightEditBounds(isWeightSliderLocked ? { min: weightMin, max: weightMax } : null); setIsWeightSliderLocked(!isWeightSliderLocked) }}>{isWeightSliderLocked ? <Lock size={15} aria-hidden="true" /> : <LockOpen size={15} aria-hidden="true" />}{isWeightSliderLocked ? "Editar peso" : "Concluir"}</button>}
              </div>
              <p className={styles.metricLabel}>Peso atual</p>
              <p className={styles.metricValue}>{currentWeight === null ? "—" : <>{formatNumber(currentWeight)} <span>kg</span></>}</p>
              {weightDifference !== null && <p className={styles.metricCaption}>{weightDifference > 0 ? "+" : weightDifference < 0 ? "−" : ""}{formatNumber(Math.abs(weightDifference))} kg desde o início</p>}
              {currentWeight !== null && !isWeightSliderLocked && weightMax > weightMin && (
                <div>
                  <label htmlFor="current-weight-control">Ajustar peso (kg)</label>
                  <input id="current-weight-control" className={styles.weightSlider} type="range" min={weightMin} max={weightMax} step="0.1" value={currentWeight} aria-valuetext={weightLabel(currentWeight)} onChange={e => { if (!isWeightSliderLocked) handleWeightChange(Number.parseFloat(e.target.value)) }} />
                  <p className={styles.metricCaption} role="status">{isSaving ? "Salvando…" : isDemoMode ? "Ajuste apenas na demonstração" : "Ajuste o controle para atualizar seu peso"}</p>
                </div>
              )}
              {weightProgress !== null && <div className={styles.weightTrack} aria-hidden="true"><div style={{width: `${weightProgress}%`}} /></div>}
              <div className={styles.weightEndpoints}><div><span>Peso inicial</span><strong>{weightLabel(startWeight)}</strong></div><div><span>Peso da meta</span><strong>{weightLabel(goalWeight)}</strong></div></div>
              {currentWeight === null && <p className={styles.emptyNote}>Registre seu peso em <button type="button" className={styles.cardLink} onClick={() => goTo("/dashboard/dados")}>Meus dados</button>.</p>}
              {isSaving && isWeightSliderLocked && <p role="status" className={styles.metricCaption}>Salvando…</p>}
            </section>
            <section className={styles.card} aria-labelledby="goal-title">
              <div className={styles.cardHeader}><div className={styles.cardTitle}><span className={styles.cardIcon}><Target size={21} aria-hidden="true" /></span><h2 id="goal-title">Meu objetivo</h2></div></div>
              <p className={styles.metricValue}>{objective}</p>
              {quizData?.timeToGoal && <p className={styles.metricCaption}>Prazo de referência: {quizData.timeToGoal}</p>}
              <button className={styles.cardLink} type="button" onClick={() => goTo("/dashboard/dados")}>Revisar objetivo <ArrowUpRight size={16} aria-hidden="true" /></button>
              <button className={styles.cardLink} type="button" onClick={() => goTo("/dashboard/progresso")}>Histórico de evolução <ArrowUpRight size={16} aria-hidden="true" /></button>
            </section>
          </div>
          <div className={styles.quickGrid}>
            <button type="button" className={styles.quickAction} onClick={() => goTo("/dashboard/analise-corporal")}><span className={styles.quickIcon}><Camera size={23} aria-hidden="true" /></span><span><strong>Análise corporal</strong><small>Avalie sua evolução por fotos</small></span><ArrowUpRight size={19} aria-hidden="true" /></button>
            <button type="button" className={styles.quickAction} onClick={handleOpenChat}><span className={`${styles.quickIcon} ${styles.quickIconHal}`}><HalPortrait size={42} /></span><span><strong>Falar com Hal</strong><small>Tire dúvidas sobre o plano</small></span><ArrowUpRight size={19} aria-hidden="true" /></button>
          </div>
        </div>
      </main>
    </div>
  )
}

