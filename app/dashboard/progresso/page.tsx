"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ArrowLeft, Target, Ruler, Save, TrendingUp, Scale, Camera, ArrowUpRight, CalendarDays } from "lucide-react"
import { auth, db } from "@/lib/firebase"
import { collection, addDoc, query, orderBy, limit, getDocs, doc, getDoc } from "firebase/firestore"
import { useAuthState } from "react-firebase-hooks/auth"
import styles from "../premium-pages.module.css"
import { readUserCache } from "@/lib/client-plan-view"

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
}

interface BodyMeasurements {
  weight: string
  height: string
  chest: string
  waist: string
  hips: string
  leftArm: string
  rightArm: string
  leftThigh: string
  rightThigh: string
  neck: string
  calf: string
  date: string
}

interface ProgressData {
  currentWeight: string
  targetWeight: string
}

export default function ProgressoPage() {
  const router = useRouter()
  const [user, authLoading] = useAuthState(auth)
  const [quizData, setQuizData] = useState<QuizData | null>(null)
  const [measurements, setMeasurements] = useState<BodyMeasurements>({
    weight: "",
    height: "",
    chest: "",
    waist: "",
    hips: "",
    leftArm: "",
    rightArm: "",
    leftThigh: "",
    rightThigh: "",
    neck: "",
    calf: "",
    date: new Date().toISOString().split("T")[0],
  })
  const [measurementHistory, setMeasurementHistory] = useState<BodyMeasurements[]>([])
  const [isSaving, setIsSaving] = useState(false)
  const [progress, setProgress] = useState<ProgressData>({
    currentWeight: "",
    targetWeight: "",
  })

  useEffect(() => {
    setQuizData(null)
    setMeasurements({ weight: "", height: "", chest: "", waist: "", hips: "", leftArm: "", rightArm: "", leftThigh: "", rightThigh: "", neck: "", calf: "", date: new Date().toISOString().split("T")[0] })
    setMeasurementHistory([])
    setProgress({ currentWeight: "", targetWeight: "" })
    const loadUserData = async () => {
      if (!user) return

      try {
        // Try Firebase first
        const userDocRef = doc(db, "users", user.uid)
        const userDoc = await getDoc(userDocRef)
        if (auth.currentUser?.uid !== user.uid) return

        if (userDoc.exists()) {
          const userData = userDoc.data()
          if (userData.quizData) {
            setQuizData(userData.quizData)

            // Pre-fill weight and height from quiz data
            setMeasurements((prev) => ({
              ...prev,
              weight: userData.quizData.currentWeight || prev.weight,
              height: userData.quizData.height || prev.height,
            }))

            // Set progress data
            setProgress({
              currentWeight: userData.quizData.currentWeight || "",
              targetWeight: userData.quizData.targetWeight || "",
            })
          }
        } else {
          // Fallback to localStorage
          const parsedData = readUserCache<QuizData>(localStorage, user.uid, "quizData")
          if (parsedData && auth.currentUser?.uid === user.uid) {
            setQuizData(parsedData)
            setMeasurements((prev) => ({
              ...prev,
              weight: parsedData.currentWeight || prev.weight,
              height: parsedData.height || prev.height,
            }))

            // Set progress data
            setProgress({
              currentWeight: parsedData.currentWeight || "",
              targetWeight: parsedData.targetWeight || "",
            })
          }
        }
      } catch (error) {
        console.error("Error loading user data:", error)
        // Fallback to localStorage on error
        const parsedData = readUserCache<QuizData>(localStorage, user.uid, "quizData")
        if (parsedData && auth.currentUser?.uid === user.uid) {
          setQuizData(parsedData)
          setMeasurements((prev) => ({
            ...prev,
            weight: parsedData.currentWeight || prev.weight,
            height: parsedData.height || prev.height,
          }))

          // Set progress data
          setProgress({
            currentWeight: parsedData.currentWeight || "",
            targetWeight: parsedData.targetWeight || "",
          })
        }
      }
    }

    loadUserData()

    if (user) {
      loadMeasurementHistory()
    }
  }, [user])

  const loadMeasurementHistory = async () => {
    if (!user) return

    try {
      const measurementsRef = collection(db, "users", user.uid, "measurements")
      const q = query(measurementsRef, orderBy("date", "desc"), limit(10))
      const querySnapshot = await getDocs(q)
      if (auth.currentUser?.uid !== user.uid) return

      const history: BodyMeasurements[] = []
      querySnapshot.forEach((doc) => {
        history.push(doc.data() as BodyMeasurements)
      })

      setMeasurementHistory(history)

      // Load latest measurements into form
      if (history.length > 0) {
        const latest = history[0]
        setMeasurements({
          ...latest,
          date: new Date().toISOString().split("T")[0],
        })
      }
    } catch (error) {
      console.error("Error loading measurement history:", error)
    }
  }

  const saveMeasurements = async () => {
    if (!user) {
      console.log("[v0] No user logged in")
      alert("Você precisa estar logado para salvar medidas.")
      return
    }

    console.log("[v0] Starting save measurements for user:", user.uid)
    console.log("[v0] Measurements to save:", measurements)

    setIsSaving(true)
    try {
      const measurementsRef = collection(db, "users", user.uid, "measurements")
      console.log("[v0] Collection reference created:", `users/${user.uid}/measurements`)

      await addDoc(measurementsRef, {
        ...measurements,
        timestamp: new Date(),
      })

      if (auth.currentUser?.uid !== user.uid) return
      console.log("[v0] Measurements saved successfully!")

      // Sincronizar o peso atual se foi preenchido
      if (measurements.weight) {
        setProgress((prev) => ({
          ...prev,
          currentWeight: measurements.weight,
        }))
        console.log("[v0] Weight synced:", measurements.weight)
      }

      // Reload history
      await loadMeasurementHistory()

      if (auth.currentUser?.uid === user.uid) alert("Medidas salvas com sucesso!")
    } catch (error: any) {
      console.error("[v0] Error saving measurements:", error)
      console.error("[v0] Error code:", error.code)
      console.error("[v0] Error message:", error.message)
      alert(`Erro ao salvar medidas: ${error.message}`)
    } finally {
      setIsSaving(false)
    }
  }

  const handleMeasurementChange = (field: keyof BodyMeasurements, value: string) => {
    setMeasurements((prev) => ({
      ...prev,
      [field]: value,
    }))

    // Sincronizar peso em tempo real no "Plano de Ação Personalizado"
    if (field === "weight" && value) {
      setProgress((prev) => ({
        ...prev,
        currentWeight: value,
      }))
    }
  }

  // Presentation uses registered measurements only. The quiz body-type label is
  // self-reported; no fixed metabolic or muscle-gain percentages are displayed.
  const fieldGroups: Array<{ title: string; fields: Array<{ key: keyof BodyMeasurements; label: string; step?: string; placeholder?: string }> }> = [
    { title: "Dados gerais", fields: [
      { key: "weight", label: "Peso (kg)", step: "0.1", placeholder: "Ex: 79" },
      { key: "height", label: "Altura (cm)", placeholder: "Ex: 175" },
      { key: "date", label: "Data" },
    ] },
    { title: "Tronco", fields: [
      { key: "chest", label: "Peitoral (cm)", step: "0.1", placeholder: "Ex: 95,5" },
      { key: "waist", label: "Cintura (cm)", step: "0.1", placeholder: "Ex: 80" },
      { key: "hips", label: "Quadril (cm)", step: "0.1", placeholder: "Ex: 95" },
      { key: "neck", label: "Pescoço (cm)", placeholder: "Ex: 38" },
    ] },
    { title: "Braços e pernas", fields: [
      { key: "leftArm", label: "Braço esquerdo (cm)", step: "0.1", placeholder: "Ex: 35,5" },
      { key: "rightArm", label: "Braço direito (cm)", step: "0.1", placeholder: "Ex: 35,5" },
      { key: "leftThigh", label: "Coxa esquerda (cm)", step: "0.1", placeholder: "Ex: 55" },
      { key: "rightThigh", label: "Coxa direita (cm)", step: "0.1", placeholder: "Ex: 55" },
      { key: "calf", label: "Panturrilha (cm)", step: "0.1", placeholder: "Ex: 38" },
    ] },
  ]
  const biotypes: Record<string, string> = { ectomorfo: "Ectomorfo", mesomorfo: "Mesomorfo", endomorfo: "Endomorfo" }
  const registeredBiotype = biotypes[quizData?.bodyType?.toLowerCase() || ""]
  const registeredWeight = progress.currentWeight || ""
  const targetWeight = progress.targetWeight || ""
  const historyColumns: Array<{ key: keyof BodyMeasurements; label: string; unit: string }> = [
    { key: "weight", label: "Peso", unit: "kg" }, { key: "waist", label: "Cintura", unit: "cm" },
    { key: "chest", label: "Peitoral", unit: "cm" }, { key: "leftArm", label: "Braço E", unit: "cm" },
    { key: "leftThigh", label: "Coxa E", unit: "cm" }, { key: "neck", label: "Pescoço", unit: "cm" },
    { key: "calf", label: "Panturrilha", unit: "cm" },
  ]

  if (authLoading || !user) {
    return (
      <div className={styles.page}>
        <main className={styles.container}>
          <div className={styles.empty} role={authLoading ? "status" : undefined}>
            {authLoading ? "Carregando seu progresso…" : <>Entre na sua conta para acompanhar suas medidas.<button type="button" className={styles.primaryButton} onClick={() => router.push("/auth")}>Entrar</button></>}
          </div>
        </main>
      </div>
    )
  }
  return (
    <div className={styles.page}>
      <main className={styles.container}>
        <button type="button" onClick={() => router.back()} className={styles.backButton}>
          <ArrowLeft size={17} aria-hidden="true" /> Voltar
        </button>
        <header className={styles.header}>
          <div className={styles.headerTitle}>
            <h1>Seu progresso</h1>
            <p>Acompanhe as medidas registradas e sua evolução ao longo do tempo.</p>
          </div>
          <div className={styles.headerActions}>
            <button type="button" className={styles.secondaryButton} onClick={() => router.push("/dashboard/analise-corporal")}>
              <Camera size={18} aria-hidden="true" /> Análise corporal
            </button>
          </div>
        </header>
        <div className={`${styles.grid} mb-6`}>
          <section className={`${styles.card} p-5 sm:p-6`}>
            <div className={styles.row}><span className={styles.iconTile}><Scale size={19} aria-hidden="true" /></span><span className={styles.muted}>Peso atual informado</span></div>
            <p className={`${styles.metric} mt-4`}>{registeredWeight || "—"} {registeredWeight && <small className={`${styles.muted} text-base font-medium`}>kg</small>}</p>
          </section>
          <section className={`${styles.card} p-5 sm:p-6`}>
            <div className={styles.row}><span className={styles.iconTile}><Target size={19} aria-hidden="true" /></span><span className={styles.muted}>Peso da meta</span></div>
            <p className={`${styles.metric} mt-4`}>{targetWeight || "—"} {targetWeight && <small className={`${styles.muted} text-base font-medium`}>kg</small>}</p>
          </section>
          <section className={`${styles.card} p-5 sm:p-6`}>
            <div className={styles.row}><span className={styles.iconTile}><CalendarDays size={19} aria-hidden="true" /></span><span className={styles.muted}>Último registro</span></div>
            <p className="mt-4 text-2xl font-semibold tracking-tight">{measurementHistory[0]?.date ? new Date(measurementHistory[0].date).toLocaleDateString("pt-BR") : "—"}</p>
            <p className={`${styles.muted} text-xs mt-1`}>{measurementHistory.length ? "Medidas salvas" : "Nenhuma medida registrada"}</p>
          </section>
        </div>
        <Card className={`${styles.card} mb-6 py-0 gap-0`}>
          <CardHeader className="p-5 sm:p-6 border-b border-[var(--fg-border)]">
            <CardTitle className={styles.row}><span className={styles.iconTile}><Ruler size={20} aria-hidden="true" /></span><h2 className={styles.sectionTitle}>Registrar medidas</h2></CardTitle>
            <p className={`${styles.muted} text-sm mt-2`}>Atualize apenas os campos que você mediu.</p>
          </CardHeader>
          <CardContent className="p-5 sm:p-6 space-y-6">
            {fieldGroups.map(group => (
              <section key={group.title}>
                <h3 className={`${styles.subheading} mb-3`}>{group.title}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {group.fields.map(field => (
                    <div key={field.key} className="min-w-0 space-y-2">
                      <Label htmlFor={field.key} className="text-sm font-medium text-[var(--fg-muted)]">{field.label}</Label>
                      <Input id={field.key} type={field.key === "date" ? "date" : "number"} step={field.step} value={measurements[field.key]} onChange={(event) => handleMeasurementChange(field.key, event.target.value)} placeholder={field.placeholder} className={styles.field} />
                    </div>
                  ))}
                </div>
              </section>
            ))}
            <div className="flex justify-end border-t border-[var(--fg-border)] pt-5">
              <button type="button" onClick={saveMeasurements} disabled={isSaving} className={`${styles.primaryButton} w-full sm:w-auto`}>
                <Save size={18} aria-hidden="true" /> {isSaving ? "Salvando…" : "Salvar medidas"}
              </button>
            </div>
          </CardContent>
        </Card>

        <Card className={`${styles.card} mb-6 py-0 gap-0`}>
          <CardHeader className="p-5 sm:p-6 border-b border-[var(--fg-border)]">
            <CardTitle className={styles.row}><span className={styles.iconTile}><TrendingUp size={20} aria-hidden="true" /></span><h2 className={styles.sectionTitle}>Histórico de medidas</h2></CardTitle>
          </CardHeader>
          <CardContent className="p-5 sm:p-6">
            {measurementHistory.length > 0 ? (
              <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Histórico de medidas">
                <table>
                  <thead><tr><th scope="col">Data</th>{historyColumns.map(col => <th scope="col" key={col.key}>{col.label}</th>)}</tr></thead>
                  <tbody>{measurementHistory.map((measurement, index) => (
                    <tr key={index}><td>{new Date(measurement.date).toLocaleDateString("pt-BR")}</td>{historyColumns.map(col => <td key={col.key}>{measurement[col.key] ? `${measurement[col.key]} ${col.unit}` : "—"}</td>)}</tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className={styles.empty}>Suas medidas aparecerão aqui depois do primeiro registro.</p>}
          </CardContent>
        </Card>

        <section className={`${styles.card} p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
          <div className="min-w-0">
            <h2 className={styles.sectionTitle}>Acompanhe também pelas fotos</h2>
            <p className={`${styles.muted} text-sm mt-2`}>Compare suas análises corporais e consulte o feedback personalizado.</p>
            {registeredBiotype && <p className={`${styles.muted} text-xs mt-2`}>Biotipo informado no quiz: {registeredBiotype}</p>}
          </div>
          <button type="button" className={styles.secondaryButton} onClick={() => router.push("/dashboard/analise-corporal")}>
            Ver análise corporal <ArrowUpRight size={17} aria-hidden="true" />
          </button>
        </section>
      </main>
    </div>
  )
}
