"use client"

import { useState, useEffect } from "react"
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
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
          <p className="text-gray-700 dark:text-gray-300">Carregando seus dados...</p>
        </div>
      </div>
    )
  }

  if (!user) return <ProtectedRoute><div /></ProtectedRoute>

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-6">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <button
              onClick={() => router.back()}
              className="px-5 py-2 text-sm font-semibold rounded-full transition-all border-2 bg-white/5 backdrop-blur-md hover:bg-white/10 text-gray-900 dark:text-gray-100 border-gray-300 dark:border-white/10"
            >
              <ArrowLeft className="h-4 w-4 mr-2 inline" />
              Voltar
            </button>
            <div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Meus Dados</h1>
              <p className="text-gray-600 dark:text-gray-400">Gerencie suas informações pessoais</p>
            </div>
          </div>
          <div className="flex gap-2">
            {hasOldData && (
              <button
                onClick={handleCleanup}
                disabled={isCleaningUp}
                className="px-5 py-2 text-sm font-semibold rounded-full transition-all border-2 bg-red-600/80 hover:bg-red-700 text-white border-red-500/50 disabled:opacity-50"
              >
                <Trash2 className={`h-4 w-4 mr-2 inline ${isCleaningUp ? "animate-spin" : ""}`} />
                {isCleaningUp ? "Excluindo..." : "Excluir minha conta"}
              </button>
            )}
            <button
              onClick={handleSync}
              disabled={isSyncing}
              className="px-5 py-2 text-sm font-semibold rounded-full transition-all border-2 bg-blue-600/80 hover:bg-blue-700 text-white border-blue-500/50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 mr-2 inline ${isSyncing ? "animate-spin" : ""}`} />
              Sincronizar
            </button>
            <button
              onClick={() => setIsEditing(!isEditing)}
              className="px-5 py-2 text-sm font-semibold rounded-full transition-all border-2 bg-white/5 backdrop-blur-md hover:bg-white/10 text-gray-900 dark:text-gray-100 border-gray-300 dark:border-white/10"
            >
              <Edit className="h-4 w-4 mr-2 inline" />
              {isEditing ? "Cancelar" : "Editar"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="bg-white dark:bg-white/5 backdrop-blur-md border-gray-200 dark:border-white/10">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-gray-900 dark:text-white">
                <Target className="h-5 w-5 text-blue-400" />
                Dados do Quiz
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-gray-600 dark:text-gray-400 text-sm">Nome</Label>
                  <p className="font-semibold text-gray-900 dark:text-white text-lg">
                    {quizData?.name || "Não informado"}
                  </p>
                </div>
                <div>
                  <Label className="text-gray-600 dark:text-gray-400 text-sm">Gênero</Label>
                  <p className="font-semibold text-gray-900 dark:text-white text-lg capitalize">
                    {quizData?.gender || "Não informado"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-gray-600 dark:text-gray-400 text-sm">Peso Atual</Label>
                  <p className="font-semibold text-gray-900 dark:text-white text-lg">
                    {quizData?.currentWeight ? `${quizData.currentWeight} kg` : "Não informado"}
                  </p>
                </div>
                <div>
                  <Label className="text-gray-600 dark:text-gray-400 text-sm">Peso Meta</Label>
                  <p className="font-semibold text-gray-900 dark:text-white text-lg">
                    {quizData?.targetWeight ? `${quizData.targetWeight} kg` : "Não informado"}
                  </p>
                </div>
              </div>

              <div>
                <Label className="text-gray-600 dark:text-gray-400 text-sm">Tipo Corporal</Label>
                <div className="mt-1">
                  <Badge className="bg-blue-500/20 text-blue-600 dark:text-blue-300 border-blue-500/30 capitalize">
                    {quizData?.bodyType || "Não informado"}
                  </Badge>
                </div>
              </div>

              <div>
                <Label className="text-gray-600 dark:text-gray-400 text-sm">Objetivos</Label>
                <p className="font-medium text-gray-900 dark:text-white">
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

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-gray-600 dark:text-gray-400 text-sm">Experiência</Label>
                  <div className="mt-1">
                    <Badge className="bg-blue-500/20 text-blue-600 dark:text-blue-300 border-blue-500/30 capitalize">
                      {quizData?.experience || "Não informado"}
                    </Badge>
                  </div>
                </div>
                <div>
                  <Label className="text-gray-600 dark:text-gray-400 text-sm">Tempo de Treino</Label>
                  <p className="font-semibold text-gray-900 dark:text-white text-lg">
                    {quizData?.workoutTime || "Não definido"}
                  </p>
                </div>
              </div>

              <div>
                <Label className="text-gray-600 dark:text-gray-400 text-sm">Dias de Treino por Semana</Label>
                <p className="font-semibold text-gray-900 dark:text-white text-lg">
                  {quizData?.trainingDaysPerWeek || "Não definido"}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-white dark:bg-white/5 backdrop-blur-md border-gray-200 dark:border-white/10">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-gray-900 dark:text-white">
                <Target className="h-5 w-5 text-indigo-400" />
                Mudar Objetivo
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="goal" className="text-gray-600 dark:text-gray-400 text-sm">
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
                    className="mt-1 w-full bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white rounded-xl px-3 py-2 focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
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
                <Label htmlFor="phase" className="text-gray-600 dark:text-gray-400 text-sm">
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
                  className="mt-1 w-full bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white rounded-xl px-3 py-2 focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                >
                  <option value="">Selecione...</option>
                  <option value="cutting">Cutting — Definição / Perda de gordura</option>
                  <option value="bulking">Bulking — Ganho de massa muscular</option>
                  <option value="manutencao">Manutenção — Manter composição atual</option>
                </select>
              </div>
              <div>
                <Label htmlFor="currentBF" className="text-gray-600 dark:text-gray-400 text-sm">
                  BF atual (% gordura corporal)
                </Label>
                <Input
                  id="currentBF"
                  value={editedCurrentBF}
                  onChange={(e) => setEditedCurrentBF(e.target.value)}
                  placeholder="Ex: 18"
                  className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                />
              </div>
              <div>
                <Label htmlFor="targetBF" className="text-gray-600 dark:text-gray-400 text-sm">
                  BF meta (% gordura corporal)
                </Label>
                <Input
                  id="targetBF"
                  value={editedTargetBF}
                  onChange={(e) => setEditedTargetBF(e.target.value)}
                  placeholder="Ex: 12"
                  className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                />
              </div>
                <div>
                  <Label htmlFor="currentWeight" className="text-gray-600 dark:text-gray-400 text-sm">
                    Peso atual (kg)
                  </Label>
                  <Input
                    id="currentWeight"
                    value={editedCurrentWeight}
                    onChange={(e) => setEditedCurrentWeight(e.target.value)}
                    placeholder="72"
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>
                <div>
                  <Label htmlFor="targetWeight" className="text-gray-600 dark:text-gray-400 text-sm">
                    Peso meta (kg)
                  </Label>
                  <Input
                    id="targetWeight"
                    value={editedTargetWeight}
                    onChange={(e) => setEditedTargetWeight(e.target.value)}
                    placeholder="65"
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>
                <div>
                  <Label htmlFor="timeToGoal" className="text-gray-600 dark:text-gray-400 text-sm">
                    Prazo estimado (recalculado ao atualizar)
                  </Label>
                  <Input
                    id="timeToGoal"
                    value={editedTimeToGoal}
                    readOnly
                    placeholder="3 meses"
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>
                <div>
                  <Label htmlFor="trainingDays" className="text-gray-600 dark:text-gray-400 text-sm">
                    Dias de treino por semana
                  </Label>
                  <Input
                    id="trainingDays"
                    value={editedTrainingDays}
                    onChange={(e) => setEditedTrainingDays(e.target.value)}
                    placeholder="5"
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>
                <div>
                  <Label htmlFor="workoutTime" className="text-gray-600 dark:text-gray-400 text-sm">
                    Tempo de treino
                  </Label>
                  <Input
                    id="workoutTime"
                    value={editedWorkoutTime}
                    onChange={(e) => setEditedWorkoutTime(e.target.value)}
                    placeholder="45min"
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>
              </div>

              {regenerationMessage && (
                <div className="rounded-xl bg-green-100 dark:bg-green-950/50 border border-green-200 dark:border-green-800 p-4 text-sm text-green-900 dark:text-green-200">
                  {regenerationMessage}
                </div>
              )}

              <div className="flex flex-col lg:flex-row gap-3 items-start">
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
                          workoutTime: editedWorkoutTime || quizData?.workoutTime,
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
                  className="rounded-2xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isRegenerating ? "Regenerando..." : "Atualizar objetivo e gerar dieta"}
                </button>
                <p className="text-sm text-gray-600 dark:text-gray-400 max-w-2xl">
                  Os dados restantes do seu quiz serão mantidos. O prazo é recalculado pelo servidor. A atualização gera uma dieta validada e preserva o treino existente.
                </p>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card className="bg-white dark:bg-white/5 backdrop-blur-md border-gray-200 dark:border-white/10">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-gray-900 dark:text-white">
                  <User className="h-5 w-5 text-green-400" />
                  Dados Pessoais
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="age" className="text-gray-600 dark:text-gray-400 text-sm">
                      Idade
                    </Label>
                    <Input
                      id="age"
                      value={personalData.age}
                      onChange={(e) => setPersonalData((prev) => ({ ...prev, age: e.target.value }))}
                      placeholder="25"
                      disabled={!isEditing}
                      className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                    />
                  </div>
                  <div>
                    <Label htmlFor="height" className="text-gray-600 dark:text-gray-400 text-sm">
                      Altura (cm)
                    </Label>
                    <Input
                      id="height"
                      value={personalData.height}
                      onChange={(e) => setPersonalData((prev) => ({ ...prev, height: e.target.value }))}
                      placeholder="178"
                      disabled={!isEditing}
                      className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="phone" className="text-gray-600 dark:text-gray-400 text-sm">
                    Telefone
                  </Label>
                  <Input
                    id="phone"
                    value={personalData.phone}
                    onChange={(e) => setPersonalData((prev) => ({ ...prev, phone: e.target.value }))}
                    placeholder="(11) 99999-9999"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div>
                  <Label htmlFor="email" className="text-gray-600 dark:text-gray-400 text-sm">
                    E-mail
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    value={personalData.email}
                    onChange={(e) => setPersonalData((prev) => ({ ...prev, email: e.target.value }))}
                    placeholder="Seuemail@gmail.com"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div>
                  <Label htmlFor="address" className="text-gray-600 dark:text-gray-400 text-sm">
                    Endereço
                  </Label>
                  <Input
                    id="address"
                    value={personalData.address}
                    onChange={(e) => setPersonalData((prev) => ({ ...prev, address: e.target.value }))}
                    placeholder="Rua, número, bairro, cidade"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div>
                  <Label htmlFor="emergencyContact" className="text-gray-600 dark:text-gray-400 text-sm">
                    Contato de Emergência
                  </Label>
                  <Input
                    id="emergencyContact"
                    value={personalData.emergencyContact}
                    onChange={(e) => setPersonalData((prev) => ({ ...prev, emergencyContact: e.target.value }))}
                    placeholder="Nome e telefone"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>
              </CardContent>
            </Card>

            <Card className="bg-white dark:bg-white/5 backdrop-blur-md border-gray-200 dark:border-white/10">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-gray-900 dark:text-white">
                  <Calendar className="h-5 w-5 text-red-400" />
                  Informações Médicas
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label htmlFor="medicalConditions" className="text-gray-600 dark:text-gray-400 text-sm">
                    Condições Médicas
                  </Label>
                  <Input
                    id="medicalConditions"
                    value={personalData.medicalConditions}
                    onChange={(e) => setPersonalData((prev) => ({ ...prev, medicalConditions: e.target.value }))}
                    placeholder="Diabetes, hipertensão, etc."
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div>
                  <Label htmlFor="allergies" className="text-gray-600 dark:text-gray-400 text-sm">
                    Alergias
                  </Label>
                  <Input
                    id="allergies"
                    value={personalData.allergies}
                    onChange={(e) => setPersonalData((prev) => ({ ...prev, allergies: e.target.value }))}
                    placeholder="Alimentos, medicamentos, etc."
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div className="p-4 bg-amber-100/90 border border-amber-300 rounded-xl">
                  <p className="text-sm text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="h-5 w-5 text-amber-700 flex-shrink-0 mt-0.5" />
                    <span>
                      <strong>Importante:</strong> Sempre consulte um médico antes de iniciar qualquer programa de
                      exercícios ou dieta.
                    </span>
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-white dark:bg-white/5 backdrop-blur-md border-gray-200 dark:border-white/10">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-gray-900 dark:text-white">
                  <Calendar className="h-5 w-5 text-red-400" />
                  Medidas Corporais
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label htmlFor="weight" className="text-gray-600 dark:text-gray-400 text-sm">
                    Peso (kg)
                  </Label>
                  <Input
                    id="weight"
                    value={measurements.weight}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, weight: e.target.value }))}
                    placeholder="80"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div>
                  <Label htmlFor="bodyHeight" className="text-gray-600 dark:text-gray-400 text-sm">
                    Altura (cm)
                  </Label>
                  <Input
                    id="bodyHeight"
                    value={measurements.height}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, height: e.target.value }))}
                    placeholder="178"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div>
                  <Label htmlFor="chest" className="text-gray-600 dark:text-gray-400 text-sm">
                    Peitoral (cm)
                  </Label>
                  <Input
                    id="chest"
                    value={measurements.chest}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, chest: e.target.value }))}
                    placeholder="105"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div>
                  <Label htmlFor="waist" className="text-gray-600 dark:text-gray-400 text-sm">
                    Cintura (cm)
                  </Label>
                  <Input
                    id="waist"
                    value={measurements.waist}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, waist: e.target.value }))}
                    placeholder="85"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div>
                  <Label htmlFor="thigh" className="text-gray-600 dark:text-gray-400 text-sm">
                    Quadril (cm)
                  </Label>
                  <Input
                    id="thigh"
                    value={measurements.thigh}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, thigh: e.target.value }))}
                    placeholder="60"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div>
                  <Label htmlFor="leftArm" className="text-gray-600 dark:text-gray-400 text-sm">
                    Braço Esquerdo (cm)
                  </Label>
                  <Input
                    id="leftArm"
                    value={measurements.leftArm}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, leftArm: e.target.value }))}
                    placeholder="38"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div>
                  <Label htmlFor="rightArm" className="text-gray-600 dark:text-gray-400 text-sm">
                    Braço Direito (cm)
                  </Label>
                  <Input
                    id="rightArm"
                    value={measurements.rightArm}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, rightArm: e.target.value }))}
                    placeholder="38"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div>
                  <Label htmlFor="leftLeg" className="text-gray-600 dark:text-gray-400 text-sm">
                    Coxa Esquerda (cm)
                  </Label>
                  <Input
                    id="leftLeg"
                    value={measurements.leftLeg}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, leftLeg: e.target.value }))}
                    placeholder="60"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>

                <div>
                  <Label htmlFor="rightLeg" className="text-gray-600 dark:text-gray-400 text-sm">
                    Coxa Direita (cm)
                  </Label>
                  <Input
                    id="rightLeg"
                    value={measurements.rightLeg}
                    onChange={(e) => setMeasurements((prev) => ({ ...prev, rightLeg: e.target.value }))}
                    placeholder="60"
                    disabled={!isEditing}
                    className="bg-gray-100 dark:bg-white/5 backdrop-blur-md border-2 border-gray-300 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-500 rounded-xl focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/50"
                  />
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        <button
          onClick={handleSave}
          disabled={isSyncing}
          className="fixed bottom-8 right-8 bg-blue-600 hover:bg-blue-700 text-white px-8 py-4 rounded-full shadow-[0_0_20px_rgba(37,99,235,0.5)] hover:shadow-[0_0_30px_rgba(37,99,235,0.7)] transition-all duration-300 flex items-center gap-3 font-semibold text-lg disabled:opacity-50 disabled:cursor-not-allowed z-50"
        >
          <Save className="h-6 w-6" />
          {isSyncing ? "Salvando..." : "Salvar Dados"}
        </button>
      </div>
    </div>
  )
}
