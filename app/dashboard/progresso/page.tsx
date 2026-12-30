"use client"

import { useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import * as AlertDialog from "@radix-ui/react-alert-dialog"
import { ArrowLeft, Target, Ruler, Save, TrendingUp, Scale, Camera, ArrowUpRight, CalendarDays, Pencil, Trash2, X, ChevronDown } from "lucide-react"
import { auth, db } from "@/lib/firebase"
import { doc, getDoc } from "firebase/firestore"
import { useAuthState } from "react-firebase-hooks/auth"
import styles from "../premium-pages.module.css"
import { readUserCache } from "@/lib/client-plan-view"
import { emptyMeasurements, formatMeasurementDate, measurementToday, validateMeasurementInput, type MeasurementValues as BodyMeasurements, type MeasurementRecord } from "@/lib/measurement-history"

interface QuizData {
  gender: string
  name: string
  bodyType: string
  goal: string[]
  currentWeight: string
  targetWeight: string
  weightUnit?: string
  timeToGoal: string
  workoutTime: string
  experience: string
}

export default function ProgressoPage() {
  const router = useRouter()
  const [user, authLoading] = useAuthState(auth)
  const [quizData, setQuizData] = useState<QuizData | null>(null)
  const [measurements, setMeasurements] = useState<BodyMeasurements>(() => emptyMeasurements())
  const [measurementHistory, setMeasurementHistory] = useState<MeasurementRecord[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<MeasurementRecord | null>(null)
  const [busy, setBusy] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [loadedUid, setLoadedUid] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const formRef = useRef<HTMLDivElement>(null)
  const editFocus = useRef<HTMLInputElement>(null)
  const sessionEpoch = useRef(0)
  const uid = user?.uid

  // Avoid cross-account information and stale responses during an Auth change.
  useEffect(() => {
    if (authLoading) return
    const epoch = ++sessionEpoch.current
    setLoadedUid(null)
    setQuizData(null)
    setMeasurements(emptyMeasurements())
    setMeasurementHistory([])
    setNextCursor(null)
    setEditingId(null)
    setPendingDelete(null)
    setError("")
    setNotice("")
    setBusy(false)
    setHistoryLoading(false)
    if (!user) return

    const session = user
    const stillCurrent = () => sessionEpoch.current === epoch && auth.currentUser?.uid === session.uid
    const load = async () => {
      setHistoryLoading(true)
      try {
        try {
          const userDoc = await getDoc(doc(db, "users", session.uid))
          if (!stillCurrent()) return
          setQuizData(userDoc.data()?.quizData || readUserCache<QuizData>(localStorage, session.uid, "quizData"))
        } catch {
          if (!stillCurrent()) return
          setQuizData(readUserCache<QuizData>(localStorage, session.uid, "quizData"))
        }
        if (!stillCurrent()) return
        await loadHistory(session, epoch)
      } catch (err) {
        if (stillCurrent()) setError(err instanceof Error ? err.message : "Não foi possível carregar as medidas.")
      } finally {
        if (stillCurrent()) {
          setLoadedUid(session.uid)
          setHistoryLoading(false)
        }
      }
    }
    void load()
    return () => { sessionEpoch.current++ }
  }, [uid, authLoading])

  async function loadHistory(session: NonNullable<typeof user>, epoch: number, cursor?: string) {
    const token = await session.getIdToken()
    const url = cursor ? `/api/measurements?cursor=${encodeURIComponent(cursor)}` : "/api/measurements"
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
    const result = await response.json().catch(() => null)
    if (sessionEpoch.current !== epoch || auth.currentUser?.uid !== session.uid) return
    if (!response.ok || !Array.isArray(result?.records)) throw new Error(result?.error || "Não foi possível carregar as medidas.")
    setMeasurementHistory(prev => cursor ? [...prev, ...result.records.filter((record: MeasurementRecord) => !prev.some(p => p.id === record.id))] : result.records)
    setNextCursor(typeof result.nextCursor === "string" ? result.nextCursor : null)
  }

  const loadMore = async (reset = false) => {
    if (!user || loadedUid !== user.uid || historyLoading || busy || (!reset && !nextCursor)) return
    const epoch = sessionEpoch.current
    setHistoryLoading(true)
    setError("")
    try { await loadHistory(user, epoch, reset ? undefined : nextCursor!) }
    catch (err) {
      if (sessionEpoch.current === epoch && auth.currentUser?.uid === user.uid) setError(err instanceof Error ? err.message : "Não foi possível carregar as medidas.")
    } finally {
      if (sessionEpoch.current === epoch && auth.currentUser?.uid === user.uid) setHistoryLoading(false)
    }
  }

  const changeMeasurement = async (method: "POST" | "PATCH" | "DELETE", body: unknown) => {
    if (!user || loadedUid !== user.uid || auth.currentUser?.uid !== user.uid || busy || historyLoading) return
    const epoch = sessionEpoch.current
    const stillCurrent = () => sessionEpoch.current === epoch && auth.currentUser?.uid === user.uid
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const token = await user.getIdToken()
      if (!stillCurrent()) return
      const response = await fetch("/api/measurements", {
        method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
      })
      const result = await response.json().catch(() => null)
      if (!stillCurrent()) return
      if (!response.ok || !result?.success) throw new Error(result?.error || "Não foi possível atualizar as medidas.")
      if (method === "DELETE") {
        const deletedId = pendingDelete?.id
        setMeasurementHistory(prev => prev.filter(item => item.id !== deletedId))
        setPendingDelete(null)
        if (editingId === deletedId) { setEditingId(null); setMeasurements(emptyMeasurements()) }
      } else {
        const mutation = body as { id: string | null; measurements: BodyMeasurements }
        const updatedId = mutation.id || result.id
        if (typeof updatedId === "string") {
          const updated = { ...mutation.measurements, id: updatedId }
          setMeasurementHistory(prev => [updated, ...prev.filter(item => item.id !== updatedId)].sort((a, b) => b.date.localeCompare(a.date)))
        }
        setEditingId(null)
        setMeasurements(emptyMeasurements())
      }
      setNotice(method === "DELETE" ? "Registro excluído." : method === "PATCH" ? "Registro corrigido." : "Medidas salvas com sucesso.")
      try { await loadHistory(user, epoch) }
      catch {
        if (stillCurrent()) setError("As alterações foram salvas, mas não foi possível atualizar a lista. Toque em Atualizar histórico.")
      }
    } catch (err) {
      if (stillCurrent()) setError(err instanceof Error ? err.message : "Não foi possível atualizar as medidas.")
    } finally { if (stillCurrent()) setBusy(false) }
  }

  const saveMeasurements = async () => {
    const validation = validateMeasurementInput(measurements)
    if (!validation.success) { setError(validation.error); return }
    await changeMeasurement(editingId ? "PATCH" : "POST", { id: editingId, measurements: validation.values })
  }

  const startEdit = (record: MeasurementRecord) => {
    if (busy || historyLoading) return
    const { id, ...values } = record
    setEditingId(id)
    setPendingDelete(null)
    setMeasurements(values)
    setError("")
    setNotice("")
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    editFocus.current?.focus({ preventScroll: true })
  }

  const cancelEdit = () => {
    setEditingId(null)
    setMeasurements(emptyMeasurements())
    setError("")
  }

  const handleMeasurementChange = (field: keyof BodyMeasurements, value: string) => {
    setMeasurements(prev => ({ ...prev, [field]: value }))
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
  const latestWeight = measurementHistory.find(record => record.date && record.weight)
  const registeredWeight = latestWeight?.weight || quizData?.currentWeight || ""
  const quizWeightUnit = quizData?.weightUnit === "lbs" || quizData?.weightUnit === "lb" ? "lb" : "kg"
  const targetWeight = quizData?.targetWeight || ""
  const latestRecord = measurementHistory.find(record => record.date)
  const blockedActions = busy || historyLoading
  const historyColumns: Array<{ key: keyof BodyMeasurements; label: string; unit: string }> = [
    { key: "weight", label: "Peso", unit: "kg" }, { key: "waist", label: "Cintura", unit: "cm" },
    { key: "chest", label: "Peitoral", unit: "cm" }, { key: "leftArm", label: "Braço E", unit: "cm" },
    { key: "rightArm", label: "Braço D", unit: "cm" },
    { key: "leftThigh", label: "Coxa E", unit: "cm" }, { key: "rightThigh", label: "Coxa D", unit: "cm" },
    { key: "hips", label: "Quadril", unit: "cm" }, { key: "neck", label: "Pescoço", unit: "cm" },
    { key: "calf", label: "Panturrilha", unit: "cm" }, { key: "height", label: "Altura", unit: "cm" },
  ]

  if (authLoading || !user || loadedUid !== user.uid) {
    return (
      <div className={styles.page}>
        <main className={styles.container}>
          <div className={styles.empty} role={authLoading || user ? "status" : undefined}>
            {(authLoading || user) ? "Carregando seu progresso…" : <>Entre na sua conta para acompanhar suas medidas.<button type="button" className={styles.primaryButton} onClick={() => router.push("/auth")}>Entrar</button></>}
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
            <div className={styles.row}><span className={styles.iconTile}><Scale size={19} aria-hidden="true" /></span><span className={styles.muted}>{latestWeight ? "Último peso registrado" : "Peso informado no quiz"}</span></div>
            <p className={`${styles.metric} mt-4`}>{registeredWeight || "—"} {registeredWeight && <small className={`${styles.muted} text-base font-medium`}>{latestWeight ? "kg" : quizWeightUnit}</small>}</p>
            {latestWeight && <p className={`${styles.muted} text-xs mt-1`}>{formatMeasurementDate(latestWeight.date)}</p>}
          </section>
          <section className={`${styles.card} p-5 sm:p-6`}>
            <div className={styles.row}><span className={styles.iconTile}><Target size={19} aria-hidden="true" /></span><span className={styles.muted}>Peso da meta</span></div>
            <p className={`${styles.metric} mt-4`}>{targetWeight || "—"} {targetWeight && <small className={`${styles.muted} text-base font-medium`}>{quizWeightUnit}</small>}</p>
          </section>
          <section className={`${styles.card} p-5 sm:p-6`}>
            <div className={styles.row}><span className={styles.iconTile}><CalendarDays size={19} aria-hidden="true" /></span><span className={styles.muted}>Último registro</span></div>
            <p className="mt-4 text-2xl font-semibold tracking-tight">{latestRecord ? formatMeasurementDate(latestRecord.date) : "—"}</p>
            <p className={`${styles.muted} text-xs mt-1`}>{latestRecord ? "Medidas salvas" : "Nenhuma medida registrada"}</p>
          </section>
        </div>
        {error && <div role="alert" className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-300">{error}</div>}
        {notice && <div role="status" className="mb-4 rounded-xl border border-[var(--fg-border)] bg-[var(--fg-surface)] p-4 text-sm text-[var(--fg-accent)]">{notice}</div>}
        <div ref={formRef} className="scroll-mt-24">
        <Card className={`${styles.card} mb-6 py-0 gap-0`}>
          <CardHeader className="p-5 sm:p-6 border-b border-[var(--fg-border)]">
            <CardTitle className={styles.row}><span className={styles.iconTile}><Ruler size={20} aria-hidden="true" /></span><h2 className={styles.sectionTitle}>{editingId ? "Editar registro" : "Registrar medidas"}</h2></CardTitle>
            <p className={`${styles.muted} text-sm mt-2`}>{editingId ? "Corrija somente os campos necessários. Isso atualiza o registro existente." : "Preencha apenas os campos que mediu hoje ou na data informada."}</p>
          </CardHeader>
          <CardContent className="p-5 sm:p-6 space-y-6">
            {fieldGroups.map(group => (
              <section key={group.title}>
                <h3 className={`${styles.subheading} mb-3`}>{group.title}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {group.fields.map(field => (
                    <div key={field.key} className="min-w-0 space-y-2">
                      <Label htmlFor={field.key} className="text-sm font-medium text-[var(--fg-muted)]">{field.label}</Label>
                      <Input ref={field.key === "weight" ? editFocus : undefined} id={field.key} type={field.key === "date" ? "date" : "number"} step={field.key === "date" ? undefined : "any"} min={field.key === "date" ? "1900-01-01" : "0.1"} max={field.key === "date" ? measurementToday() : undefined} disabled={busy} value={measurements[field.key]} onChange={(event) => handleMeasurementChange(field.key, event.target.value)} placeholder={field.placeholder} className={styles.field} />
                    </div>
                  ))}
                </div>
              </section>
            ))}
            {error && !pendingDelete && <p role="alert" className="text-sm text-amber-400">{error}</p>}
            <div className="flex flex-col sm:flex-row justify-end gap-2 border-t border-[var(--fg-border)] pt-5">
              {editingId && <button type="button" onClick={cancelEdit} disabled={busy} className={`${styles.secondaryButton} w-full sm:w-auto`}><X size={17} aria-hidden="true" /> Cancelar edição</button>}
              <button type="button" onClick={saveMeasurements} disabled={blockedActions} className={`${styles.primaryButton} w-full sm:w-auto`}>
                <Save size={18} aria-hidden="true" /> {busy ? "Salvando…" : editingId ? "Salvar correção" : "Salvar medidas"}
              </button>
            </div>
          </CardContent>
        </Card>
        </div>

        <Card className={`${styles.card} mb-6 py-0 gap-0`}>
          <CardHeader className="p-5 sm:p-6 border-b border-[var(--fg-border)]">
            <CardTitle className={styles.row}><span className={styles.iconTile}><TrendingUp size={20} aria-hidden="true" /></span><h2 className={styles.sectionTitle}>Histórico de medidas</h2></CardTitle>
          </CardHeader>
          <CardContent className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <p className={`${styles.muted} text-sm`}>Os registros ajudam a contextualizar suas próximas análises corporais.</p>
              <button type="button" onClick={() => loadMore(true)} disabled={blockedActions} className="text-sm font-medium text-[var(--fg-accent)] hover:underline">Atualizar histórico</button>
            </div>
            {measurementHistory.length > 0 ? (
              <>
                <div className="space-y-3 sm:hidden">
                  {measurementHistory.map(record => (
                    <article key={record.id} className="rounded-xl border border-[var(--fg-border)] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold tabular-nums">{formatMeasurementDate(record.date)}</h3>
                        <div className="flex gap-1">
                          <button type="button" onClick={() => startEdit(record)} disabled={blockedActions} aria-label={`Editar registro de ${formatMeasurementDate(record.date)}`} className="inline-flex items-center justify-center rounded-lg min-h-10 min-w-10 border border-[var(--fg-border)] text-[var(--fg-muted)] hover:text-[var(--fg-accent)]"><Pencil size={16} aria-hidden="true" /></button>
                          <button type="button" onClick={() => setPendingDelete(record)} disabled={blockedActions} aria-label={`Excluir registro de ${formatMeasurementDate(record.date)}`} className="inline-flex items-center justify-center rounded-lg min-h-10 min-w-10 border border-[var(--fg-border)] text-[var(--fg-muted)] hover:text-red-400"><Trash2 size={16} aria-hidden="true" /></button>
                        </div>
                      </div>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 mt-3">
                        {historyColumns.filter(col => record[col.key]).map(col => (
                          <div key={col.key} className="min-w-0"><dt className="text-xs text-[var(--fg-muted)]">{col.label}</dt><dd className="text-sm font-semibold tabular-nums">{record[col.key]} {col.unit}</dd></div>
                        ))}
                      </dl>
                    </article>
                  ))}
                </div>
                <div className="hidden sm:block"><div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Histórico de medidas">
                  <table>
                    <thead><tr><th scope="col">Data</th><th scope="col">Ações</th>{historyColumns.map(col => <th scope="col" key={col.key}>{col.label}</th>)}</tr></thead>
                    <tbody>{measurementHistory.map(record => (
                      <tr key={record.id}>
                        <td>{formatMeasurementDate(record.date)}</td>
                        <td><div className="flex gap-2"><button type="button" disabled={blockedActions} onClick={() => startEdit(record)} className="p-2 rounded-lg border border-[var(--fg-border)] hover:text-[var(--fg-accent)]" aria-label={`Editar registro de ${formatMeasurementDate(record.date)}`}><Pencil size={15} aria-hidden="true" /></button><button type="button" disabled={blockedActions} onClick={() => setPendingDelete(record)} className="p-2 rounded-lg border border-[var(--fg-border)] hover:text-red-400" aria-label={`Excluir registro de ${formatMeasurementDate(record.date)}`}><Trash2 size={15} aria-hidden="true" /></button></div></td>
                        {historyColumns.map(col => <td key={col.key}>{record[col.key] ? `${record[col.key]} ${col.unit}` : "—"}</td>)}
                      </tr>
                    ))}</tbody>
                  </table>
                </div></div>
                {nextCursor && <button type="button" disabled={blockedActions} onClick={() => loadMore()} className={`${styles.secondaryButton} w-full mt-4`}><ChevronDown size={17} aria-hidden="true" /> {historyLoading ? "Carregando…" : "Ver registros anteriores"}</button>}
              </>
            ) : <p className={styles.empty}>{historyLoading ? "Carregando histórico…" : error ? "Histórico indisponível. Tente atualizar." : "Suas medidas aparecerão aqui depois do primeiro registro."}</p>}
            <AlertDialog.Root open={Boolean(pendingDelete)} onOpenChange={open => { if (!open && !busy) { setPendingDelete(null); setError("") } }}>
              {pendingDelete && (
                <AlertDialog.Portal>
                  <AlertDialog.Overlay className="fixed inset-0 z-[90] bg-black/70" />
                  <AlertDialog.Content className="fixed top-1/2 left-1/2 z-[91] w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-2xl border border-border bg-background p-5 text-foreground shadow-xl" onEscapeKeyDown={event => { if (busy) event.preventDefault() }}>
                  <AlertDialog.Title className="text-lg font-semibold">Excluir este registro?</AlertDialog.Title>
                  <AlertDialog.Description className="text-sm text-muted-foreground">As medidas de {formatMeasurementDate(pendingDelete.date)} serão removidas do histórico. Suas outras medições serão preservadas.</AlertDialog.Description>
                  {error && <p role="alert" className="text-sm text-amber-400">{error}</p>}
                  <div className="flex flex-col-reverse gap-2 sm:flex-row">
                    <AlertDialog.Cancel disabled={busy} className="flex flex-1 items-center justify-center rounded-xl border border-border px-4 py-3 text-sm font-semibold hover:bg-muted">Cancelar</AlertDialog.Cancel>
                    <button type="button" disabled={busy} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 font-semibold text-white hover:bg-red-700 disabled:opacity-50" onClick={() => changeMeasurement("DELETE", { id: pendingDelete.id })}><Trash2 size={17} aria-hidden="true" /> {busy ? "Excluindo…" : "Excluir registro"}</button>
                  </div>
                  </AlertDialog.Content>
                </AlertDialog.Portal>
              )}
            </AlertDialog.Root>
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

