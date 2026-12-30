"use client"
import { useState } from "react"
import { Plus,Trash2,Save } from "lucide-react"
import { AdminNotice,adminPanel,adminInput,adminPrimary,adminSecondary } from "@/components/admin/admin-ui"
import { explicitFoodWeightGrams } from "@/lib/plan-optimization-rules"
type DietRow={index?:number;foodId?:string;grams?:number}
type WorkoutRow={name:string;sets:string;reps:string;rest:string}
async function savePlan(kind:"diet"|"workout",userId:string,revision:string,layout:unknown){
  const res=await fetch("/api/admin/user-"+kind,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId,revision,layout})})
  const result=await res.json()
  if(!res.ok||!result.success)throw Error(result.error||"Não foi possível salvar.")
}
export function AdminDietEditor({userId,editor,onSaved,onCancel}:{userId:string;editor:any;onSaved:()=>void;onCancel:()=>void}){
  const original=editor.plan
  const [rows,setRows]=useState<DietRow[][]>(()=>original.meals.map((m:any)=>m.foods.map((_:any,index:number)=>({index}))))
  const [error,setError]=useState(""),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false)
  const change=(i:number,j:number,value:DietRow)=>{setConfirm(false);setRows(old=>old.map((meal,k)=>k===i?meal.map((row,n)=>n===j?value:row):meal))}
  const add=(i:number)=>{setConfirm(false);setRows(old=>old.map((m,k)=>k===i?[...m,{foodId:""}]:m))}
  const remove=(i:number,j:number)=>{setConfirm(false);setRows(old=>old.map((m,k)=>k===i?m.filter((_,n)=>n!==j):m))}
  const save=async()=>{
    if(!confirm){setConfirm(true);return}
    setBusy(true);setError("")
    try{await savePlan("diet",userId,editor.revision,rows);onSaved()}catch(e){setError(e instanceof Error?e.message:"Erro ao salvar.");setConfirm(false)}finally{setBusy(false)}
  }
  return <div className={adminPanel+" p-4 sm:p-6 space-y-4"}><h3 className="font-semibold text-white">Editar dieta do cliente</h3><p className="text-sm text-slate-400">Mantenha as porções registradas ou escolha um alimento do catálogo e informe o peso em gramas. As metas e os suplementos não serão alterados; os totais e créditos serão recalculados no servidor.</p><div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm text-slate-300">{[["Energia",editor.target.calories+" kcal"],["Proteínas",editor.target.protein+" g"],["Carboidratos",editor.target.carbs+" g"],["Gorduras",editor.target.fats+" g"]].map(([label,v])=><div key={label} className="rounded-lg bg-white/5 p-3"><p className="text-xs text-slate-400">{label} · meta</p><p className="font-semibold">{v}</p></div>)}</div>
  {rows.map((meal,i)=><details key={i} open className="rounded-xl border border-white/10 p-3"><summary className="font-medium cursor-pointer text-white">{original.meals[i].name} · {original.meals[i].time}</summary><div className="space-y-3 pt-3">{meal.map((row,j)=>{
    const food=row.index!==undefined?original.meals[i].foods[row.index]:null,grams=food?explicitFoodWeightGrams(food.quantity):null
    const entry=editor.catalog.find((f:any)=>f.id===row.foodId)
    return <div key={j} className="rounded-lg bg-white/[0.04] p-3 space-y-2"><div className="flex gap-2 items-start"><select disabled={busy} aria-label="Alimento" className={adminInput} value={row.index!==undefined?"existing:"+row.index:row.foodId??""} onChange={e=>{const v=e.target.value;change(i,j,v.startsWith("existing:")?{index:Number(v.slice(9))}:{foodId:v})}}><option value="">Selecionar alimento</option><optgroup label="Porções registradas">{original.meals[i].foods.map((f:any,n:number)=><option value={"existing:"+n} key={n}>{f.name} · {f.quantity}</option>)}</optgroup><optgroup label="Catálogo permitido">{editor.catalog.map((f:any)=><option key={f.id} value={f.id}>{f.name}</option>)}</optgroup></select><button type="button" aria-label="Remover alimento" disabled={busy} onClick={()=>remove(i,j)} className="p-2.5 rounded-lg text-rose-300 hover:bg-rose-500/10"><Trash2 size={17}/></button></div>
    {(grams!==null||row.index===undefined)&&<label className="text-xs text-slate-400 block">Peso (g){entry?" · máximo "+entry.maxGrams+" g":""}<input disabled={busy} type="number" min={1} step={1} max={entry?.maxGrams??500} value={row.grams??grams??""} onChange={e=>change(i,j,{...row,grams:e.target.value===""?undefined:Number(e.target.value)})} className={adminInput+" mt-1"}/></label>}
    {food&&grams===null&&<p className="text-xs text-slate-400">Porção: {food.quantity||"não informada"}. Para alterar o peso, use uma referência do catálogo.</p>}</div>
  })}<button disabled={busy} type="button" onClick={()=>add(i)} className={adminSecondary+" inline-flex items-center gap-2"}><Plus size={16}/>Adicionar alimento</button></div></details>)}
  {error&&<AdminNotice tone="warning">{error}</AdminNotice>}{confirm&&<AdminNotice tone="warning">Confirme para publicar a dieta validada na conta do cliente. A versão anterior será registrada para auditoria.</AdminNotice>}
  <div className="flex justify-end gap-2 flex-wrap"><button disabled={busy} onClick={onCancel} className={adminSecondary}>Cancelar</button><button disabled={busy} onClick={()=>void save()} className={adminPrimary+" flex items-center gap-2"}><Save size={16}/>{busy?"Validando…":confirm?"Confirmar edição":"Salvar alterações"}</button></div></div>
}

export function AdminWorkoutEditor({userId,workout,editor,onSaved,onCancel}:{userId:string;workout:any;editor:any;onSaved:()=>void;onCancel:()=>void}){
  const [rows,setRows]=useState<WorkoutRow[][]>(()=>workout.days.map((d:any)=>d.exercises.map((e:any)=>({name:e.name,sets:String(e.sets),reps:String(e.reps),rest:String(e.rest)}))))
  const [error,setError]=useState(""),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false)
  const change=(i:number,j:number,key:keyof WorkoutRow,value:string)=>{setConfirm(false);setRows(old=>old.map((d,k)=>k===i?d.map((r,n)=>n===j?{...r,[key]:value}:r):d))}
  const save=async()=>{if(!confirm){setConfirm(true);return}setBusy(true);setError("");try{await savePlan("workout",userId,editor.revision,rows);onSaved()}catch(e){setError(e instanceof Error?e.message:"Erro ao salvar.");setConfirm(false)}finally{setBusy(false)}}
  return <div className={adminPanel+" p-4 sm:p-6 space-y-4"}><h3 className="font-semibold text-white">Editar treino do cliente</h3><p className="text-sm text-slate-400">Edite séries, repetições e descanso, ou escolha um exercício equivalente disponível. Dias, volume máximo e equipamentos do plano atual são preservados.</p>
  {rows.map((day,i)=><details key={i} open className="rounded-xl border border-white/10 p-3"><summary className="font-medium cursor-pointer text-white">{workout.days[i].title||workout.days[i].day||"Dia "+(i+1)}</summary><div className="space-y-3 mt-3">{day.map((ex,j)=>{
    const old=workout.days[i].exercises[j],alts=editor.alternatives[i][j]
    return <div key={j} className="rounded-lg bg-white/[0.04] p-3 space-y-2"><label className="block text-xs text-slate-400">Exercício<select className={adminInput+" mt-1"} disabled={busy||!alts.length} value={ex.name} onChange={e=>change(i,j,"name",e.target.value)}><option value={old.name}>{old.name}</option>{alts.map((a:any)=><option key={a.name} value={a.name}>{a.name}</option>)}</select></label><div className="grid grid-cols-1 sm:grid-cols-3 gap-2">{([["sets","Séries"],["reps","Repetições / tempo"],["rest","Descanso"]] as const).map(([key,label])=><label key={key} className="text-xs text-slate-400">{label}<input disabled={busy} className={adminInput+" mt-1"} value={ex[key]} onChange={e=>change(i,j,key,e.target.value)}/></label>)}</div></div>
  })}</div></details>)}
  {error&&<AdminNotice tone="warning">{error}</AdminNotice>}{confirm&&<AdminNotice tone="warning">Confirme para publicar a ficha validada na conta do cliente.</AdminNotice>}
  <div className="flex justify-end gap-2"><button disabled={busy} onClick={onCancel} className={adminSecondary}>Cancelar</button><button disabled={busy} onClick={()=>void save()} className={adminPrimary+" flex items-center gap-2"}><Save size={16}/>{busy?"Validando…":confirm?"Confirmar edição":"Salvar alterações"}</button></div></div>
}
