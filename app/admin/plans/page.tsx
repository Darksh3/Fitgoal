"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { Search, Eye, RefreshCw, ClipboardList, CheckCircle, AlertCircle, Layers } from "lucide-react"
import { AdminPage, AdminMetric, AdminNotice, AdminEmpty, AdminDialog, adminPanel, adminInput, adminSecondary, adminDate } from "@/components/admin/admin-ui"

interface Plan {
  id: string
  userId: string
  userEmail?: string
  userName?: string
  type: "diet" | "workout" | "complete"
  createdAt: string
  updatedAt?: string
  adminStatus?: "good" | "bad" | "review"
  adminNotes?: string
  weekDays?: number
  calorias?: number
  macros?: {proteina:number;carboidratos:number;gordura:number}
}
const typeLabels:Record<string,string>={diet:"Dieta",workout:"Treino",complete:"Completo"}
const statusLabels:Record<string,string>={good:"Aprovado",bad:"Reprovado",review:"Para revisar"}
function Status({status}:{status?:string}) {
  const tone=status==="good"?"bg-lime-400/10 text-lime-200":status==="bad"?"bg-red-400/10 text-red-200":"bg-amber-400/10 text-amber-200"
  return <span className={"whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium "+tone}>{statusLabels[status||""]||"Sem avaliação"}</span>
}
export default function PlansPage(){
  const [plans,setPlans]=useState<Plan[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [searchQuery,setSearchQuery]=useState("")
  const [statusFilter,setStatusFilter]=useState("all")
  const [typeFilter,setTypeFilter]=useState("all")
  const [selectedPlan,setSelectedPlan]=useState<Plan|null>(null)
  const fetchPlans=async()=>{
    setLoading(true);setError("")
    try{
      const response=await fetch("/api/admin/plans?limit=500",{cache:"no-store"})
      const data=await response.json()
      if(!response.ok||!Array.isArray(data.plans))throw new Error(data.error||"Não foi possível carregar os planos.")
      setPlans(data.plans)
    }catch(err){setPlans([]);setError(err instanceof Error?err.message:"Não foi possível carregar os planos.")}
    finally{setLoading(false)}
  }
  useEffect(()=>{void fetchPlans()},[])
  const search=searchQuery.toLowerCase().trim()
  const filteredPlans=plans.filter(plan=>
    (!search||plan.userEmail?.toLowerCase().includes(search)||plan.userName?.toLowerCase().includes(search)) &&
    (statusFilter==="all"||(statusFilter==="review"?(!plan.adminStatus||plan.adminStatus==="review"):plan.adminStatus===statusFilter)) &&
    (typeFilter==="all"||plan.type===typeFilter))
  const count=(status:string)=>plans.filter(plan=>status==="review"?(!plan.adminStatus||plan.adminStatus==="review"):plan.adminStatus===status).length
  const value=(n:number)=>loading||error?"—":n
  const reset=()=>{setSearchQuery("");setStatusFilter("all");setTypeFilter("all")}
  return <AdminPage title="Planos gerados" description="Revise os registros de planos de treino e alimentação." actions={<button onClick={fetchPlans} disabled={loading} className={adminSecondary+" inline-flex gap-2 items-center"}><RefreshCw className={"h-4 w-4 "+(loading?"animate-spin":"")}/>Atualizar</button>}>
    <p className="text-xs text-slate-400">Indicadores sobre os até 500 planos retornados pela consulta.</p>
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
      <AdminMetric label="Planos na amostra" value={value(plans.length)} icon={ClipboardList}/>
      <AdminMetric label="Aprovados" value={value(count("good"))} icon={CheckCircle}/>
      <AdminMetric label="Para revisar" value={value(count("review"))} icon={Layers}/>
      <AdminMetric label="Reprovados" value={value(count("bad"))} icon={AlertCircle}/>
    </div>
    {error&&<AdminNotice onRetry={fetchPlans}>{error}</AdminNotice>}
    <div className={adminPanel+" p-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_180px]"}>
      <label className="relative"><span className="sr-only">Buscar plano por nome ou email</span><Search className="absolute left-3 top-3 h-4 w-4 text-slate-500"/><input className={adminInput+" pl-10"} placeholder="Buscar por nome ou email" value={searchQuery} onChange={e=>setSearchQuery(e.target.value)}/></label>
      <label><span className="sr-only">Tipo de plano</span><select className={adminInput} value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}><option value="all">Todos os tipos</option>{Object.entries(typeLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label><span className="sr-only">Status da revisão</span><select className={adminInput} value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">Todos os status</option>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    </div>
    <div className={adminPanel+" overflow-hidden"}>
      <div className="overflow-x-auto" tabIndex={0} aria-label="Tabela de planos, rolagem horizontal">
        <table className="w-full min-w-[680px] text-sm"><thead className="bg-white/[0.025] border-b border-white/[0.07] text-xs text-slate-400"><tr>{["Usuário","Tipo","Revisão","Dias","Criado em","Detalhes"].map(v=><th scope="col" key={v} className="px-4 py-3 text-left font-medium">{v}</th>)}</tr></thead>
          <tbody className="divide-y divide-white/[0.055]">
            {loading?<tr><td colSpan={6} role="status" className="p-10 text-center text-slate-400">Consultando planos...</td></tr>
            :filteredPlans.length===0?<tr><td colSpan={6}><AdminEmpty title={error?"Dados indisponíveis":"Nenhum plano encontrado"} description={error?"Tente atualizar a consulta.":"Planos gerados aparecerão nesta lista."} action={!error&&(search||statusFilter!=="all"||typeFilter!=="all")?<button className={adminSecondary} onClick={reset}>Limpar filtros</button>:undefined}/></td></tr>
            :filteredPlans.map(plan=><tr key={plan.id} className="hover:bg-white/[0.025]">
              <td className="px-4 py-4"><p className="font-medium text-white">{plan.userName||plan.userEmail||"Usuário"}</p>{plan.userName&&<p className="text-xs break-all text-slate-400">{plan.userEmail||"—"}</p>}</td>
              <td className="px-4 py-4 text-slate-300">{typeLabels[plan.type]||plan.type||"—"}</td><td className="px-4 py-4"><Status status={plan.adminStatus}/></td><td className="px-4 py-4 text-slate-300">{plan.weekDays??"—"}</td><td className="px-4 py-4 text-slate-400">{adminDate(plan.createdAt)}</td>
              <td className="px-4 py-4"><button className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={"Detalhes do plano de "+(plan.userName||plan.userEmail||plan.id)} onClick={()=>setSelectedPlan(plan)}><Eye className="h-4 w-4"/></button></td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <div className="flex justify-between gap-2 border-t border-white/[0.07] px-4 py-3 text-xs text-slate-400"><span>{loading?"Consultando...":filteredPlans.length+" plano(s) exibido(s)"}</span><span>Amostra: {loading?"—":plans.length} de até 500</span></div>
    </div>
    {selectedPlan&&<AdminDialog title="Detalhes do plano" onClose={()=>setSelectedPlan(null)}>
      <div className="mb-4 flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-lg font-semibold break-words">{selectedPlan.userName||"Usuário"}</p><p className="text-sm break-all text-slate-400">{selectedPlan.userEmail||"—"}</p></div><Status status={selectedPlan.adminStatus}/></div>
      <dl className="grid gap-3 sm:grid-cols-2">
        {[["Tipo",typeLabels[selectedPlan.type]||selectedPlan.type],["Dias de treino",selectedPlan.weekDays??"—"],["Calorias registradas",selectedPlan.calorias!=null?selectedPlan.calorias+" kcal/dia":"—"],["Criado em",adminDate(selectedPlan.createdAt,true)],["Atualizado em",adminDate(selectedPlan.updatedAt,true)]].map(([label,val])=><div key={label} className="rounded-xl bg-white/[0.025] border border-white/[0.06] p-3"><dt className="text-xs text-slate-400">{label}</dt><dd className="mt-1 text-sm">{val}</dd></div>)}
      </dl>
      {selectedPlan.macros&&<div className="mt-4"><h3 className="mb-2 text-sm font-medium text-slate-300">Macronutrientes registrados</h3><div className="grid grid-cols-3 gap-2">{[["Proteína",selectedPlan.macros.proteina],["Carboidratos",selectedPlan.macros.carboidratos],["Gorduras",selectedPlan.macros.gordura]].map(([label,val])=><div key={label} className="rounded-xl bg-white/[0.025] p-3 min-w-0"><p className="text-xs break-words text-slate-400">{label}</p><p className="text-white font-semibold mt-1">{typeof val==="number"?val+" g":"—"}</p></div>)}</div></div>}
      {selectedPlan.adminNotes&&<div className="rounded-xl border border-white/[0.06] bg-white/[0.025] mt-4 p-3"><p className="text-xs text-slate-400">Notas administrativas</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{selectedPlan.adminNotes}</p></div>}
      {selectedPlan.userId&&<Link href={"/admin/users/"+encodeURIComponent(selectedPlan.userId)} className={adminSecondary+" mt-5 inline-block"}>Abrir usuário</Link>}
    </AdminDialog>}
  </AdminPage>
}
