"use client"

import { useState,useEffect } from "react"
import { AdminDietEditor } from "@/components/admin/admin-plan-editor"
import { adminPrimary } from "@/components/admin/admin-ui"
import { ClipboardList, Utensils, ChevronDown } from "lucide-react"
import { AdminEmpty,AdminLoading,AdminMetric,AdminNotice,adminPanel } from "@/components/admin/admin-ui"
import { formattedNutrition,mealNutrition,planNutrition,readNutrition,visibleMealFoods,type ManualDietAdjustments } from "@/lib/client-plan-view"

const labels={calories:"Calorias",protein:"Proteínas",carbs:"Carboidratos",fats:"Gorduras"} as const
type DietData={diet:any;source:"user"|"lead"|null;adjustments:ManualDietAdjustments;needsReview:boolean;editor?:any}
function FoodRows({foods}:{foods:any[]}){
  return <ul className="divide-y divide-white/[0.07]">{foods.map((food,index)=>{
    const item=typeof food==="string"?{name:food}:food||{}
    const values=formattedNutrition(readNutrition(food))
    return <li key={index} className="flex flex-wrap justify-between gap-3 py-3"><div className="min-w-0"><p className="font-medium text-sm break-words text-white">{item.name||"Item sem nome"}</p><p className="mt-1 text-xs text-slate-400">{String(item.quantity||item.portion||"Quantidade não informada")}</p></div><div className="text-right text-xs text-slate-400"><p className="font-semibold text-sm text-slate-200">{values.calories}</p><p className="mt-1">P: {values.protein} · C: {values.carbs} · G: {values.fats}</p></div></li>
  })}</ul>
}
export function AdminDietManager({userId}:{userId:string}){
  const [data,setData]=useState<DietData|null>(null)
  const [editing,setEditing]=useState(false)
  const [saved,setSaved]=useState(false)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [reload,setReload]=useState(0)
  useEffect(()=>{let cancelled=false;setLoading(true);setError("");setData(null)
    async function load(){try{
      const res=await fetch("/api/admin/user-diet?userId="+encodeURIComponent(userId),{cache:"no-store"})
      const payload=await res.json()
      if(!res.ok)throw new Error(payload.error||"Não foi possível consultar a dieta.")
      if(!cancelled)setData(payload)
    }catch(e){if(!cancelled)setError(e instanceof Error?e.message:"Falha ao consultar dieta.")}finally{if(!cancelled)setLoading(false)}}
    void load();return()=>{cancelled=true}},[userId,reload])
  if(loading)return <AdminLoading label="Consultando dieta registrada..."/>
  if(error)return <AdminNotice onRetry={()=>setReload(n=>n+1)}>{error}</AdminNotice>
  const plan=data?.diet
  if(!Array.isArray(plan?.meals)||!plan.meals.length)return <div className={adminPanel}><AdminEmpty title="Nenhuma dieta registrada" icon={Utensils} description="O cliente ainda não tem um plano alimentar disponível."/></div>
  if(editing&&data?.editor?.editable)return <AdminDietEditor userId={userId} editor={data.editor} onCancel={()=>setEditing(false)} onSaved={()=>{setEditing(false);setSaved(true);setReload(n=>n+1)}}/>
  const totals=formattedNutrition(planNutrition(plan,data?.adjustments))
  return <div className="space-y-4">
    <div className="flex justify-end">{data?.editor?.editable?<button onClick={()=>{setSaved(false);setEditing(true)}} className={adminPrimary}>Editar dieta</button>:<AdminNotice tone="warning">{data?.editor?.reason||"Plano indisponível para edição."}</AdminNotice>}</div>{saved&&<p role="status" className="text-sm text-lime-300">Dieta atualizada na conta do cliente.</p>}
    {data?.source==="lead"&&<AdminNotice tone="warning">Plano vinculado ao lead do mesmo usuário.</AdminNotice>}
    {data?.needsReview&&<AdminNotice tone="warning">A dieta foi modificada ou está pendente de confirmação no aplicativo.</AdminNotice>}
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{Object.entries(labels).map(([key,label])=><AdminMetric key={key} label={label+" registrados"} value={totals[key as keyof typeof totals]} />)}</div>
    <div className={adminPanel+" p-4 sm:p-6 space-y-3"}><div className="flex items-center justify-between gap-2 flex-wrap"><h3 className="font-semibold text-white flex items-center gap-2"><Utensils className="h-4 w-4 text-indigo-300"/>Refeições do dia</h3><button onClick={()=>setReload(n=>n+1)} className="text-sm text-indigo-300 hover:text-indigo-200">Atualizar</button></div>
      {plan.meals.map((meal:any,index:number)=>{
        const foods=[...visibleMealFoods(meal?.foods,index,data?.adjustments?.removedFoods).map(item=>item.food),...(data?.adjustments?.addedFoods||[]).filter(item=>item.mealIndex===index)]
        const total=formattedNutrition(mealNutrition(meal,index,data?.adjustments))
        return <details key={index} className="group rounded-xl border border-white/[0.08] bg-white/[0.025] p-4"><summary className="flex cursor-pointer list-none items-center justify-between gap-3"><div className="min-w-0"><p className="font-medium text-white">{meal?.name||"Refeição "+(index+1)}</p><p className="text-xs mt-1 text-slate-400">{meal?.time||"Sem horário"} · {foods.length} alimentos · {total.calories}</p></div><ChevronDown className="h-4 w-4 text-slate-400 group-open:rotate-180 shrink-0"/></summary>{foods.length?<div className="mt-3"><FoodRows foods={foods}/></div>:<p className="mt-3 text-sm text-slate-400">Sem alimentos registrados.</p>}</details>
      })}
    </div>
    {Array.isArray(plan.supplements)&&plan.supplements.length>0&&<div className={adminPanel+" p-5 sm:p-6"}><h3 className="mb-2 font-semibold text-white">Suplementos registrados</h3><FoodRows foods={plan.supplements}/></div>}
    {Array.isArray(plan.tips)&&plan.tips.length>0&&<div className={adminPanel+" p-5 space-y-3"}><h3 className="font-semibold text-white flex gap-2 items-center"><ClipboardList className="h-4 w-4 text-indigo-300"/>Orientações registradas</h3><ul className="list-disc pl-4 space-y-2 text-sm text-slate-300">{plan.tips.filter((t:unknown)=>typeof t==="string").map((t:string,i:number)=><li key={i}>{t}</li>)}</ul></div>}
  </div>
}
