"use client"
import {useEffect,useId,useState,useRef} from 'react'
import {doc,onSnapshot,runTransaction} from 'firebase/firestore'
import {auth,db} from '@/lib/firebaseClient'
import {Dumbbell,History,Check} from 'lucide-react'
import {
  LOAD_PROGRESS_DOC, LOAD_MODES, LOAD_MAX_EXERCISES, LOAD_MAX_RECORDS, emptyLoadProgress,
  sanitizeLoadProgress, loadExerciseKey, parseLoadInput, saveLoadRecord, removeLoadRecord, loadModeForExercise, loadDraftForDate,
  describeLoadHistory, type LoadProgress, type LoadRecord,
} from '@/lib/workout-load-progress'
import {localDay} from '@/lib/workout-week'

const dateText=(d:string)=>d.split('-').reverse().join('/')
const kgText=(kg:number)=>kg.toLocaleString('pt-BR',{maximumFractionDigits:2})+' kg'
const label=(record:LoadRecord)=>`${kgText(record.kg)} · ${LOAD_MODES[record.mode]}${record.reps?` · ${record.reps} reps`:''}`

export function useLoadProgress(uid:string|null|undefined,today:string) {
  const [snapshot,setSnapshot]=useState<{uid:string;state:LoadProgress}|null>(null)
  const [error,setError]=useState<string|null>(null)
  const [busy,setBusy]=useState(false)
  const lock=useRef(false)
  useEffect(()=>{
    setSnapshot(null);setError(null)
    if(!uid||!db||auth?.currentUser?.uid!==uid)return
    return onSnapshot(doc(db,'users',uid,'workouts',LOAD_PROGRESS_DOC),snap=>{
      if(auth?.currentUser?.uid!==uid)return
      const raw=snap.data()
      if(raw&&raw.version!==1){setError('Histórico em formato não reconhecido.');setSnapshot(null);return}
      setSnapshot({uid,state:sanitizeLoadProgress(raw,today)});setError(null)
    },()=>{if(auth?.currentUser?.uid===uid){setSnapshot(null);setError('Não foi possível carregar as cargas.')}})
  },[uid,today])
  const current=snapshot?.uid===uid?snapshot:null
  async function change(mutate:(previous:LoadProgress)=>LoadProgress|null) {
    if(!uid||!db||!current||lock.current||auth?.currentUser?.uid!==uid)return false
    lock.current=true;setBusy(true);setError(null)
    try{
      const ref=doc(db,'users',uid,'workouts',LOAD_PROGRESS_DOC)
      await runTransaction(db,async tx=>{
        const snap=await tx.get(ref)
        if(auth?.currentUser?.uid!==uid)throw new Error('Sessão alterada')
        const raw=snap.data();if(raw&&raw.version!==1)throw new Error('Formato não reconhecido')
        const previous=sanitizeLoadProgress(raw)
        const next=mutate(previous)
        if(!next)throw new Error('Registro inválido ou limite atingido')
        tx.set(ref,next)
      })
      return true
    }catch{if(auth?.currentUser?.uid===uid)setError('Não foi possível salvar. Confira o registro ou tente novamente.');return false}
    finally{lock.current=false;setBusy(false)}
  }
  return {state:current?.state??emptyLoadProgress(),ready:!!current,busy,error,
    toggle:(enabled:boolean)=>change(previous=>({...previous,enabled})),
    save:(name:string,record:LoadRecord)=>change(previous=>record.date<=localDay().key?saveLoadRecord(previous,name,record):null),
    remove:(key:string,date:string)=>change(previous=>previous.enabled?removeLoadRecord(previous,key,date):null),
  }
}
export type LoadProgressHook=ReturnType<typeof useLoadProgress>
export function LoadProgressControl({loads}:{loads:LoadProgressHook}) {
  const enabled=loads.state.enabled
  return <section className="rounded-2xl border border-[var(--fg-border)] bg-[var(--fg-surface)] p-4 sm:p-5" aria-label="Progressão de cargas">
    <div className="flex items-center justify-between gap-4">
      <div><h3 className="flex items-center gap-2 font-bold text-[var(--fg-text)]"><Dumbbell className="w-5 h-5 text-[var(--fg-accent)]" aria-hidden="true"/> Progressão de cargas</h3>
      <p className="mt-1 text-sm text-[var(--fg-muted)]">Opcional: registre a carga de cada exercício diretamente na ficha e acompanhe sua evolução.</p></div>
      <button type="button" role="switch" aria-checked={enabled} aria-label="Registrar progressão de cargas" disabled={!loads.ready||loads.busy} onClick={()=>void loads.toggle(!enabled)} className={`relative h-7 w-12 shrink-0 rounded-full border border-[var(--fg-border)] ${enabled?'bg-[var(--fg-accent)]':'bg-[var(--fg-soft)]'} disabled:opacity-50`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${enabled?'translate-x-6 left-0':'left-1'}`} /></button>
    </div>
    <p className="mt-2 text-xs leading-relaxed text-[var(--fg-muted)]">Quando ativado, o histórico pode ajudar o Hal e a análise de evolução. Desativar oculta o recurso e impede o uso das cargas nas próximas análises, sem apagar o histórico.</p>
    {enabled&&<p className="mt-2 text-[11px] leading-relaxed text-[var(--fg-muted)]">Informe a carga que realmente utilizou e salve no próprio exercício. Cada salvamento registra ou atualiza o dia de hoje. Até {LOAD_MAX_RECORDS} registros diários por exercício e {LOAD_MAX_EXERCISES} exercícios.</p>}
    {loads.error&&<p role="alert" className="mt-2 text-xs text-[var(--fg-muted)]">{loads.error}</p>}
  </section>
}
export type WorkoutLoadExercise={name:string;sets?:string|number;reps?:string|number;rest?:string|number}
const prescriptionText=(value:string|number|undefined)=>value==null||String(value).trim()===''?'—':String(value)

// Keep the existing read-only prescription exactly where the exercise is shown.
// Only opted-in, eligible exercises get an editable fourth column.
export function WorkoutExercisePrescription({exercise,loads,today,treadmill=false}:{exercise:WorkoutLoadExercise;loads:LoadProgressHook;today:string;treadmill?:boolean}) {
  if(!treadmill&&loads.state.enabled&&loadExerciseKey(exercise.name))return <ExerciseLoadRow exercise={exercise} loads={loads} today={today}/>
  return <dl className="grid grid-cols-3 rounded-xl border border-[var(--fg-border)] bg-[var(--fg-surface)] mb-3 divide-x divide-[var(--fg-border)]">
    <PrescriptionCells exercise={exercise} treadmill={treadmill}/>
  </dl>
}
function PrescriptionCells({exercise,treadmill=false,compact=false}:{exercise:WorkoutLoadExercise;treadmill?:boolean;compact?:boolean}) {
  return <>
    {([[treadmill?'Blocos':'Séries',exercise.sets],[treadmill?'Tempo adicional':'Repetições / tempo',exercise.reps],['Descanso',exercise.rest]] as const).map(([title,value])=><div key={title} className={compact?"min-w-0 px-1.5 py-2 sm:px-4 sm:py-3":"min-w-0 px-2.5 sm:px-4 py-3"}>
      <dt className={"text-[var(--fg-muted)] leading-tight break-words "+(compact?"min-h-[2.1em] text-[10px] sm:min-h-0 sm:text-xs":"text-[11px] sm:text-xs")}>{title}</dt>
      <dd className={"mt-1 font-bold tabular-nums text-[var(--fg-text)] break-words "+(compact?"flex min-h-8 items-center text-xs min-[390px]:text-sm sm:text-base":"text-sm sm:text-base")}>{prescriptionText(value)}</dd>
    </div>)}
  </>
}
export function ExerciseLoadRow({exercise,loads,today}:{exercise:WorkoutLoadExercise;loads:LoadProgressHook;today:string}) {
  const key=loadExerciseKey(exercise.name)
  const saved=loads.state.exercises.find(e=>e.key===key)
  const {current,reference,value}=loadDraftForDate(saved,today)
  const latest=describeLoadHistory(saved,today)
  const mode=loadModeForExercise(exercise.name,reference)
  const [draft,setDraft]=useState<string|null>(null),[message,setMessage]=useState(''),[deleting,setDeleting]=useState<string|null>(null)
  const fieldId=useId()
  const kg=draft??value
  const valid=parseLoadInput(kg,'',mode,today)
  const unchanged=!!current&&!!valid&&current.kg===valid.kg&&current.mode===valid.mode
  const prior=saved?.records.find(r=>r.date<today)
  if(!key)return null
  async function submit(event:React.FormEvent){
    event.preventDefault()
    if(!valid){setMessage(mode==='extra'?'Informe uma carga válida (0 ou mais).':'Informe uma carga válida em kg.');return}
    if(unchanged)return
    // Reps in the plan are an instruction, not repetitions performed. Do not
    // store them as actual reps. An untouched legacy record is not rewritten.
    if(await loads.save(exercise.name,valid)){setDraft(null);setMessage('Carga registrada hoje.')}else setMessage('Não foi possível salvar o registro.')
  }
  return <div className="mb-3">
    <form onSubmit={submit} aria-label={`Registrar carga de ${exercise.name}`}>
      <dl className="grid grid-cols-4 rounded-xl border border-[var(--fg-border)] bg-[var(--fg-surface)] divide-x divide-[var(--fg-border)]">
        <div className="min-w-0 px-1.5 py-2 sm:px-4 sm:py-3">
          <dt className="min-h-[2.1em] text-[10px] sm:min-h-0 sm:text-xs leading-tight text-[var(--fg-muted)]"><label htmlFor={fieldId}>Carga (kg)</label></dt>
          <dd className="mt-1 min-w-0">
            <input id={fieldId} aria-label={`Carga (kg) de ${exercise.name}`} aria-describedby={fieldId+'-hint'} type="text" inputMode="decimal" maxLength={8} disabled={!loads.ready||loads.busy} value={kg} onChange={e=>{setDraft(e.target.value);setMessage('')}} placeholder="—" className="h-8 w-full min-w-0 rounded-md border border-[var(--fg-border)] bg-[var(--fg-soft)] px-1 text-base font-bold tabular-nums text-[var(--fg-text)] focus:border-[var(--fg-accent)] disabled:opacity-60 sm:px-2"/>
          </dd>
        </div>
        <PrescriptionCells exercise={exercise} compact/>
      </dl>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p id={fieldId+'-hint'} className="min-w-0 flex-1 text-[11px] leading-snug text-[var(--fg-muted)]">{reference?`Último registro: ${kgText(reference.kg)} · ${dateText(reference.date)}`:'Ainda sem carga registrada'} · {LOAD_MODES[mode]}</p>
        <button type="submit" aria-label={`Salvar carga de ${exercise.name}`} disabled={loads.busy||!loads.ready||!valid||unchanged} className={"flex min-h-9 shrink-0 items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-bold "+(unchanged?'border border-[var(--fg-border)] text-[var(--fg-muted)]':'bg-[var(--fg-action)] text-[var(--fg-action-ink)] disabled:opacity-40')}>{unchanged?<><Check className="h-4 w-4" aria-hidden="true"/> Salvo hoje</>:loads.busy?'Salvando…':'Salvar carga'}</button>
      </div>
      {message&&<p role="status" className="mt-1 text-xs text-[var(--fg-text)]">{message}</p>}
    </form>
    {!!saved?.records.length&&<details className="mt-2 border-t border-[var(--fg-border)] pt-2"><summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-[var(--fg-muted)] [&::-webkit-details-marker]:hidden"><History className="h-3.5 w-3.5 text-[var(--fg-accent)]" aria-hidden="true"/> Histórico ({saved.records.length})</summary>
      {latest?.latest.date===today&&prior&&<p className="mt-2 text-xs text-[var(--fg-muted)]">Antes de hoje: {label(prior)} · {dateText(prior.date)}</p>}
      {latest&&latest.sameLoadSessions>1&&<p className="mt-2 text-xs text-[var(--fg-muted)]">Mesma carga registrada em {latest.sameLoadSessions} sessões, desde {dateText(latest.sameLoadSince)} ({latest.daysSinceFirstSameLoad} {latest.daysSinceFirstSameLoad===1?'dia':'dias'}{latest.limited?' ou mais':''}).</p>}
      {latest&&latest.deltaKg!==null&&latest.deltaKg!==0&&<p className="mt-1 text-xs text-[var(--fg-muted)]">{latest.deltaKg>0?'+':''}{kgText(latest.deltaKg)} em relação ao registro anterior (mesma forma de carga).</p>}
      <ul className="mt-2 divide-y divide-[var(--fg-border)]">{saved.records.map(r=><li key={r.date} className="py-2 text-xs text-[var(--fg-muted)]"><div className="flex flex-wrap items-center justify-between gap-2"><span><b className="text-[var(--fg-text)]">{dateText(r.date)}</b> · {label(r)}</span><button type="button" onClick={()=>setDeleting(r.date)} className="underline" aria-label={`Excluir carga de ${exercise.name} em ${dateText(r.date)}`}>Excluir</button></div>{deleting===r.date&&<div className="mt-2 flex flex-wrap gap-2"><span>Excluir este registro?</span><button type="button" disabled={loads.busy} onClick={async()=>{if(await loads.remove(key,r.date)){setDeleting(null);if(r.date===today)setDraft(null)}}} className="font-semibold text-[var(--fg-text)]">Confirmar</button><button type="button" onClick={()=>setDeleting(null)}>Cancelar</button></div>}</li>)}</ul>
    </details>}
  </div>
}
