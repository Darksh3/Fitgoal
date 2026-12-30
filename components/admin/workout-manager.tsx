"use client"

import { useState,useEffect } from "react"
import { AdminWorkoutEditor } from "@/components/admin/admin-plan-editor"
import { adminPrimary } from "@/components/admin/admin-ui"
import { CalendarDays, ClipboardList, Dumbbell, ChevronDown } from "lucide-react"
import { AdminEmpty,AdminLoading,AdminMetric,AdminNotice,adminPanel } from "@/components/admin/admin-ui"

export function AdminWorkoutManager({userId}:{userId:string}){
  const [editing,setEditing]=useState(false)
  const [editor,setEditor]=useState<any>(null)
  const [saved,setSaved]=useState(false)
  const [workout,setWorkout]=useState<any>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [reload,setReload]=useState(0)
  useEffect(()=>{let cancelled=false;setLoading(true);setError("");setWorkout(null)
    async function load(){try{
      const res=await fetch("/api/admin/user-workout?userId="+encodeURIComponent(userId),{cache:"no-store"})
      const payload=await res.json()
      if(!res.ok)throw new Error(payload.error||"Não foi possível consultar o treino.")
      if(!cancelled){setWorkout(payload.workout);setEditor(payload.editor)}
    }catch(e){if(!cancelled)setError(e instanceof Error?e.message:"Falha ao consultar treino.")}finally{if(!cancelled)setLoading(false)}}
    void load();return()=>{cancelled=true}},[userId,reload])
  if(loading)return <AdminLoading label="Consultando treino registrado..."/>
  if(error)return <AdminNotice onRetry={()=>setReload(n=>n+1)}>{error}</AdminNotice>
  const days=workout?.days
  if(!Array.isArray(days)||!days.length)return <div className={adminPanel}><AdminEmpty title="Nenhum treino registrado" icon={Dumbbell} description="O cliente ainda não tem uma ficha de treino disponível."/></div>
  if(editing&&editor?.editable)return <AdminWorkoutEditor userId={userId} workout={workout} editor={editor} onCancel={()=>setEditing(false)} onSaved={()=>{setEditing(false);setSaved(true);setReload(n=>n+1)}}/>
  return <div className="space-y-4">
    <div className="flex justify-end">{editor?.editable?<button onClick={()=>{setSaved(false);setEditing(true)}} className={adminPrimary}>Editar treino</button>:<AdminNotice tone="warning">{editor?.reason||"Treino indisponível para edição."}</AdminNotice>}</div>{saved&&<p role="status" className="text-sm text-lime-300">Treino atualizado na conta do cliente.</p>}
    <div className="grid gap-3 sm:grid-cols-2"><AdminMetric icon={CalendarDays} label="Dias de treino registrados" value={days.length}/><AdminMetric icon={Dumbbell} label="Exercícios registrados na ficha" value={days.reduce((n:number,d:any)=>n+(Array.isArray(d?.exercises)?d.exercises.length:0),0)}/></div>
    <div className={adminPanel+" p-4 sm:p-6 space-y-3"}><div className="flex justify-between gap-2 flex-wrap items-center"><h3 className="font-semibold text-white">Rotina de treino</h3><button onClick={()=>setReload(n=>n+1)} className="text-sm text-indigo-300 hover:text-indigo-200">Atualizar</button></div>
      {days.map((day:any,index:number)=>{const exercises=Array.isArray(day?.exercises)?day.exercises:[];return <details key={index} className="group rounded-xl border border-white/[0.08] bg-white/[0.025] p-4"><summary className="flex cursor-pointer list-none items-center justify-between gap-3"><div className="min-w-0"><p className="font-medium text-white">{day?.title||day?.focus||day?.day||"Dia "+(index+1)}</p><p className="text-xs mt-1 text-slate-400">{exercises.length} exercícios{day?.duration?" · "+day.duration:""}</p></div><ChevronDown className="shrink-0 h-4 w-4 group-open:rotate-180 text-slate-400"/></summary><ul className="mt-4 space-y-3">{exercises.map((ex:any,i:number)=><li key={i} className="rounded-xl bg-[#0e121d] p-3"><p className="text-sm font-medium text-white">{ex?.name||"Exercício "+(i+1)}</p><dl className="grid grid-cols-3 gap-2 mt-3">{[["Séries",ex?.sets],["Repetições / tempo",ex?.reps||ex?.duration],["Descanso",ex?.rest]].map(([label,value])=><div key={label} className="rounded-lg bg-white/[0.04] p-2 min-w-0"><dt className="text-xs text-slate-400 break-words">{label}</dt><dd className="text-sm font-medium text-white mt-1 break-words">{value==null?"—":String(value)}</dd></div>)}</dl>{typeof ex?.description==="string"&&<p className="mt-3 text-xs leading-relaxed text-slate-400">{ex.description}</p>}</li>)}</ul></details>})}
    </div>
    {Array.isArray(workout.tips)&&workout.tips.length>0&&<div className={adminPanel+" p-5 space-y-3"}><h3 className="font-semibold text-white flex gap-2 items-center"><ClipboardList className="h-4 w-4 text-indigo-300"/>Orientações registradas</h3><ul className="list-disc pl-4 space-y-2 text-sm text-slate-300">{workout.tips.filter((t:unknown)=>typeof t==="string").map((t:string,i:number)=><li key={i}>{t}</li>)}</ul></div>}
  </div>
}
