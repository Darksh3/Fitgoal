"use client"
import {useEffect,useId,useState,useRef} from 'react'
import {doc,onSnapshot,runTransaction} from 'firebase/firestore'
import {auth,db} from '@/lib/firebaseClient'
import {Dumbbell,ChevronDown,History} from 'lucide-react'
import {
  LOAD_PROGRESS_DOC, LOAD_MODES, LOAD_MAX_EXERCISES, LOAD_MAX_RECORDS, emptyLoadProgress,
  sanitizeLoadProgress, loadExerciseKey, parseLoadInput, saveLoadRecord, removeLoadRecord,
  describeLoadHistory, type LoadProgress, type LoadRecord, type LoadMode,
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
      <p className="mt-1 text-sm text-[var(--fg-muted)]">Opcional: registre suas cargas e acompanhe a evolução por exercício.</p></div>
      <button type="button" role="switch" aria-checked={enabled} aria-label="Registrar progressão de cargas" disabled={!loads.ready||loads.busy} onClick={()=>void loads.toggle(!enabled)} className={`relative h-7 w-12 shrink-0 rounded-full border border-[var(--fg-border)] ${enabled?'bg-[var(--fg-accent)]':'bg-[var(--fg-soft)]'} disabled:opacity-50`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${enabled?'translate-x-6 left-0':'left-1'}`} /></button>
    </div>
    <p className="mt-2 text-xs leading-relaxed text-[var(--fg-muted)]">Quando ativado, o histórico pode ajudar a Iza e a análise de evolução. Desativar oculta o recurso e impede o uso das cargas nas próximas análises, sem apagar o histórico.</p>
    {loads.error&&<p role="alert" className="mt-2 text-xs text-[var(--fg-muted)]">{loads.error}</p>}
  </section>
}
export function ExerciseLoadPanel({exerciseName,loads,today}:{exerciseName:string;loads:LoadProgressHook;today:string}) {
  const key=loadExerciseKey(exerciseName),exercise=loads.state.exercises.find(e=>e.key===key)
  const latest=describeLoadHistory(exercise,today)
  const [open,setOpen]=useState(false),[selectedDate,setSelectedDate]=useState(today)
  const [kg,setKg]=useState(''),[reps,setReps]=useState(''),[mode,setMode]=useState<LoadMode>('total')
  const [message,setMessage]=useState(''),[deleting,setDeleting]=useState<string|null>(null)
  const fieldId=useId()
  function fill(date:string){const record=exercise?.records.find(r=>r.date===date);setSelectedDate(date);setKg(record?String(record.kg).replace('.',','):'');setReps(record?.reps?String(record.reps):'');setMode(record?.mode??latest?.latest.mode??'total');setMessage('')}
  useEffect(()=>{setOpen(false);setSelectedDate(today);setKg('');setReps('');setMessage('');setDeleting(null)},[key,today])
  if(!loads.state.enabled||!key)return null
  async function submit(event:React.FormEvent){event.preventDefault();const record=parseLoadInput(kg,reps,mode,selectedDate)
    if(!record||record.date>today){setMessage('Informe uma carga válida, data até hoje e, se quiser, repetições inteiras.');return}
    if(await loads.save(exerciseName,record))setMessage('Carga registrada.');else setMessage('Não foi possível salvar o registro.')
  }
  const prior=exercise?.records.find(r=>r.date<today)
  const recordForDate=exercise?.records.find(r=>r.date===selectedDate)
  const inputClass="mt-1 w-full rounded-lg border border-[var(--fg-border)] bg-[var(--fg-soft)] px-3 py-2 text-sm text-[var(--fg-text)]"
  return <div className="mt-4 border-t border-[var(--fg-border)] pt-3">
    {latest&&<div className="mb-2 rounded-xl border border-[var(--fg-border)] bg-[var(--fg-surface)] p-3 text-sm">
      <div className="text-[var(--fg-muted)] text-xs">Último registro · {dateText(latest.latest.date)}{latest.daysSinceLastRecord>0?` · há ${latest.daysSinceLastRecord} ${latest.daysSinceLastRecord===1?"dia":"dias"}`:" · hoje"}</div>
      <div className="font-semibold text-[var(--fg-text)] tabular-nums">{label(latest.latest)}</div>
      {latest.latest.date===today&&prior&&<p className="mt-1 text-xs text-[var(--fg-muted)]">Antes de hoje: {label(prior)} · {dateText(prior.date)}</p>}
      {latest.sameLoadSessions>1&&<p className="mt-1 text-xs text-[var(--fg-muted)]">Mesma carga registrada em {latest.sameLoadSessions} sessões, de {dateText(latest.sameLoadSince)} a {dateText(latest.latest.date)} ({latest.daysSinceFirstSameLoad} {latest.daysSinceFirstSameLoad===1?"dia":"dias"}{latest.limited?' ou mais':''}).</p>}
      {latest.deltaKg!==null&&latest.deltaKg!==0&&<p className="mt-1 text-xs text-[var(--fg-muted)]">{latest.deltaKg>0?'+':''}{kgText(latest.deltaKg)} em relação ao registro anterior (mesma forma de carga).</p>}
    </div>}
    <button type="button" onClick={()=>{if(!open)fill(today);setOpen(!open)}} aria-expanded={open} aria-controls={fieldId+'-panel'} className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--fg-border)] bg-[var(--fg-surface)] px-3 py-2.5 font-semibold text-sm text-[var(--fg-text)]">
      <span className="flex items-center gap-2"><History className="w-4 h-4 text-[var(--fg-accent)]" aria-hidden="true"/>{latest?'Registrar / ver histórico':'Registrar carga (opcional)'}</span><ChevronDown className={`w-4 h-4 ${open?'rotate-180':''}`} aria-hidden="true"/>
    </button>
    {open&&<div id={fieldId+'-panel'} className="mt-3 space-y-3 rounded-xl border border-[var(--fg-border)] bg-[var(--fg-surface)] p-3">
      <p className="text-xs text-[var(--fg-muted)]">Registre uma carga de referência que realmente utilizou naquele dia, não a carga planejada. Se variou entre séries, escolha a que deseja acompanhar. Não é obrigatório aumentar.</p>
      <form onSubmit={submit} className="space-y-3">
        {latest&&!recordForDate&&<button type="button" onClick={()=>{setKg(String(latest.latest.kg).replace(".",","));setMode(latest.latest.mode);setReps("");setMessage("Confira a carga antes de salvar.")}} className="text-xs font-semibold text-[var(--fg-accent)]">Usar última carga como referência</button>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="text-xs font-medium text-[var(--fg-muted)]">Data<input required type="date" max={today} min="2000-01-01" value={selectedDate} onChange={e=>fill(e.target.value)} className={inputClass}/></label>
          <label className="text-xs font-medium text-[var(--fg-muted)]">Forma de registro<select value={mode} onChange={e=>setMode(e.target.value as LoadMode)} className={inputClass}>{Object.entries(LOAD_MODES).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
          <label className="text-xs font-medium text-[var(--fg-muted)]">Carga (kg)<input required type="text" inputMode="decimal" placeholder="Ex.: 12,5" value={kg} onChange={e=>setKg(e.target.value)} maxLength={8} className={inputClass}/></label>
          <label className="text-xs font-medium text-[var(--fg-muted)]">Repetições (opcional)<input type="text" inputMode="numeric" placeholder="Ex.: 10" value={reps} onChange={e=>setReps(e.target.value)} maxLength={3} className={inputClass}/></label>
        </div>
        <button type="submit" disabled={loads.busy||!loads.ready} className="w-full rounded-xl bg-[var(--fg-accent)] px-3 py-2.5 text-sm font-bold text-black disabled:opacity-50">{loads.busy?'Salvando…':recordForDate?'Atualizar registro do dia':'Salvar carga'}</button>
        {message&&<p role="status" className="text-xs text-[var(--fg-text)]">{message}</p>}
      </form>
      {!!exercise?.records.length&&<details className="rounded-xl border border-[var(--fg-border)] p-2.5"><summary className="cursor-pointer font-semibold text-sm text-[var(--fg-text)]">Histórico ({exercise.records.length})</summary>
        <ul className="mt-2 divide-y divide-[var(--fg-border)]">{exercise.records.map(r=><li key={r.date} className="py-2 text-xs text-[var(--fg-muted)]"><div className="flex flex-wrap items-center justify-between gap-2"><span><b className="text-[var(--fg-text)]">{dateText(r.date)}</b> · {label(r)}</span><div className="flex gap-2"><button type="button" onClick={()=>fill(r.date)} className="text-[var(--fg-accent)]">Editar</button><button type="button" onClick={()=>setDeleting(r.date)} className="underline">Excluir</button></div></div>{deleting===r.date&&<div className="mt-2 flex flex-wrap gap-2"><span>Excluir este registro?</span><button type="button" disabled={loads.busy} onClick={async()=>{if(await loads.remove(key,r.date)){setDeleting(null);if(selectedDate===r.date)setKg('')}}} className="font-semibold text-[var(--fg-text)]">Confirmar</button><button type="button" onClick={()=>setDeleting(null)}>Cancelar</button></div>}</li>)}</ul>
      </details>}
      <p className="text-[11px] leading-relaxed text-[var(--fg-muted)]">Até {LOAD_MAX_RECORDS} registros recentes por exercício e {LOAD_MAX_EXERCISES} exercícios. Compare apenas a mesma forma de carga.</p>
    </div>}
  </div>
}
