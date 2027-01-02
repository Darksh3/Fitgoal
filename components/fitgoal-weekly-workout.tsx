"use client"

import { useEffect, useState } from "react"
import { doc, onSnapshot, runTransaction } from "firebase/firestore"
import { auth, db } from "@/lib/firebaseClient"
import { CalendarDays, Check, ChevronDown, Dumbbell, Settings2 } from "lucide-react"
import { WEEKDAYS, assignWeekSlot, emptyWeek, exerciseCheckKey, localDay, todayWorkout, validWeek, workoutDayOptions, workoutQuizWeekMismatch, type WorkoutDayView, type WeekSlots } from "@/lib/workout-week"
import styles from "./fitgoal-daily.module.css"
import { preloadExercisePosters } from "@/lib/exercise-poster-client"

const planDays = (data: any): WorkoutDayView[] => {
  const plan = [data?.workoutPlan,data?.plans?.workoutPlan].find(p => Array.isArray(p?.days) && p.days.length)
  return plan?.days ?? []
}

export function useWorkoutWeek(uid: string | null | undefined) {
  const [snapshot, setSnapshot] = useState<{uid: string; days: WorkoutDayView[]; week: unknown; quizWeekMismatch: boolean} | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [date, setDate] = useState(() => localDay())
  useEffect(() => {
    const refresh = () => setDate(old => { const next = localDay(); return old.key === next.key ? old : next })
    refresh()
    const timer = setInterval(refresh, 30_000)
    window.addEventListener("focus", refresh)
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh) }
  }, [])
  useEffect(() => {
    setSnapshot(null)
    setReadError(null)
    if (!uid || auth.currentUser?.uid !== uid) return
    return onSnapshot(doc(db,"users",uid), snap => {
      if (auth.currentUser?.uid !== uid) return
      const data = snap.data()
      const days=planDays(data)
      const planned=todayWorkout(days,data?.workoutWeekV1,localDay().day)
      if(planned.status==="training")preloadExercisePosters(planned.option.day.exercises)
      else if(planned.status==="unconfigured")preloadExercisePosters(days[0]?.exercises)
      setSnapshot({uid, days, week: data?.workoutWeekV1, quizWeekMismatch: workoutQuizWeekMismatch(data?.workoutWeekV1,data?.quizData,days)})
      setReadError(null)
    }, () => { if (auth.currentUser?.uid === uid) setReadError("Não foi possível carregar a programação.") })
  }, [uid])
  const current = snapshot?.uid === uid ? snapshot : null
  return { days: current?.days ?? [], week: current?.week, ready: !!current, date,
    error: readError || (current?.quizWeekMismatch ? "Os dias escolhidos no quiz não correspondem às fichas disponíveis. Organize sua semana manualmente." : null) }
}

export function useDailyChecks(uid: string | null | undefined, dateKey: string) {
  const [state, setState] = useState<{uid:string; date:string; keys:string[]} | null>(null)
  const [error,setError] = useState<string|null>(null)
  const [saving,setSaving] = useState(false)
  useEffect(() => {
    setState(null); setError(null)
    if (!uid || auth.currentUser?.uid !== uid) return
    return onSnapshot(doc(db,"users",uid,"workouts",`daily-check-${dateKey}`), snap => {
      if (auth.currentUser?.uid !== uid) return
      const value = snap.data()?.exerciseKeys
      setState({uid,date:dateKey,keys:Array.isArray(value) ? value.filter((v:unknown):v is string=>typeof v==="string") : []})
      setError(null)
    }, () => { if (auth.currentUser?.uid === uid) setError("Não foi possível carregar as marcações.") })
  },[uid,dateKey])
  const current = state?.uid === uid && state?.date === dateKey ? state : null
  async function toggle(key:string, checked:boolean) {
    if (!uid || !current || saving || auth.currentUser?.uid !== uid || localDay().key !== dateKey) return
    setSaving(true); setError(null)
    try {
      const ref = doc(db,"users",uid,"workouts",`daily-check-${dateKey}`)
      await runTransaction(db, async tx => {
        const snap = await tx.get(ref)
        if (auth.currentUser?.uid !== uid || localDay().key !== dateKey) throw new Error("Sessão alterada")
        const previous = snap.data()?.exerciseKeys
        const keys = new Set<string>(Array.isArray(previous) ? previous.filter((v:unknown):v is string=>typeof v==="string") : [])
        if (checked) keys.add(key); else keys.delete(key)
        tx.set(ref,{date:dateKey,exerciseKeys:Array.from(keys)}, {merge:true})
      })
    } catch { if (auth.currentUser?.uid === uid) setError("Não foi possível salvar a marcação. Tente novamente.") }
    finally { setSaving(false) }
  }
  return { keys: current?.keys ?? [], ready: !!current, error, saving, toggle }
}

export function WorkoutWeekPanel({uid,days,week,weekday,ready,error,onOpenTraining,editable=false}:{
  uid:string|null|undefined;days:readonly WorkoutDayView[];week:unknown;weekday:number;ready:boolean;error?:string|null;onOpenTraining?:()=>void;editable?:boolean
}) {
  const options=workoutDayOptions(days)
  const schedule=validWeek(week,days)
  const today=todayWorkout(days,week,weekday)
  const [draft,setDraft]=useState<WeekSlots|null>(null)
  const [saving,setSaving]=useState(false)
  const [message,setMessage]=useState("")
  const startEdit=()=>{setDraft(schedule?.slots ?? emptyWeek());setMessage("")}
  const draftValid=draft ? validWeek({version:1,slots:draft},days) : null
  async function save() {
    if (!draftValid || !uid || saving || auth.currentUser?.uid!==uid) return
    setSaving(true);setMessage("")
    try {
      // Check the latest plan before persisting; never write a plan or entitlement.
      const ref=doc(db,"users",uid)
      await runTransaction(db, async tx=>{
        const snap=await tx.get(ref)
        if (auth.currentUser?.uid!==uid || !snap.exists() || !validWeek(draftValid,planDays(snap.data()))) throw new Error("Ficha alterada")
        tx.update(ref,{workoutWeekV1:draftValid})
      })
      setDraft(null);setMessage("Programação salva.")
    } catch { setMessage("Não foi possível salvar. Confira se a ficha mudou e tente novamente.") }
    finally {setSaving(false)}
  }
  const staleWeek=week!==undefined && week!==null && !schedule
  const title=today.status==="training"?today.option.title:today.status==="rest"?"Dia de descanso":staleWeek?"Revise sua semana":"Organize sua semana"
  return <div className={styles.weekPanel}>
    <div className={styles.todayCard}>
      <div className={styles.todayText}>
        <p className={styles.eyebrow}>Ficha de hoje · {WEEKDAYS[weekday]}</p>
        <h3>{!ready ? "Carregando…" : !days.length ? "Ficha indisponível" : title}</h3>
        {ready && today.status==="training" && <p className={styles.muted}>{[today.option.focus, today.option.day.exercises?.length ? `${today.option.day.exercises.length} exercícios` : null, today.option.day.duration].filter(Boolean).join(" · ")}</p>}
        {ready && days.length>0 && today.status==="unconfigured" && <p className={styles.muted}>{staleWeek ? "A programação salva não corresponde à ficha atual. Revise os dias e a ordem das fichas." : "Escolha os dias e a ordem das suas fichas."}</p>}
        {ready && today.status==="rest" && <p className={styles.muted}>Sem ficha programada para hoje.</p>}
        {ready && !days.length && <p className={styles.muted}>Seu plano de treino ainda não está disponível.</p>}
      </div>
      <Dumbbell className={styles.todayIcon} size={30} aria-hidden="true"/>
    </div>
    {error && <p role="alert" className={styles.muted}>{error}</p>}
    {ready && schedule && !draft && <section className={styles.weekSummary} aria-label="Minha semana organizada">
      <div className={styles.weekHeading}><h3><CalendarDays size={17} aria-hidden="true"/> Minha semana</h3><span className={styles.muted}>{options.length} {options.length===1?"dia de treino":"dias de treino"}</span></div>
      <ul className={styles.weekStrip}>{WEEKDAYS.map((label,index)=>{
        const ficha=options.find(o=>o.key===schedule.slots[index])
        return <li key={label} className={[styles.weekTile,ficha?styles.trainingTile:"",index===weekday?styles.todayTile:""].join(" ")} aria-current={index===weekday?"date":undefined} aria-label={`${label}: ${ficha?.title??"Descanso"}`} title={`${label}: ${ficha?.title??"Descanso"}`}><span>{label.slice(0,3)}</span><span className={styles.weekDot} aria-hidden="true">{ficha?<Dumbbell size={13}/>:<span>—</span>}</span></li>
      })}</ul>
      <p className={styles.muted}>Sua semana está pronta. Você pode editar os dias e a ordem das fichas.</p>
    </section>}
    {ready && days.length>0 && !editable && today.status==="training" && <details className={styles.details}>
      <summary>Exercícios de hoje <ChevronDown size={16} aria-hidden="true"/></summary>
      <ul className={styles.previewList}>{today.option.day.exercises?.map((exercise,index)=><li key={index}><span><strong>{exercise.name || "Exercício"}</strong><small>{[exercise.sets ? `${exercise.sets} séries` : null,exercise.reps].filter(Boolean).join(" · ")}</small></span></li>)}</ul>
    </details>}
    {ready && days.length>0 && (editable ? <button className={styles.outline} type="button" onClick={startEdit} disabled={!!draft || days.length>7}><Settings2 size={16} aria-hidden="true"/>{schedule?"Editar dias da semana":staleWeek?"Revisar programação":"Organizar dias da semana"}</button> : <button className={styles.outline} type="button" onClick={onOpenTraining}>{today.status==="training"?"Abrir ficha de hoje":schedule?"Ver / editar rotina semanal":staleWeek?"Revisar minha semana":"Organizar minha semana"}</button>)}
    {ready && schedule && !draft && <details className={styles.details}>
      <summary>Ver fichas da semana <ChevronDown size={16} aria-hidden="true"/></summary>
      <ul className={styles.weekList}>{WEEKDAYS.map((label,index)=><li key={label} className={index===weekday?styles.currentDay:undefined}><span>{label}</span><strong>{options.find(o=>o.key===schedule.slots[index])?.title ?? "Descanso"}</strong></li>)}</ul>
    </details>}
    {editable && draft && <section className={styles.editor} aria-label="Editar programação semanal">
      <h3><CalendarDays size={19} aria-hidden="true"/> Organize sua semana</h3>
      <p className={styles.muted}>Distribua todas as fichas pelos dias que preferir. Os dias sem ficha serão de descanso. Ao mover uma ficha já atribuída, os dois dias trocam de posição.</p>
      <div className={styles.editorGrid}>{WEEKDAYS.map((label,index)=><label key={label}><span>{label}{index===weekday?" · Hoje":""}</span><select value={draft[index]??""} onChange={event=>setDraft(previous=>previous?assignWeekSlot(previous,index,event.target.value||null):null)} disabled={saving}><option value="">Descanso</option>{options.map(o=><option key={o.key} value={o.key}>{o.title}{o.focus?` — ${o.focus}`:""}</option>)}</select></label>)}</div>
      <p className={styles.muted}>{draft.filter(Boolean).length}/{options.length} fichas distribuídas</p>
      <div className={styles.actions}><button type="button" className={styles.primary} disabled={!draftValid||saving} onClick={save}>{saving?"Salvando…":"Salvar semana"}</button><button type="button" className={styles.outline} disabled={saving} onClick={()=>{setDraft(null);setMessage("")}}>Cancelar</button></div>
    </section>}
    {ready && days.length>7 && editable && <p className={styles.muted}>A programação semanal aceita até sete fichas. Consulte a ficha completa abaixo.</p>}
    {message && <p className={styles.muted} role="status">{message}</p>}
  </div>
}

export function ExerciseCheck({name,checked,disabled,onChange}:{name:string;checked:boolean;disabled:boolean;onChange:(checked:boolean)=>void}) {
  return <label className={styles.check}><input type="checkbox" aria-label={`Marcar ${name} como concluído`} checked={checked} disabled={disabled} onChange={event=>onChange(event.target.checked)}/><span aria-hidden="true"><Check size={15}/></span><span>Concluído</span></label>
}

export function checkedExercises(option:ReturnType<typeof workoutDayOptions>[number], keys:readonly string[]) {
  return (option.day.exercises??[]).filter((exercise,index)=>keys.includes(exerciseCheckKey(option.key,exercise,index))).length
}
