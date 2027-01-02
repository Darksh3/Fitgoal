"use client"

import { useState, useEffect } from "react"
import styles from "../premium-pages.module.css"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { ArrowLeft, User, Save, Edit, Calendar, Target, RefreshCw, Trash2, AlertTriangle } from "lucide-react"
import { db, auth } from "@/lib/firebaseClient"
import { useAuthState } from "react-firebase-hooks/auth"
import ProtectedRoute from "@/components/protected-route"
import { signOut } from "firebase/auth"
import { readUserCache, writeUserCache } from "@/lib/client-plan-view"
import { doc, getDoc, setDoc } from "firebase/firestore"

interface QuizData {
  gender: string
  name: string
  bodyType: string
  goal: string[]
  currentWeight: string
  targetWeight: string
  timeToGoal: string
  workoutTime: string
  experience: string
  trainingDaysPerWeek: string
  age?: string
  height?: string
  phase?: string
  currentBF?: string
  targetBF?: string
  trainingDays?: string
  strengthTraining?: string
  foodRestrictions?: string
  supplementType?: string
  email?: string
}

interface PersonalData {
  age: string
  height: string
  phone: string
  email: string
  address: string
  emergencyContact: string
  medicalConditions: string
  allergies: string
}

interface Measurements {
  weight: string
  height: string
  chest: string
  waist: string
  thigh: string
  leftArm: string
  rightArm: string
  leftLeg: string
  rightLeg: string
}

export default function DadosPage() {
  const router = useRouter()
  const [user, authLoading] = useAuthState(auth)
  const [loadedUid, setLoadedUid] = useState<string | null>(null)
  const [syncVersion, setSyncVersion] = useState(0)
  const [quizData, setQuizData] = useState<QuizData | null>(null)
  const [personalData, setPersonalData] = useState<PersonalData>({
    age: "",
    height: "",
    phone: "",
    email: "",
    address: "",
    emergencyContact: "",
    medicalConditions: "",
    allergies: "",
  })
  const [measurements, setMeasurements] = useState<Measurements>({
    weight: "",
    height: "",
    chest: "",
    waist: "",
    thigh: "",
    leftArm: "",
    rightArm: "",
    leftLeg: "",
    rightLeg: "",
  })
  const [isEditing, setIsEditing] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSyncing, setIsSyncing] = useState(false)
  const [isCleaningUp, setIsCleaningUp] = useState(false)
  const [isRegenerating, setIsRegenerating] = useState(false)
  const [regenerationMessage, setRegenerationMessage] = useState<string>("")
  const [editedGoal, setEditedGoal] = useState<string>("")
  const [editedPhase, setEditedPhase] = useState<string>("")
  const [editedCurrentBF, setEditedCurrentBF] = useState<string>("")
  const [editedTargetBF, setEditedTargetBF] = useState<string>("")
  const [editedCurrentWeight, setEditedCurrentWeight] = useState<string>("")
  const [editedTargetWeight, setEditedTargetWeight] = useState<string>("")
  const [editedTimeToGoal, setEditedTimeToGoal] = useState<string>("")
  const [editedTrainingDays, setEditedTrainingDays] = useState<string>("")
  const [editedWorkoutTime, setEditedWorkoutTime] = useState<string>("")
  const [hasOldData, setHasOldData] = useState(false)

  useEffect(() => {
    if (quizData) {
      setEditedCurrentWeight(quizData.currentWeight || "")
      setEditedTargetWeight(quizData.targetWeight || "")
      setEditedTimeToGoal(quizData.timeToGoal || "")
      setEditedTrainingDays(String(quizData.trainingDaysPerWeek || quizData.trainingDays || ""))
      setEditedWorkoutTime(quizData.workoutTime || "")
      setEditedPhase(quizData.phase || "")
      setEditedCurrentBF(quizData.currentBF || "")
      setEditedTargetBF(quizData.targetBF || "")
      setEditedGoal("")

      if (Array.isArray(quizData.goal) && quizData.goal.length > 0) {
        setEditedGoal(quizData.goal[0])
      } else if (typeof quizData.goal === "string") {
        setEditedGoal(quizData.goal)
      }
    }
  }, [quizData])

  useEffect(() => {
    if (authLoading) return
    let cancelled = false
    setIsLoading(true)
    setLoadedUid(null)
    setQuizData(null)
    setEditedGoal("")
    setEditedPhase("")
    setEditedCurrentBF("")
    setEditedTargetBF("")
    setEditedCurrentWeight("")
    setEditedTargetWeight("")
    setEditedTimeToGoal("")
    setEditedTrainingDays("")
    setEditedWorkoutTime("")
    setRegenerationMessage("")
    setHasOldData(false)
    setIsEditing(false)
    setPersonalData({ age: "", height: "", phone: "", email: "", address: "", emergencyContact: "", medicalConditions: "", allergies: "" })
    setMeasurements({ weight: "", height: "", chest: "", waist: "", thigh: "", leftArm: "", rightArm: "", leftLeg: "", rightLeg: "" })
    if (!user) {
      setIsLoading(false)
      return
    }

    const uid = user.uid
    const stillCurrent = () => !cancelled && auth.currentUser?.uid === uid
    const loadAndSyncData = async () => {
      const cachedQuiz = readUserCache<QuizData>(localStorage, uid, "quizData")
      const cachedPersonal = readUserCache<PersonalData>(localStorage, uid, "personalData")
      const cachedMeasurements = readUserCache<Measurements>(localStorage, uid, "measurements")
      try {
        const userDoc = await getDoc(doc(db, "users", uid))
        const userData = userDoc.exists() ? userDoc.data() : null
        const leadDoc = !userData?.quizData ? await getDoc(doc(db, "leads", uid)) : null
        if (!stillCurrent()) return
        const leadData = leadDoc?.exists() ? leadDoc.data() : null
        const firestoreQuiz = userData?.quizData || leadData?.quizData
        const finalQuiz = {
          ...cachedQuiz, ...firestoreQuiz,
          experience: firestoreQuiz?.experience || firestoreQuiz?.strengthTraining || cachedQuiz?.experience || cachedQuiz?.strengthTraining || "",
          strengthTraining: firestoreQuiz?.strengthTraining || firestoreQuiz?.experience || cachedQuiz?.strengthTraining || cachedQuiz?.experience || "",
          workoutTime: firestoreQuiz?.workoutTime || cachedQuiz?.workoutTime || "",
          trainingDaysPerWeek: firestoreQuiz?.trainingDaysPerWeek || cachedQuiz?.trainingDaysPerWeek || "",
        } as QuizData
        const finalPersonal = {
          age: finalQuiz.age || "", height: finalQuiz.height || "", phone: "", email: user.email || "",
          address: "", emergencyContact: "", medicalConditions: "", allergies: "",
          ...cachedPersonal, ...(userData?.personalData || leadData?.personalData || {}),
        }
        const finalMeasurements = {
          weight: finalQuiz.currentWeight || "", height: finalQuiz.height || "", chest: "", waist: "",
          thigh: "", leftArm: "", rightArm: "", leftLeg: "", rightLeg: "",
          ...cachedMeasurements, ...(userData?.measurements || leadData?.measurements || {}),
        }
        setQuizData(finalQuiz)
        setPersonalData(finalPersonal)
        setMeasurements(finalMeasurements)
        writeUserCache(localStorage, uid, "quizData", { ...finalQuiz, uid })
        writeUserCache(localStorage, uid, "personalData", finalPersonal)
        writeUserCache(localStorage, uid, "measurements", finalMeasurements)
        setHasOldData(Boolean(firestoreQuiz?.email && user.email &&
          String(firestoreQuiz.email).toLowerCase() !== user.email.toLowerCase()))
      } catch (error) {
        if (!stillCurrent()) return
        console.error("[DADOS] Erro ao carregar conta:", error)
        // No account-wide legacy cache: only data bound to this authenticated UID.
        setQuizData(cachedQuiz)
        if (cachedPersonal) setPersonalData(cachedPersonal)
        if (cachedMeasurements) setMeasurements(cachedMeasurements)
      } finally {
        if (stillCurrent()) {
          setLoadedUid(uid)
          setIsLoading(false)
          setIsSyncing(false)
        }
      }
    }
    loadAndSyncData()
    return () => { cancelled = true }
  }, [user, authLoading, syncVersion])

  useEffect(() => {
    const updateTime = (event: Event) => {
      const detail = (event as CustomEvent).detail
      if (detail?.uid === user?.uid && auth?.currentUser?.uid === user?.uid && typeof detail.option === "string") setEditedWorkoutTime(detail.option)
    }
    window.addEventListener("fitgoalWorkoutUpdated", updateTime)
    return () => window.removeEventListener("fitgoalWorkoutUpdated", updateTime)
  }, [user?.uid])

  const handleSave = async () => {
    if (!user || loadedUid !== user.uid || auth.currentUser?.uid !== user.uid) return
    setIsSyncing(true)
    try {
      await setDoc(doc(db, "users", user.uid), {
        personalData, measurements, updatedAt: new Date().toISOString(),
      }, { merge: true })
      if (auth.currentUser?.uid !== user.uid) return
      writeUserCache(localStorage, user.uid, "personalData", personalData)
      writeUserCache(localStorage, user.uid, "measurements", measurements)
      setIsEditing(false)
    } catch (error) {
      console.error("[DADOS] Erro ao salvar:", error)
      alert("Não foi possível salvar os dados. Tente novamente.")
    } finally {
      setIsSyncing(false)
    }
  }

  const handleSync = () => {
    if (!user || auth.currentUser?.uid !== user.uid) return
    setIsSyncing(true)
    setSyncVersion(version => version + 1)
  }

  const handleCleanup = async () => {
    if (!user || loadedUid !== user.uid || auth.currentUser?.uid !== user.uid) return
    // Never make a destructive request merely because stored and Auth emails differ.
    const confirmed = window.prompt("Esta ação exclui sua conta e seus registros principais. Ela é irreversível. Para confirmar, digite EXCLUIR.")
    if (confirmed !== "EXCLUIR") return
    setIsCleaningUp(true)
    try {
      const response = await fetch("/api/cleanup-user", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
        body: JSON.stringify({ userId: user.uid, confirmDelete: true }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || !result?.success) throw new Error(result?.error || "Não foi possível excluir a conta.")
      for (const key of ["quizData", "personalData", "measurements", "userProgress"]) {
        localStorage.removeItem(`fitgoal:${user.uid}:${key}`)
      }
      try {
        const legacy = JSON.parse(localStorage.getItem("quizData") || "null")
        if (legacy?.uid === user.uid) localStorage.removeItem("quizData")
      } catch { }
      if (auth.currentUser?.uid === user.uid) {
        await signOut(auth)
        router.replace("/auth")
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : "Erro durante a exclusão.")
    } finally {
      setIsCleaningUp(false)
    }
  }

  const getGoalText = (goals: string[]) => {
    const goalMap: { [key: string]: string } = {
      "perder-peso": "Perder peso",
      "ganhar-massa": "Ganhar massa muscular",
      "melhorar-saude": "Melhorar saúde",
      "aumentar-resistencia": "Aumentar resistência",
      cutting: "Cutting (definição)",
      bulking: "Bulking (volume)",
      recomposicao: "Recomposição corporal",
    }
    return goals.map((goal) => goalMap[goal] || goal).join(", ")
  }

  if (authLoading || isLoading || (user && loadedUid !== user.uid)) {
    return (
      <div className={`${styles.page} flex items-center justify-center`}>
        <div role="status" className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-2 border-[var(--fg-border)] border-t-[var(--fg-accent)] mx-auto mb-4"></div>
          <p className={styles.muted}>Carregando seus dados...</p>
        </div>
      </div>
    )
  }

  if (!user) return <ProtectedRoute><div /></ProtectedRoute>

  return (
    <div className={styles.page}>
      <div className={`${styles.container} pb-24`}>
        <button onClick={() => router.back()} className={styles.backButton}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Voltar
        </button>
        <header className={styles.header}>
          <div className={styles.headerTitle}>
            <h1>Meus dados</h1>
            <p>Gerencie suas informações pessoais</p>
          </div>
          <div className={styles.headerActions}>
            {hasOldData && (
              <button
                onClick={handleCleanup}
                disabled={isCleaningUp}
                className={styles.secondaryButton} style={{ color: "var(--fg-danger)" }}
              >
                <Trash2 className={`h-4 w-4 ${isCleaningUp ? "animate-spin" : ""}`} aria-hidden="true" />
                {isCleaningUp ? "Excluindo..." : "Excluir minha conta"}
              </button>
            )}
            <button
              onClick={handleSync}
              disabled={isSyncing}
              className={styles.secondaryButton}
            >
              <RefreshCw className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`} aria-hidden="true" />
              Sincronizar
            </button>
            <button
              onClick={() => setIsEditing(!isEditing)}
              className={isEditing ? styles.secondaryButton : styles.primaryButton}
            >
              <Edit className="h-4 w-4" aria-hidden="true" />
              {isEditing ? "Cancelar" : "Editar"}
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 min-w-0">
          <Card className={styles.card}>
            <CardHeader>
              <CardTitle className={`${styles.sectionTitle} flex items-center gap-3`}>
                <span className={styles.iconTile}><Target className="h-5 w-5" aria-hidden="true" /></span>
                Dados do Quiz
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-4 min-w-0">
                <div>
                  <Label className="text-[var(--fg-muted)] text-sm">Nome</Label>
                  <p className="font-semibold text-[var(--fg-text)] text-base break-words">
                    {quizData?.name || "Não informado"}
                  </p>
                </div>
                <div>
                  <Label className="text-[var(--fg-muted)] text-sm">Gênero</Label>
                  <p className="font-semibold text-[var(--fg-text)] text-base break-words capitalize">
                    {quizData?.gender || "Não informado"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-4 min-w-0">
                <div>
                  <Label className="text-[var(--fg-muted)] text-sm">Peso Atual</Label>
                  <p className="font-semibold text-[var(--fg-text)] text-base break-words">
                    {quizData?.currentWeight ? `${quizData.currentWeight} kg` : "Não informado"}
                  </p>
                </div>
                <div>
                  <Label className="text-[var(--fg-muted)] text-sm">Peso Meta</Label>
                  <p className="font-semibold text-[var(--fg-text)] text-base break-words">
                    {quizData?.targetWeight ? `${quizData.targetWeight} kg` : "Não informado"}
                  </p>
                </div>
              </div>

              <div>
                <Label className="text-[var(--fg-muted)] text-sm">Tipo Corporal</Label>
                <div className="mt-1">
                  <Badge className={`${styles.badge} capitalize`}>
                    {quizData?.bodyType || "Não informado"}
                  </Badge>
                </div>
              </div>

              <div>
                <Label className="text-[var(--fg-muted)] text-sm">Objetivos</Label>
                <p className="font-medium text-[var(--fg-text)]">
                  {(() => {
                    if (!quizData?.goal) return "Não definido"
                    if (Array.isArray(quizData.goal) && quizData.goal.length > 0) {
                      return getGoalText(quizData.goal)
                    }
                    if (typeof quizData.goal === "string" && quizData.goal.length > 0) {
                      return quizData.goal
                    }
                    return "Não definido"
                  })()}
                </p>
              </div>

              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-4 min-w-0">
                <div>
                  <Label className="text-[var(--fg-muted)] text-sm">Experiência</Label>
                  <div className="mt-1">
                    <Badge className={`${styles.badge} capitalize`}>
                      {quizData?.experience || "Não informado"}
                    </Badge>
                  </div>
                </div>
                <div>
                  <Label className="text-[var(--fg-muted)] text-sm">Tempo de Treino</Label>
                  <p className="font-semibold text-[var(--fg-text)] text-base break-words">
                    {editedWorkoutTime || quizData?.workoutTime || "Não definido"}
                  </p>
                </div>
              </div>

              <div>
                <Label className="text-[var(--fg-muted)] text-sm">Dias de Treino por Semana</Label>
                <p className="font-semibold text-[var(--fg-text)] text-base break-words">
                  {quizData?.trainingDaysPerWeek || "Não definido"}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className={styles.card}>
            <CardHeader>
              <CardTitle className={`${styles.sectionTitle} flex items-center gap-3`}>
                <span className={styles.iconTile}><Target className="h-5 w-5" aria-hidden="true" /></span>
                Mudar Objetivo
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                <div>
                  <Label htmlFor="goal" className="text-[var(--fg-muted)] text-sm">
                    Objetivo principal
                  </Label>
                  <select
                    id="goal"
                    value={editedGoal}
                    onChange={(e) => {
                      const goal = e.target.value
                      setEditedGoal(goal)
                      setEditedPhase(goal === "perder-peso" || goal === "cutting" ? "cutting" :
                        goal === "ganhar-massa" || goal === "bulking" ? "bulking" : "")
                    }}
                    className={`${styles.field} mt-1`}
                  >
                    <option value="perder-peso">Perder peso</option>
                    <option value="ganhar-massa">Ganhar massa muscular</option>
                    <option value="melhorar-saude">Melhorar saúde</option>
                    <option value="aumentar-resistencia">Aumentar resistência</option>
                  <option value="cutting">Cutting (definição)</option>
                  <option value="bulking">Bulking (volume)</option>
                  <option value="recomposicao">Recomposição corporal</option>
                  </select>
                </div>
              <div>
                <Label htmlFor="phase" className="text-[var(--fg-muted)] text-sm">
                  Fase atual
                </Label>
                <select
                  id="phase"
                  value={editedPhase}
                  onChange={(e) => {
                    const phase = e.target.value
                    setEditedPhase(phase)
                    if (phase === "cutting") setEditedGoal("perder-peso")
                    if (phase === "bulking") setEditedGoal("ganhar-massa")
                  }}
                  className={`${styles.field} mt-1`}
                >
                  <option value="">Selecione...</option>
                  <option value="cutting">Cutting — Definição / Perda de gordura</option>
                  <option value="bulking">Bulking — Ganho de massa muscular</option>
                  <option value="manutencao">Manutenção — Manter composição atual</option>
                </select>
              </div>
              <div>
                <Label htmlFor="currentBF" className="text-[var(--fg-muted)] text-sm">
                  BF atual (% gordura corporal)
                </Label>
                <Input
                  id="currentBF"
                  value={editedCurrentBF}
                  onChange={(e) => setEditedCurrentBF(e.target.value)}
                  placeholder="Ex: 18"
                  className={`${styles.field} mt-1`}
                />
              </div>
              <div>
                <Label htmlFor="targetBF" className="text-[var(--fg-muted)] text-sm">
                  BF meta (% gordura corporal)
                </Label>
                <Input
                  id="targetBF"
                  value={editedTargetBF}
                  onChange={(e) => setEditedTargetBF(e.target.value)}
                  placeholder="Ex: 12"
                  className={`${styles.field} mt-1`}
                />
              </div>
                <div>
                  <Label htmlFor="currentWeight" className="text-[var(--fg-muted)] text-sm">
                    Peso atual (kg)
                  </Label>
                  <Input
                    id="currentWeight"
                    value={editedCurrentWeight}
                    onChange={(e) => setEditedCurrentWeight(e.target.value)}
                    placeholder="72"
                    className={`${styles.field} mt-1`}
                  />
                </div>
                <div>
                  <Label htmlFor="targetWeight" className="text-[var(--fg-muted)] text-sm">
                    Peso meta (kg)
                  </Label>
                  <Input
                    id="targetWeight"
                    value={editedTargetWeight}
                    onChange={(e) => setEditedTargetWeight(e.target.value)}
                    placeholder="65"
                    className={`${styles.field} mt-1`}
                  />
                </div>
                <div>
                  <Label htmlFor="timeToGoal" className="text-[var(--fg-muted)] text-sm">
                    Prazo estimado (recalculado ao atualizar)
                  </Label>
                  <Input
                    id="timeToGoal"
                    value={editedTimeToGoal}
                    readOnly
                    placeholder="3 meses"
                    className={`${styles.field} mt-1`}
                  />
                </div>
                <div>
                  <Label htmlFor="trainingDays" className="text-[var(--fg-muted)] text-sm">
                    Dias de treino por semana
                  </Label>
                  <Input
                    id="trainingDays"
                    value={editedTrainingDays}
                    onChange={(e) => setEditedTrainingDays(e.target.value)}
                    placeholder="5"
                    className={`${styles.field} mt-1`}
                  />
                </div>
                <div>
                  <Label htmlFor="workoutTime" className="text-[var(--fg-muted)] text-sm">
                    Tempo de treino
                  </Label>
                  <Input
                    id="workoutTime"
                    value={editedWorkoutTime}
                    readOnly
                    className={`${styles.field} mt-1`}
                  />
                  <button type="button" className={`${styles.secondaryButton} mt-2`} onClick={() => {
                    window.dispatchEvent(new Event("openFloatingChat"))
                    window.dispatchEvent(new Event("halWorkoutTimeRequested"))
                  }}>Alterar com Hal</button>
                </div>
              </div>

              {regenerationMessage && (
                <div role="status" className="rounded-xl bg-[var(--fg-soft)] border border-[var(--fg-border)] p-4 text-sm text-[var(--fg-text)] break-words">
                  {regenerationMessage}
                </div>
              )}

              <div className="flex flex-col gap-3 items-start">
                <button
                  onClick={async () => {
                    const session = user
                    if (!session || loadedUid !== session.uid || auth.currentUser?.uid !== session.uid) {
                      alert("Faça login para atualizar seus objetivos.")
                      return
                    }

                    const phase = ["perder-peso", "cutting"].includes(editedGoal) && (!editedPhase || editedPhase === "cutting") ? "cutting" :
                      ["ganhar-massa", "bulking"].includes(editedGoal) && (!editedPhase || editedPhase === "bulking") ? "bulking" : null
                    if (!phase) {
                      setRegenerationMessage("A atualização automática de dieta suporta apenas cutting ou bulking. Para outros objetivos, mantenha seu plano ou refaça o quiz.")
                      return
                    }
                    const currentWeight = Number(String(editedCurrentWeight || quizData?.currentWeight || "").replace(",", "."))
                    const targetWeight = Number(String(editedTargetWeight || quizData?.targetWeight || "").replace(",", "."))
                    const trainingDays = Number(editedTrainingDays || quizData?.trainingDays || quizData?.trainingDaysPerWeek)
                    const genderValue = String(quizData?.gender || "").toLowerCase()
                    const gender = ["homem", "male", "masculino"].includes(genderValue) ? "masculino" :
                      ["mulher", "female", "feminino"].includes(genderValue) ? "feminino" : null
                    if (![currentWeight, targetWeight].every(value => Number.isFinite(value) && value > 0) ||
                        !Number.isInteger(trainingDays) || trainingDays < 1 || trainingDays > 7 || !gender || !quizData?.bodyType) {
                      setRegenerationMessage("Confira peso, dias de treino e dados do quiz antes de continuar.")
                      return
                    }

                    setIsRegenerating(true)
                    setRegenerationMessage("")
                    try {
                      const response = await fetch("/api/update-goal-plan", {
                        method: "POST",
                        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await session.getIdToken()}` },
                        body: JSON.stringify({
                          userId: session.uid, currentWeight, targetWeight, gender,
                          bodyType: quizData.bodyType, trainingDays, phase,
                          age: quizData?.age ? Number(quizData.age) : undefined,
                          height: quizData?.height ? Number(quizData.height) : undefined,
                          currentBF: editedCurrentBF || quizData?.currentBF || undefined,
                          targetBF: editedTargetBF || quizData?.targetBF || undefined,
                          foodRestrictions: quizData?.foodRestrictions,
                        }),
                      })
                      const result = await response.json().catch(() => null)
                      if (!response.ok || !result?.success || !result.quizData) {
                        throw new Error(result?.error || "Não foi possível atualizar o objetivo.")
                      }
                      if (auth.currentUser?.uid !== session.uid) return
                      // The API persists the full quiz and accepted diet in one transaction.
                      // Use its canonical response; never overwrite it with a stale UI snapshot.
                      const updatedQuizData = result.quizData as QuizData
                      writeUserCache(localStorage, session.uid, "quizData", { ...updatedQuizData, uid: session.uid })
                      setQuizData(updatedQuizData)
                      setRegenerationMessage("Objetivo atualizado e nova dieta validada. O treino anterior foi mantido; você pode regenerá-lo na página de treino.")
                    } catch (error) {
                      console.error("[DADOS] Erro ao regenerar planos:", error)
                      setRegenerationMessage(error instanceof Error ? error.message : "Não foi possível atualizar o objetivo. Tente novamente.")
                    } finally {
                      setIsRegenerating(false)
                    }
                  }}
                  disabled={isRegenerating}
                  className={styles.primaryButton}
                >
                  {isRegenerating ? "Regenerando..." : "Atualizar objetivo e gerar dieta"}
                </button>
                <p className="text-sm text-[var(--fg-muted)] max-w-2xl">
                  Os dados restantes do seu quiz serão mantidos. O prazo é recalculado pelo servidor. A atualização gera uma dieta validada e preserva o treino existente.
                </p>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-4 lg:space-y-6 min-w-0">
            <Card className={styles.card}>
              <CardHeader>
                <CardTitle className={`${styles.sectionTitle} flex items-center gap-3`}>
                  <span className={styles.iconTile}><User className="h-5 w-5" aria-hidden="true" /></span>
                  Dados Pessoais
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-4 min-w-0">
                  <div>
                    <Label htmlFor="age" className="text-[var(--fg-muted)] text-sm">
                      Idade
                    </Label>
                    <Input
                      id="age"
                      value={personalData.age}
                      onChange={(e) => setPersonalData((prev) => ({ ...prev, age: e.target.value }))}
                      placeholder="25"
                      disabled={!isEditing}
                      className={`${styles.field} mt-1`}
                    />
                  </div>
                  <div>
                    <Label htmlFor="height" className="text-[var(--fg-muted)] text-sm">
                      Altura (cm)
                    </Label>
                    <Input
                      id="height"
                      value={personalData.height}
                      onChange={(e) => setPersonalData((prev) => ({ ...prev, height: e.target.value }))}
                      placeholder="178"
                      disabled={!isEditing}
                      className={`${styles.field} mt-1`}
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="phone" className="text-[var(--fg-muted)] text-sm">
                    Telefone
                  </Label>
                  <Input
                    id="phone"
                    value={personalData.phone}
                    onChange={(e) => setPersonalData((prev) => ({ ...prev, phone: e.target.value }))}
                    placeholder="(11) 99999-9999"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div>
                  <Label htmlFor="email" className="text-[var(--fg-muted)] text-sm">
                    E-mail
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    value={personalData.email}
                    onChange={(e) => setPersonalData((prev) => ({ ...prev, email: e.target.value }))}
                    placeholder="Seuemail@gmail.com"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div>
                  <Label htmlFor="address" className="text-[var(--fg-muted)] text-sm">
                    Endereço
                  </Label>
                  <Input
                    id="address"
                    value={personalData.address}
                    onChange={(e) => setPersonalData((prev) => ({ ...prev, address: e.target.value }))}
                    placeholder="Rua, número, bairro, cidade"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div>
                  <Label htmlFor="emergencyContact" className="text-[var(--fg-muted)] text-sm">
                    Contato de Emergência
                  </Label>
                  <Input
                    id="emergencyContact"
                    value={personalData.emergencyContact}
                    onChange={(e) => setPersonalData((prev) => ({ ...prev, emergencyContact: e.target.value }))}
                    placeholder="Nome e telefone"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>
              </CardContent>
            </Card>

            <Card className={styles.card}>
              <CardHeader>
                <CardTitle className={`${styles.sectionTitle} flex items-center gap-3`}>
                  <span className={styles.iconTile}><Calendar className="h-5 w-5" aria-hidden="true" /></span>
                  Informações Médicas
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label htmlFor="medicalConditions" className="text-[var(--fg-muted)] text-sm">
                    Condições Médicas
                  </Label>
                  <Input
                    id="medicalConditions"
                    value={personalData.medicalConditions}
                    onChange={(e) => setPersonalData((prev) => ({ ...prev, medicalConditions: e.target.value }))}
                    placeholder="Diabetes, hipertensão, etc."
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div>
                  <Label htmlFor="allergies" className="text-[var(--fg-muted)] text-sm">
                    Alergias
                  </Label>
                  <Input
                    id="allergies"
                    value={personalData.allergies}
                    onChange={(e) => setPersonalData((prev) => ({ ...prev, allergies: e.target.value }))}
                    placeholder="Alimentos, medicamentos, etc."
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div className={styles.warning}>
                  <p className="text-sm flex items-start gap-2">
                    <AlertTriangle className="h-5 w-5 flex-shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong>Importante:</strong> Sempre consulte um médico antes de iniciar qualquer programa de
                      exercícios ou dieta.
                    </span>
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card className={styles.card}>
              <CardHeader>
                <CardTitle className={`${styles.sectionTitle} flex items-center gap-3`}>
                  <span className={styles.iconTile}><Calendar className="h-5 w-5" aria-hidden="true" /></span>
                  Medidas Corporais
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label htmlFor="weight" className="text-[var(--fg-muted)] text-sm">
                    Peso (kg)
                  </Label>
                  <Input
                    id="weight"
                    value={measurements.weight}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, weight: e.target.value }))}
                    placeholder="80"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div>
                  <Label htmlFor="bodyHeight" className="text-[var(--fg-muted)] text-sm">
                    Altura (cm)
                  </Label>
                  <Input
                    id="bodyHeight"
                    value={measurements.height}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, height: e.target.value }))}
                    placeholder="178"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div>
                  <Label htmlFor="chest" className="text-[var(--fg-muted)] text-sm">
                    Peitoral (cm)
                  </Label>
                  <Input
                    id="chest"
                    value={measurements.chest}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, chest: e.target.value }))}
                    placeholder="105"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div>
                  <Label htmlFor="waist" className="text-[var(--fg-muted)] text-sm">
                    Cintura (cm)
                  </Label>
                  <Input
                    id="waist"
                    value={measurements.waist}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, waist: e.target.value }))}
                    placeholder="85"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div>
                  <Label htmlFor="thigh" className="text-[var(--fg-muted)] text-sm">
                    Quadril (cm)
                  </Label>
                  <Input
                    id="thigh"
                    value={measurements.thigh}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, thigh: e.target.value }))}
                    placeholder="60"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div>
                  <Label htmlFor="leftArm" className="text-[var(--fg-muted)] text-sm">
                    Braço Esquerdo (cm)
                  </Label>
                  <Input
                    id="leftArm"
                    value={measurements.leftArm}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, leftArm: e.target.value }))}
                    placeholder="38"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div>
                  <Label htmlFor="rightArm" className="text-[var(--fg-muted)] text-sm">
                    Braço Direito (cm)
                  </Label>
                  <Input
                    id="rightArm"
                    value={measurements.rightArm}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, rightArm: e.target.value }))}
                    placeholder="38"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div>
                  <Label htmlFor="leftLeg" className="text-[var(--fg-muted)] text-sm">
                    Coxa Esquerda (cm)
                  </Label>
                  <Input
                    id="leftLeg"
                    value={measurements.leftLeg}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, leftLeg: e.target.value }))}
                    placeholder="60"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>

                <div>
                  <Label htmlFor="rightLeg" className="text-[var(--fg-muted)] text-sm">
                    Coxa Direita (cm)
                  </Label>
                  <Input
                    id="rightLeg"
                    value={measurements.rightLeg}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, rightLeg: e.target.value }))}
                    placeholder="60"
                    disabled={!isEditing}
                    className={`${styles.field} mt-1`}
                  />
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        <button
          onClick={handleSave}
          disabled={isSyncing}
          className={`${styles.primaryButton} fixed bottom-4 right-4 sm:bottom-7 sm:right-7 z-50`}
        >
          <Save className="h-5 w-5" aria-hidden="true" />
          {isSyncing ? "Salvando..." : "Salvar Dados"}
        </button>
      </div>
    </div>
  )
}
