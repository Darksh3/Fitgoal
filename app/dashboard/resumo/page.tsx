"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { StyledButton } from "@/components/ui/styled-button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { ArrowLeft, User, Target, Calendar, Ruler, Save, Edit } from "lucide-react"
import { getAuth } from "firebase/auth" // Importar getAuth
import { doc, getDoc } from "firebase/firestore" // Importar doc e getDoc
import { db, app } from "@/lib/firebase" // Importar db e app do firebase
import styles from "../premium-pages.module.css"
import { readUserCache, writeUserCache } from "@/lib/client-plan-view"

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
  startDate?: string
}

interface Measurements {
  chest: string
  waist: string
  hip: string
  arm: string
  thigh: string
  height: string
}

interface ProgressData {
  consecutiveDays: number
  completedWorkouts: number
  dietAdherence: number
  weightProgress: number
  lastUpdated?: string
}

export default function ResumoPage() {
  const router = useRouter()
  const [quizData, setQuizData] = useState<QuizData | null>(null)
  const [measurements, setMeasurements] = useState<Measurements>({
    chest: "",
    waist: "",
    hip: "",
    arm: "",
    thigh: "",
    height: "",
  })
  const [progressData, setProgressData] = useState<Partial<ProgressData> | null>(null)
  const [loadedUid, setLoadedUid] = useState<string | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [loadingQuizData, setLoadingQuizData] = useState(true)

  useEffect(() => {
    const auth = getAuth(app)
    let disposed = false
    const unsubscribe = auth.onAuthStateChanged(async (user) => {
      // Never display cached data or unsaved measurements from another account.
      setLoadingQuizData(true)
      setLoadedUid(null)
      setQuizData(null)
      setProgressData(null)
      setMeasurements({ chest: "", waist: "", hip: "", arm: "", thigh: "", height: "" })
      setIsEditing(false)

      if (!user) {
        router.push("/auth")
        setLoadingQuizData(false)
        return
      }

      const uid = user.uid
      const current = () => !disposed && auth.currentUser?.uid === uid

      const savedMeasurements = readUserCache<Measurements>(localStorage, uid, "userMeasurements")
      if (savedMeasurements) setMeasurements(savedMeasurements)
      // Do not invent workout counts, adherence or weight change when no record exists.
      setProgressData(readUserCache<Partial<ProgressData>>(localStorage, uid, "userProgress"))

      try {
        const savedQuizData = readUserCache<QuizData>(localStorage, uid, "quizData")
        if (savedQuizData) {
          setQuizData(savedQuizData)
        } else if (db) {
          const userDocRef = doc(db, "users", uid)
          const docSnap = await getDoc(userDocRef)
          if (!current()) return
          if (docSnap.exists() && docSnap.data().quizData) {
            const data = docSnap.data()
            const quizDataWithStartDate = {
              ...data.quizData,
              startDate: data.quizData.startDate || new Date().toISOString(),
            }
            setQuizData(quizDataWithStartDate)
            writeUserCache(localStorage, uid, "quizData", { ...quizDataWithStartDate, uid })
          } else {
            router.push("/quiz")
          }
        } else {
          console.warn("Firebase DB not initialized. Redirecting to quiz.")
          router.push("/quiz")
        }
      } catch (error) {
        if (current()) {
          console.error("Erro ao buscar quizData do Firestore:", error)
          router.push("/quiz")
        }
      } finally {
        if (current()) {
          setLoadedUid(uid)
          setLoadingQuizData(false)
        }
      }
    })
    return () => {
      disposed = true
      unsubscribe()
    }
  }, [router])

  useEffect(() => {
    const updateTime = (event: Event) => {
      const detail = (event as CustomEvent).detail
      if (detail?.uid === loadedUid && app && getAuth(app).currentUser?.uid === loadedUid && typeof detail.option === "string") {
        setQuizData(previous => previous ? {...previous, workoutTime: detail.option} : previous)
      }
    }
    window.addEventListener("fitgoalWorkoutUpdated", updateTime)
    return () => window.removeEventListener("fitgoalWorkoutUpdated", updateTime)
  }, [loadedUid])

  const handleSaveMeasurements = () => {
    const user = getAuth(app).currentUser
    if (!user || user.uid !== loadedUid) return
    writeUserCache(localStorage, user.uid, "userMeasurements", measurements)
    setIsEditing(false)
  }

  const displayProgress = (value: number | undefined, suffix = "", decimals?: number) =>
    typeof value === "number" && Number.isFinite(value)
      ? `${decimals === undefined ? value : value.toFixed(decimals)}${suffix}`
      : "—"

  const getGoalText = (goals: string[]) => {
    const goalMap: { [key: string]: string } = {
      "perder-peso": "Perder peso",
      "ganhar-massa": "Ganhar massa muscular",
      "melhorar-saude": "Melhorar saúde",
      "aumentar-resistencia": "Aumentar resistência",
    }
    return goals.map((goal) => goalMap[goal] || goal).join(", ")
  }

  const getBodyTypeText = (bodyType: string) => {
    const typeMap: { [key: string]: string } = {
      ectomorfo: "Ectomorfo - Corpo naturalmente magro",
      mesomorfo: "Mesomorfo - Corpo atlético natural",
      endomorfo: "Endomorfo - Tendência a ganhar peso",
    }
    return typeMap[bodyType] || bodyType
  }

  const calculateBMI = () => {
    if (!quizData?.currentWeight || !measurements.height) return null
    const weight = Number.parseFloat(quizData.currentWeight)
    const height = Number.parseFloat(measurements.height) / 100 // convert cm to m
    const bmi = weight / (height * height)
    return bmi.toFixed(1)
  }

  const getBMICategory = (bmi: number) => {
    if (bmi < 18.5) return { text: "Abaixo do peso", color: "text-blue-600" }
    if (bmi < 25) return { text: "Peso normal", color: "text-green-600" }
    if (bmi < 30) return { text: "Sobrepeso", color: "text-yellow-600" }
    return { text: "Obesidade", color: "text-red-600" }
  }

  const bmi = calculateBMI()
  const bmiCategory = bmi ? getBMICategory(Number.parseFloat(bmi)) : null

  if (loadingQuizData || !loadedUid) {
    return (
      <main className={styles.page}>
        <div className={`${styles.container} ${styles.empty}`} role="status">Carregando suas informações...</div>
      </main>
    )
  }

  if (!quizData) {
    return (
      <main className={styles.page}>
        <div className={`${styles.container} ${styles.empty}`} role="status">
          Nenhum dado do quiz encontrado. Redirecionando para o quiz...
        </div>
      </main>
    )
  }

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <Button variant="ghost" onClick={() => router.back()} className={styles.backButton}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar
        </Button>
        <header className={styles.header}>
          <div className={styles.headerTitle}>
            <h1>Resumo completo</h1>
            <p>Suas informações e progresso detalhado</p>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Personal Info */}
          <div className="space-y-5">
            <Card className={`${styles.card} !shadow-none`}>
              <CardHeader>
                <CardTitle className={`${styles.sectionTitle} flex items-center gap-3`}>
                  <span className={styles.iconTile}><User className="h-5 w-5" aria-hidden="true" /></span>
                  <span>Informações Pessoais</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label className={`${styles.muted} text-sm`}>Nome</Label>
                    <p className="font-medium text-[var(--fg-text)]">{quizData?.name || "Não informado"}</p>
                  </div>
                  <div>
                    <Label className={`${styles.muted} text-sm`}>Gênero</Label>
                    <p className="font-medium capitalize text-[var(--fg-text)]">
                      {quizData?.gender || "Não informado"}
                    </p>
                  </div>
                  <div>
                    <Label className={`${styles.muted} text-sm`}>Peso Atual</Label>
                    <p className="font-medium text-[var(--fg-text)]">{quizData?.currentWeight} kg</p>
                  </div>
                  <div>
                    <Label className={`${styles.muted} text-sm`}>Peso Meta</Label>
                    <p className="font-medium text-[var(--fg-text)]">{quizData?.targetWeight} kg</p>
                  </div>
                </div>

                <div>
                  <Label className={`${styles.muted} text-sm`}>Tipo Corporal</Label>
                  <p className="font-medium text-[var(--fg-text)]">
                    {getBodyTypeText(quizData?.bodyType || "")}
                  </p>
                </div>

                <div>
                  <Label className={`${styles.muted} text-sm`}>Experiência</Label>
                  <Badge variant="outline" className={`${styles.badge} capitalize`}>
                    {quizData?.experience || "Não informado"}
                  </Badge>
                </div>
              </CardContent>
            </Card>

            <Card className={`${styles.card} !shadow-none`}>
              <CardHeader>
                <CardTitle className={`${styles.sectionTitle} flex items-center gap-3`}>
                  <span className={styles.iconTile}><Target className="h-5 w-5" aria-hidden="true" /></span>
                  <span>Objetivos</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label className={`${styles.muted} text-sm`}>Metas Principais</Label>
                  <p className="font-medium text-[var(--fg-text)]">{getGoalText(quizData?.goal || [])}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label className={`${styles.muted} text-sm`}>Prazo</Label>
                    <p className="font-medium text-[var(--fg-text)]">
                      {quizData?.timeToGoal || "Não definido"}
                    </p>
                  </div>
                  <div>
                    <Label className={`${styles.muted} text-sm`}>Tempo de Treino</Label>
                    <p className="font-medium text-[var(--fg-text)]">
                      {quizData?.workoutTime || "Não definido"}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* BMI Card */}
            {bmi && (
              <Card className={`${styles.card} !shadow-none`}>
                <CardHeader>
                  <CardTitle className={`${styles.sectionTitle} flex items-center gap-3`}>
                    <span className={styles.iconTile}><Calendar className="h-5 w-5" aria-hidden="true" /></span>
                    <span>Índice de Massa Corporal</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-center">
                    <div className={`${styles.metric} mb-2`}>{bmi}</div>
                    <div className={`${styles.muted} text-lg font-medium`}>{bmiCategory?.text}</div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Measurements */}
          <div>
            <Card className={`${styles.card} !shadow-none`}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle className={`${styles.sectionTitle} flex items-center gap-3`}>
                    <span className={styles.iconTile}><Ruler className="h-5 w-5" aria-hidden="true" /></span>
                    <span>Medidas Corporais</span>
                  </CardTitle>
                  <Button variant="outline" size="sm" className={styles.secondaryButton} onClick={() => setIsEditing(!isEditing)}>
                    <Edit className="h-4 w-4 mr-2" />
                    {isEditing ? "Cancelar" : "Editar"}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="height">Altura (cm)</Label>
                    <Input
                      className={styles.field}
                      id="height"
                      value={measurements.height}
                      onChange={(e) => setMeasurements((prev) => ({ ...prev, height: e.target.value }))}
                      placeholder="Ex: 175"
                      disabled={!isEditing}
                    />
                  </div>
                  <div>
                    <Label htmlFor="chest">Peitoral (cm)</Label>
                    <Input
                      className={styles.field}
                      id="chest"
                      value={measurements.chest}
                      onChange={(e) => setMeasurements((prev) => ({ ...prev, chest: e.target.value }))}
                      placeholder="Ex: 95"
                      disabled={!isEditing}
                    />
                  </div>
                  <div>
                    <Label htmlFor="waist">Cintura (cm)</Label>
                    <Input
                      className={styles.field}
                      id="waist"
                      value={measurements.waist}
                      onChange={(e) => setMeasurements((prev) => ({ ...prev, waist: e.target.value }))}
                      placeholder="Ex: 80"
                      disabled={!isEditing}
                    />
                  </div>
                  <div>
                    <Label htmlFor="hip">Quadril (cm)</Label>
                    <Input
                      className={styles.field}
                      id="hip"
                      value={measurements.hip}
                      onChange={(e) => setMeasurements((prev) => ({ ...prev, hip: e.target.value }))}
                      placeholder="Ex: 95"
                      disabled={!isEditing}
                    />
                  </div>
                  <div>
                    <Label htmlFor="arm">Braço (cm)</Label>
                    <Input
                      className={styles.field}
                      id="arm"
                      value={measurements.arm}
                      onChange={(e) => setMeasurements((prev) => ({ ...prev, arm: e.target.value }))}
                      placeholder="Ex: 35"
                      disabled={!isEditing}
                    />
                  </div>
                  <div>
                    <Label htmlFor="thigh">Coxa (cm)</Label>
                    <Input
                      className={styles.field}
                      id="thigh"
                      value={measurements.thigh}
                      onChange={(e) => setMeasurements((prev) => ({ ...prev, thigh: e.target.value }))}
                      placeholder="Ex: 55"
                      disabled={!isEditing}
                    />
                  </div>
                </div>

                {isEditing && (
                  <StyledButton onClick={handleSaveMeasurements} className={`${styles.primaryButton} w-full !shadow-none`}>
                    <Save className="h-4 w-4 mr-2" />
                    Salvar Medidas
                  </StyledButton>
                )}

                <div className="mt-6 p-4 bg-[var(--fg-soft)] border border-[var(--fg-border)] rounded-xl">
                  <h4 className="font-semibold text-[var(--fg-text)] mb-2">💡 Por que adicionar medidas?</h4>
                  <ul className={`${styles.muted} text-sm space-y-1`}>
                    <li>• Acompanhar progresso além do peso</li>
                    <li>• Dietas e treinos mais precisos</li>
                    <li>• Análise corporal detalhada</li>
                  </ul>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Progress Summary */}
        <Card className={`${styles.card} !shadow-none mt-6`}>
          <CardHeader>
            <CardTitle className={`${styles.sectionTitle} flex items-center gap-3`}>
              <span className={styles.iconTile}><Calendar className="h-5 w-5" aria-hidden="true" /></span>
              <span>Resumo do Progresso</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className={`${styles.muted} text-xs mb-4`}>Os indicadores vêm do histórico disponível e podem incluir estimativas legadas do sistema. Sem valor registrado, exibimos “—”.</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="text-center rounded-xl p-3 bg-[var(--fg-soft)] border border-[var(--fg-border)]">
                <div className={`${styles.metric} mb-2`}>{displayProgress(progressData?.consecutiveDays)}</div>
                <div className={`${styles.muted} text-sm`}>Dias Consecutivos</div>
              </div>
              <div className="text-center rounded-xl p-3 bg-[var(--fg-soft)] border border-[var(--fg-border)]">
                <div className={`${styles.metric} mb-2`}>{displayProgress(progressData?.completedWorkouts)}</div>
                <div className={`${styles.muted} text-sm`}>Treinos Completos</div>
              </div>
              <div className="text-center rounded-xl p-3 bg-[var(--fg-soft)] border border-[var(--fg-border)]">
                <div className={`${styles.metric} mb-2`}>{displayProgress(progressData?.dietAdherence, "%")}</div>
                <div className={`${styles.muted} text-sm`}>Aderência à Dieta</div>
              </div>
              <div className="text-center rounded-xl p-3 bg-[var(--fg-soft)] border border-[var(--fg-border)]">
                <div className={`${styles.metric} mb-2`}>
                  {displayProgress(progressData?.weightProgress, " kg", 1)}
                </div>
                <div className={`${styles.muted} text-sm`}>Progresso</div>
              </div>
            </div>
            {(!progressData || (progressData.consecutiveDays === 0 && progressData.completedWorkouts === 0)) && (
              <div className="mt-4 p-4 bg-[var(--fg-accent-soft)] rounded-xl text-center">
                <p className="text-[var(--fg-accent)] font-medium">🎯 Bem-vindo ao seu programa!</p>
                <p className={`${styles.muted} text-sm mt-1`}>
                  Seus dados de progresso serão atualizados conforme você completa treinos e segue sua dieta.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
