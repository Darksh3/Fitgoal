"use client"

import { useEffect, useState, useRef } from "react"
import { useRouter } from "next/navigation"
import { useAuthState } from "react-firebase-hooks/auth"
import { auth, db } from "@/lib/firebaseClient"
import { countWorkoutExercises, workoutExerciseKind, parseTreadmillMinutes } from "@/lib/plan-optimization-rules"
import { writeUserCache } from "@/lib/client-plan-view"
import { doc, getDoc, updateDoc } from "firebase/firestore"
import ProtectedRoute from "@/components/protected-route"
import { Dumbbell, Calendar, Lightbulb, Target, RefreshCw, Download, AlertCircle, ArrowLeft } from "lucide-react"
import React from "react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import styles from "../premium-pages.module.css"
import ExerciseVideo from "@/components/exercise-video"
import { renderWorkoutPDF } from "@/lib/premium-plan-pdf"
import { WorkoutWeekPanel, ExerciseCheck, useWorkoutWeek, useDailyChecks, checkedExercises } from "@/components/fitgoal-weekly-workout"
import { todayWorkout, exerciseCheckKey } from "@/lib/workout-week"
import { LoadProgressControl, WorkoutLoadPanel, useLoadProgress } from "@/components/fitgoal-load-progress"

interface Exercise {
  name: string
  sets: string
  reps: string
  rest: string
  description: string
}

interface WorkoutDay {
  day: string
  title: string
  focus: string
  duration: string
  exercises: Exercise[]
}

interface WorkoutPlan {
  days: WorkoutDay[]
  weeklySchedule: string
  tips: string[]
}

interface UserData {
  name?: string
  workoutPlan?: WorkoutPlan
  quizData?: any
}

function ExerciseSubstituteButton({
  exercise,
  dayIndex,
  exerciseIndex,
  onSubstitute,
  userId,
  userPreferences,
}: {
  exercise: Exercise
  dayIndex: number
  exerciseIndex: number
  onSubstitute: (dayIndex: number, exerciseIndex: number, exercise: Exercise) => Promise<void>
  userId: string
  userPreferences?: any
}) {
  const [isSubstituting, setIsSubstituting] = React.useState(false)

  const handleSubstitute = async () => {
    setIsSubstituting(true)
    try {
      if (!userId || dayIndex === undefined || exerciseIndex === undefined) {
        throw new Error("Missing required parameters: userId, dayIndex, or exerciseIndex")
      }

      const session = auth.currentUser
      if (!session || session.uid !== userId) throw new Error("Sessão inválida")

      const res = await fetch("/api/substitute-exercise", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await session.getIdToken()}` },
        body: JSON.stringify({
          userId,
          dayIndex,
          exerciseIndex,
          currentExercise: exercise,
          userPreferences: userPreferences || {},
        }),
      })

      if (!res.ok) {
        const errorText = await res.text()
        console.error("[v0] substitute-exercise 400 body:", errorText)
        throw new Error(`substitute-exercise failed: ${res.status} - ${errorText}`)
      }

      const data = await res.json()
      const newExercise: Exercise = data?.substitution || data?.newExercise

      if (!newExercise?.name || !newExercise?.sets || !newExercise?.reps || !newExercise?.rest || !newExercise?.description) {
        throw new Error("API did not return a valid substitution")
      }

      if (workoutExerciseKind(exercise) !== workoutExerciseKind(newExercise)) {
        throw new Error("A substituição deve preservar a categoria (musculação, core ou esteira).")
      }
      await onSubstitute(dayIndex, exerciseIndex, newExercise)
    } catch (err) {
      console.error("[TREINO] Substitute error:", err)
      alert("Não foi possível substituir o exercício. Tente novamente.")
    } finally {
      setIsSubstituting(false)
    }
  }

  return (
    <button
      onClick={handleSubstitute}
      disabled={isSubstituting}
      type="button"
      className={`${styles.secondaryButton} shrink-0 !min-h-[36px] !px-3 !py-1.5 !text-xs`}
    >
      {isSubstituting ? <RefreshCw className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
      {isSubstituting ? "Substituindo..." : "Substituir"}
    </button>
  )
}

const debugDataFlow = (stage: string, data: any) => {
  const timestamp = new Date().toISOString()
  const logEntry = {
    timestamp,
    stage,
    trainingFrequency: data?.trainingDaysPerWeek || data?.weeklySchedule || "not found",
    exerciseCount:
      data?.days?.reduce((total: number, day: any) => total + (day.exercises?.length || 0), 0) || "not found",
    totalDays: data?.days?.length || "not found",
  }

  console.log(`[DATA_FLOW] ${stage}:`, logEntry)

  if (typeof window !== "undefined") {
    const debugHistory = JSON.parse(sessionStorage.getItem("debugHistory") || "[]")
    debugHistory.push(logEntry)
    sessionStorage.setItem("debugHistory", JSON.stringify(debugHistory))
  }
}

export default function TreinoPage() {
  const [user, loading] = useAuthState(auth)
  const [userData, setUserData] = useState<UserData | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadedUid, setLoadedUid] = useState<string | null>(null)
  const [actualTrainingFrequency, setActualTrainingFrequency] = useState<string>("")
  const generationInFlight = useRef(new Set<string>())
  const [isRegenerating, setIsRegenerating] = useState(false)
  const router = useRouter()
  const week = useWorkoutWeek(user?.uid)
  const checks = useDailyChecks(user?.uid, week.date.key)
  const loadProgress = useLoadProgress(user?.uid, week.date.key)

  // Helper para obter trainingDaysPerWeek com fallback seguro
  const getTrainingDaysPerWeek = (quizData: any): number => {
    // Priority 1: Use trainingDaysPerWeek if it's a valid number > 0
    if (quizData?.trainingDaysPerWeek && quizData.trainingDaysPerWeek > 0) {
      return quizData.trainingDaysPerWeek
    }
    // Priority 2: Parse from trainingDays string
    if (quizData?.trainingDays) {
      const parsed = Number.parseInt(quizData.trainingDays)
      if (parsed > 0) return parsed
    }
    // Priority 3: Default to 5
    return 5
  }

  // O documento consultado é identificado pelo UID autenticado. E-mail vazio
  // (sessão anônima convertida em conta) não prova que os dados são de outra pessoa.
  // Nunca acione uma exclusão no servidor apenas por uma comparação de e-mails/nomes.
  const syncUserData = (firestoreData: UserData, uid: string) => {
    if (typeof window !== "undefined" && firestoreData.quizData) {
      writeUserCache(localStorage, uid, "quizData", { ...firestoreData.quizData, uid })
    }
    return firestoreData
  }

  const generatePlans = async () => {
    if (!user || auth?.currentUser?.uid !== user.uid || generationInFlight.current.has(user.uid)) return
    const uid = user.uid
    generationInFlight.current.add(uid)

    try {
      setIsRegenerating(true)
      console.log("[DASHBOARD] Calling generate-plans-on-demand API...")

      const token = await user.getIdToken()
      if (auth?.currentUser?.uid !== uid) return
      const response = await fetch("/api/generate-plans-on-demand", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId: user.uid,
          forceRegenerate: true,
          scope: "workout",
        }),
      })

      const result = await response.json().catch(() => null)
      if (auth?.currentUser?.uid !== user.uid) return
      if (response.status === 409 && result?.code === "GENERATION_IN_PROGRESS") {
        alert("Já existe uma geração em andamento. Aguarde e atualize a página.")
      } else if ((response.ok && result?.success) || result?.plansStatus?.workout === "saved") {
        window.location.reload()
      } else {
        alert(result?.plansStatus?.workout === "preserved"
          ? "Não foi possível validar o novo treino. Seu treino anterior foi preservado."
          : result?.error || "Não foi possível gerar o treino agora. Tente novamente.")
        console.error("[TREINO] Failed to generate plans:", response.status)
      }
    } catch (error) {
      console.error("[DASHBOARD] Erro ao gerar planos:", error)
      alert("Não foi possível concluir a solicitação. Atualize a página antes de tentar novamente.")
    } finally {
      generationInFlight.current.delete(uid)
      if (auth?.currentUser?.uid === uid) setIsRegenerating(false)
    }
  }

  const handleExerciseSubstitution = async (dayIndex: number, exerciseIndex: number, newExercise: Exercise) => {
    if (!userData?.workoutPlan || !user || auth.currentUser?.uid !== user.uid) return
    if (!userData.workoutPlan.days[dayIndex]?.exercises[exerciseIndex]) return

    const updatedWorkoutPlan = {
      ...userData.workoutPlan,
      days: userData.workoutPlan.days.map((day, index) => index === dayIndex ? {
        ...day, exercises: day.exercises.map((exercise, i) => i === exerciseIndex ? newExercise : exercise),
      } : day),
    }

    // Persist both plan mirrors before displaying an unconfirmed client edit.
    try {
      const userDocRef = doc(db, "users", user.uid)
      await updateDoc(userDocRef, {
        workoutPlan: updatedWorkoutPlan,
        "plans.workoutPlan": updatedWorkoutPlan,
        updatedAt: new Date().toISOString(),
      })
      if (auth.currentUser?.uid === user.uid) setUserData({ ...userData, workoutPlan: updatedWorkoutPlan })
    } catch (error) {
      console.error("[TREINO] Error saving exercise substitution:", error)
      throw new Error("Não foi possível salvar a substituição.")
    }
  }

  const downloadWorkoutPDF = async () => {
    if (!userData?.workoutPlan || !user || loadedUid !== user.uid || auth?.currentUser?.uid !== user.uid) return
    try {
      const { jsPDF } = await import("jspdf")
      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true })
      renderWorkoutPDF(pdf, {
        plan: userData.workoutPlan, name: userData.name || user.displayName,
        goal: userData.quizData?.goal, week: week.week,
      })
      pdf.save(`plano-treino-${new Date().toLocaleDateString("pt-BR").replace(/\//g, "-")}.pdf`)
    } catch {
      alert("Não foi possível gerar o PDF. Tente novamente.")
    }
  }

  useEffect(() => {
    if (loading) return
    let cancelled = false
    setUserData(null)
    setLoadedUid(null)
    setActualTrainingFrequency("")
    setIsLoading(true)
    if (!user) {
      setIsLoading(false)
      return
    }

    const uid = user.uid
    const stillCurrent = () => !cancelled && auth.currentUser?.uid === uid
    const fetchUserData = async () => {
      try {
        const [leadsDoc, userDoc] = await Promise.all([
          getDoc(doc(db, "leads", uid)),
          getDoc(doc(db, "users", uid)),
        ])
        if (!stillCurrent()) return
        const leadData = leadsDoc.exists() ? leadsDoc.data() : null
        const storedData = userDoc.exists() ? userDoc.data() : null
        const data: UserData = {}
        data.name = storedData?.name || leadData?.name || user.displayName || undefined
        data.quizData = storedData?.quizData || leadData?.quizData || leadData || undefined
        const directPlan = storedData?.workoutPlan
        const nestedPlan = storedData?.plans?.workoutPlan
        if (Array.isArray(directPlan?.days) && directPlan.days.length) data.workoutPlan = directPlan
        else if (Array.isArray(nestedPlan?.days) && nestedPlan.days.length) data.workoutPlan = nestedPlan
        syncUserData(data, uid)
        setUserData(data)
        setActualTrainingFrequency(`${data.workoutPlan?.days?.length || 0}x por semana`)
      } catch (error) {
        console.error("[TREINO] Erro ao buscar dados:", error)
      } finally {
        if (stillCurrent()) {
          setLoadedUid(uid)
          setIsLoading(false)
        }
      }
    }
    fetchUserData()
    return () => { cancelled = true }
  }, [user, loading])

  if (loading || isLoading || (user && loadedUid !== user.uid)) {
    return (
      <ProtectedRoute>
        <main className={styles.page}>
          <div className={styles.container}>
            <div className={styles.empty} role="status">
              <RefreshCw className="h-7 w-7 animate-spin text-[var(--fg-accent)]" aria-hidden="true" />
              <p>Carregando seu plano de treino...</p>
            </div>
          </div>
        </main>
      </ProtectedRoute>
    )
  }

  if (!user) return <ProtectedRoute><div /></ProtectedRoute>

  const workoutPlan = userData?.workoutPlan

  if (!workoutPlan || !workoutPlan.days || workoutPlan.days.length === 0) {
    return (
      <ProtectedRoute>
        <main className={styles.page}>
          <div className={styles.container}>
            <button type="button" className={styles.backButton} onClick={() => window.history.back()}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar
            </button>
            <div className={styles.empty}>
              <span className={styles.iconTile}><Dumbbell className="h-6 w-6" aria-hidden="true" /></span>
              <h2 className={styles.sectionTitle}>Plano de treino não encontrado</h2>
              <p className={styles.muted}>Parece que você ainda não tem um plano de treino personalizado.</p>
              {userData?.quizData ? (
                <button type="button" onClick={generatePlans} disabled={isRegenerating} className={styles.primaryButton}>
                  {isRegenerating && <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {isRegenerating ? "Gerando planos..." : "Tentar gerar os planos novamente"}
                </button>
              ) : (
                <button type="button" onClick={() => router.push("/quiz")} className={styles.primaryButton}>
                  Fazer quiz gratuito
                </button>
              )}
            </div>
          </div>
        </main>
      </ProtectedRoute>
    )
  }

  const today = week.ready ? todayWorkout(workoutPlan.days, week.week, week.date.day) : {status: "unconfigured" as const}
  const todayIndex = today.status === "training" ? today.option.index : -1
  const renderDay = (day: WorkoutDay, dayIndex: number, isToday = false) => (
    <AccordionItem
                  key={dayIndex}
                  value={`day-${dayIndex}`}
                  className={`${styles.card} !p-0 overflow-hidden`}
                >
                  <AccordionTrigger className="px-4 sm:px-6 py-5 gap-3 hover:no-underline hover:bg-[var(--fg-soft)] transition-colors [&>svg]:shrink-0 [&>svg]:text-[var(--fg-muted)]">
                    <div className="flex items-center gap-3 text-left min-w-0 w-full">
                      <span className={styles.iconTile}><Dumbbell className="h-5 w-5" aria-hidden="true" /></span>
                      <div className="flex-1 min-w-0">
                        <h3 className="text-base sm:text-lg font-bold tracking-tight text-[var(--fg-text)] break-words">
                          {day.title || day.day} - {day.focus}
                        </h3>
                        {isToday && today.status === "training" && checks.ready && <p className="text-xs text-[var(--fg-accent)] mt-1">{checkedExercises(today.option, checks.keys)}/{(day.exercises || []).length} concluídos</p>}
                        <p className={`${styles.muted} text-xs sm:text-sm leading-relaxed mt-1`}>
                          {(() => {
                            const counts = countWorkoutExercises(day.exercises ?? [])
                            const times = (day.exercises ?? []).filter(e => workoutExerciseKind(e) === "treadmill").map(e => parseTreadmillMinutes(e.reps))
                            const minutes = times.every(n => n !== null) ? times.reduce((sum: number, n) => sum + (n ?? 0), 0) : null
                            return [`${counts.principal} exercícios principais`, counts.core ? `${counts.core} ${counts.core===1?"abdominal":"abdominais"}` : null, counts.treadmill ? (minutes === null ? "esteira (tempo à parte)" : `esteira (+${minutes} min)`) : null].filter(Boolean).join(" + ")
                          })()}
                        </p>
                      </div>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="px-3 sm:px-6 pb-5 pt-1">
                    <div className="space-y-3">
                      <WorkoutLoadPanel key={`${user.uid}:${dayIndex}:${week.date.key}`} exercises={(day.exercises ?? []).filter(e=>workoutExerciseKind(e)!=="treadmill")} loads={loadProgress} today={week.date.key} />
                      {day.exercises && day.exercises.length > 0 ? (
                        day.exercises.map((exercise, exerciseIndex) => (
                          <article
                            key={exerciseIndex}
                            className="rounded-2xl p-4 bg-[var(--fg-soft)] border border-[var(--fg-border)]"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                              <div className="flex-1 min-w-[140px]">
                                {workoutExerciseKind(exercise) !== "principal" && (
                                  <p className={`${styles.badge} mb-1`}>
                                    {workoutExerciseKind(exercise) === "treadmill" ? "Esteira · tempo à parte" : "Core / abdominal"}
                                  </p>
                                )}
                                <h4 className="font-bold text-base sm:text-lg text-[var(--fg-text)] break-words">
                                  {exercise.name}
                                </h4>
                                <ExerciseVideo key={exercise.name} name={exercise.name} description={exercise.description} />
                              </div>
                              {isToday && today.status === "training" && (
                                <ExerciseCheck name={exercise.name} checked={checks.keys.includes(exerciseCheckKey(today.option.key, exercise, exerciseIndex))} disabled={!checks.ready || checks.saving} onChange={checked=>checks.toggle(exerciseCheckKey(today.option.key, exercise, exerciseIndex),checked)} />
                              )}
                              <ExerciseSubstituteButton
                                exercise={exercise}
                                dayIndex={dayIndex}
                                exerciseIndex={exerciseIndex}
                                onSubstitute={handleExerciseSubstitution}
                                userId={user?.uid || ""}
                                userPreferences={userData?.quizData}
                              />
                            </div>
                            <dl className="grid grid-cols-3 rounded-xl border border-[var(--fg-border)] bg-[var(--fg-surface)] mb-3 divide-x divide-[var(--fg-border)]">
                              <div className="min-w-0 px-2.5 sm:px-4 py-3">
                                <dt className={`${styles.muted} text-[11px] sm:text-xs leading-tight`}>{workoutExerciseKind(exercise)==="treadmill"?"Blocos":"Séries"}</dt>
                                <dd className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[var(--fg-text)] break-words">{exercise.sets}</dd>
                              </div>
                              <div className="min-w-0 px-2.5 sm:px-4 py-3">
                                <dt className={`${styles.muted} text-[11px] sm:text-xs leading-tight`}>{workoutExerciseKind(exercise)==="treadmill"?"Tempo adicional":"Repetições / tempo"}</dt>
                                <dd className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[var(--fg-text)] break-words">{exercise.reps}</dd>
                              </div>
                              <div className="min-w-0 px-2.5 sm:px-4 py-3">
                                <dt className={`${styles.muted} text-[11px] sm:text-xs leading-tight`}>Descanso</dt>
                                <dd className="mt-1 text-sm sm:text-base font-bold tabular-nums text-[var(--fg-text)] break-words">{exercise.rest}</dd>
                              </div>
                            </dl>
                            <p className={`${styles.muted} text-sm leading-relaxed break-words`}>{exercise.description}</p>
                          </article>
                        ))
                      ) : (
                        <p className={`${styles.muted} text-sm text-center py-5`}>Nenhum exercício especificado para este dia.</p>
                      )}
                    </div>
                  </AccordionContent>
                </AccordionItem>
  )

  return (
    <ProtectedRoute>
      <main className={styles.page}>
        <div className={styles.container}>
          <button type="button" onClick={() => window.history.back()} className={styles.backButton}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar
          </button>
          <header className={styles.header}>
            <div className="min-w-0">
              <h1 className={styles.headerTitle}>Seu plano de treino</h1>
              <p className={styles.muted}>Plano personalizado para atingir seus objetivos</p>
            </div>
            <div className={styles.headerActions}>
              <button type="button" onClick={downloadWorkoutPDF} className={styles.secondaryButton}>
                <Download className="h-4 w-4" aria-hidden="true" /> Baixar PDF
              </button>
            </div>
          </header>

          {workoutPlan?.days?.length !== (userData as any)?.quizData?.trainingDaysPerWeek && (
            <div className={`!hidden mb-6 ${styles.warning}`}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 flex-shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 className="font-semibold text-sm mb-1">Discrepância detectada</h3>
                    <p className="text-xs">
                      Seu plano tem {workoutPlan?.days?.length || 0} dias, mas você selecionou{" "}
                      {getTrainingDaysPerWeek((userData as any)?.quizData)} dias no quiz.
                    </p>
                  </div>
                </div>
                <button type="button" onClick={generatePlans} disabled={isRegenerating} className={styles.secondaryButton}>
                  {isRegenerating ? "Regenerando..." : "Regenerar plano"}
                </button>
              </div>
            </div>
          )}

          <section className="space-y-4 mb-8" aria-labelledby="workout-days">
            <h2 id="workout-days" className={styles.sectionTitle}>Minha rotina</h2>
            <LoadProgressControl loads={loadProgress} />
            <WorkoutWeekPanel key={user.uid} uid={user.uid} days={workoutPlan.days} week={week.week} weekday={week.date.day} ready={week.ready} error={week.error} editable />
            {todayIndex >= 0 && (
              <div>
                <Accordion key={`${week.date.key}-${todayIndex}`} type="multiple" defaultValue={[`day-${todayIndex}`]} className="space-y-3">
                  {renderDay(workoutPlan.days[todayIndex], todayIndex, true)}
                </Accordion>
                {checks.error && <p role="alert" className={`${styles.muted} mt-2 text-sm`}>{checks.error}</p>}
              </div>
            )}
            <details className={`${styles.card} p-4 sm:p-5`}>
              <summary className="cursor-pointer font-semibold text-[var(--fg-text)]">{todayIndex >= 0 ? "Ver outras fichas de treino" : "Ver ficha completa"} <span className="text-xs font-normal text-[var(--fg-muted)]">· {workoutPlan.days.length - (todayIndex >= 0 ? 1 : 0)} fichas</span></summary>
              <Accordion type="multiple" className="space-y-3 mt-4">
                {workoutPlan.days.map((day,index)=>index!==todayIndex ? renderDay(day,index) : null)}
              </Accordion>
            </details>
          </section>

          <details className={`${styles.card} p-4 sm:p-5 mb-6`}>
            <summary className="cursor-pointer font-semibold">Detalhes da programação</summary>
            <div className="mt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <section className={`${styles.card} p-5 sm:p-6`} aria-label="Programação semanal">
              <div className="flex items-center gap-4">
                <span className={styles.iconTile}><Calendar className="h-5 w-5" aria-hidden="true" /></span>
                <div className="min-w-0">
                  <p className={`${styles.muted} text-sm font-medium`}>Programação semanal</p>
                  <p className={styles.metric}>{actualTrainingFrequency}</p>
                  {process.env.NODE_ENV === "development" && (
                    <p className={`${styles.muted} text-xs`}>
                      Quiz: {(userData as any)?.quizData?.trainingDaysPerWeek || "N/A"} | Plan:{" "}
                      {workoutPlan?.days?.length || "N/A"} dias
                      <br />
                      User: {(userData as any)?.quizData?.name || "N/A"}
                      {workoutPlan?.days?.length !== (userData as any)?.quizData?.trainingDaysPerWeek && (
                        <span className="text-amber-600 dark:text-amber-400"> (Discrepância detectada)</span>
                      )}
                    </p>
                  )}
                </div>
              </div>
            </section>
            <section className={`${styles.card} p-5 sm:p-6`} aria-label="Tempo de treino">
              <div className="flex items-center gap-4">
                <span className={styles.iconTile}><Target className="h-5 w-5" aria-hidden="true" /></span>
                <div className="min-w-0">
                  <p className={`${styles.muted} text-sm font-medium`}>Tempo de musculação</p>
                  <p className={styles.metric}>{workoutPlan.days[0]?.duration || "Não especificado"}</p>
                  <p className={`${styles.muted} text-xs`}>Esteira à parte</p>
                </div>
              </div>
            </section>
          </div>

            </div>
          </details>

          {workoutPlan.tips && workoutPlan.tips.length > 0 && (
            <section className={`${styles.card} p-5 sm:p-6`} aria-labelledby="training-tips">
              <div className="flex items-center gap-3 mb-4">
                <span className={styles.iconTile}><Lightbulb className="h-5 w-5" aria-hidden="true" /></span>
                <h2 id="training-tips" className={styles.sectionTitle}>Dicas de treino</h2>
              </div>
              <ul className="space-y-3">
                {workoutPlan.tips.map((tip, index) => (
                  <li key={index} className="flex items-start gap-3">
                    <span className="mt-2.5 w-1.5 h-1.5 rounded-full shrink-0 bg-[var(--fg-accent)]" aria-hidden="true" />
                    <span className={`${styles.muted} text-sm leading-relaxed break-words`}>{tip}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Disclaimer Footer */}
          <footer className="mt-10 pt-6 border-t border-[var(--fg-border)]">
            <p className={`${styles.muted} text-xs leading-relaxed max-w-3xl`}>
              <strong>Aviso:</strong> Este plano é informativo e educativo, não substitui acompanhamento médico, nutricional ou de um profissional de saúde. Antes de iniciar qualquer dieta ou treino, consulte um profissional habilitado.
            </p>
          </footer>
        </div>
      </main>
    </ProtectedRoute>
  )
}

