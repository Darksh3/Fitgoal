"use client"

import { useEffect, useState } from "react"
import { Trash2, Check, Archive, Mail, Calendar, Phone, RefreshCw, MessageSquare, Inbox } from "lucide-react"
import { AdminPage, AdminEmpty, AdminNotice, AdminLoading, AdminDialog, adminPanel, adminSecondary, adminDate } from "@/components/admin/admin-ui"

interface Feedback {
  id: string
  userId: string
  email: string
  userName: string
  feedbackText: string
  userPhone?: string
  status: "new"|"read"|"archived"
  createdAt: unknown
}
const filters=[["all","Todos"],["new","Novos"],["read","Lidos"],["archived","Arquivados"]] as const
const labels:Record<string,string>={new:"Novo",read:"Lido",archived:"Arquivado"}

export default function AdminFeedbackPage(){
  const [error,setError]=useState("")
  const [loading,setLoading]=useState(true)
  const [feedbacks,setFeedbacks]=useState<Feedback[]>([])
  const [filter,setFilter]=useState<"all"|"new"|"read"|"archived">("all")
  const [busy,setBusy]=useState<string|null>(null)
  const [toDelete,setToDelete]=useState<Feedback|null>(null)
  const fetchFeedbacks=async()=>{
    setLoading(true);setError("")
    try{
      const response=await fetch("/api/admin/get-feedback",{cache:"no-store"})
      const data=await response.json()
      if(!response.ok||!Array.isArray(data))throw new Error("Não foi possível carregar os feedbacks.")
      setFeedbacks(data)
    }catch(err){setFeedbacks([]);setError(err instanceof Error?err.message:"Não foi possível carregar os feedbacks.")}
    finally{setLoading(false)}
  }
  useEffect(()=>{void fetchFeedbacks()},[])
  const updateStatus=async(feedbackId:string,status:"read"|"archived")=>{
    setBusy(feedbackId);setError("")
    try{
      const response=await fetch("/api/admin/update-feedback-status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({feedbackId,status})})
      if(!response.ok)throw new Error("Não foi possível atualizar o status.")
      setFeedbacks(old=>old.map(f=>f.id===feedbackId?{...f,status}:f));window.dispatchEvent(new Event("fitgoal:feedback-updated"))
    }catch(err){setError(err instanceof Error?err.message:"Não foi possível atualizar o status.")}
    finally{setBusy(null)}
  }
  const deleteFeedback=async()=>{
    if(!toDelete)return
    const feedbackId=toDelete.id
    setBusy(feedbackId);setError("")
    try{
      const response=await fetch("/api/admin/delete-feedback",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({feedbackId})})
      if(!response.ok)throw new Error("Não foi possível excluir o feedback.")
      setFeedbacks(old=>old.filter(f=>f.id!==feedbackId));setToDelete(null);window.dispatchEvent(new Event("fitgoal:feedback-updated"))
    }catch(err){setError(err instanceof Error?err.message:"Não foi possível excluir o feedback.");setToDelete(null)}
    finally{setBusy(null)}
  }
  const filtered=filter==="all"?feedbacks:feedbacks.filter(f=>f.status===filter)
  const statusTone=(status:string)=>status==="new"?"bg-indigo-400/10 text-indigo-200":status==="read"?"bg-lime-400/10 text-lime-200":"bg-white/5 text-slate-300"
  return <AdminPage title="Feedback" description="Leia, organize e arquive as mensagens enviadas pelos clientes." actions={<button disabled={loading||!!busy} onClick={fetchFeedbacks} className={adminSecondary+" inline-flex items-center gap-2"}><RefreshCw className={"h-4 w-4 "+(loading?"animate-spin":"")}/>Atualizar</button>}>
    {error&&<AdminNotice onRetry={fetchFeedbacks}>{error}</AdminNotice>}
    <div className="flex flex-wrap gap-2" aria-label="Filtrar feedbacks">
      {filters.map(([value,label])=><button key={value} aria-pressed={filter===value} onClick={()=>setFilter(value)} className={"rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors border "+(filter===value?"border-lime-300/20 bg-lime-300 text-[#172005]":"border-white/[0.08] bg-white/[0.025] text-slate-300 hover:bg-white/[0.07]")}>{label}<span className="ml-2 tabular-nums opacity-75">{loading||error&&!feedbacks.length?"—":value==="all"?feedbacks.length:feedbacks.filter(f=>f.status===value).length}</span></button>)}
    </div>
    {loading?<AdminLoading label="Consultando mensagens..."/>:filtered.length===0?<div className={adminPanel}><AdminEmpty title={error?"Dados indisponíveis":"Nenhum feedback nesta caixa"} description={error?"Atualize a consulta para tentar novamente.":filter==="all"?"As mensagens dos clientes serão reunidas aqui.":"Selecione outra caixa para ver as demais mensagens."} icon={Inbox}/></div>:
    <div className="grid grid-cols-1 2xl:grid-cols-2 gap-4">
      {filtered.map(f=><article key={f.id} className={adminPanel+" min-w-0 p-5 space-y-4"}>
        <header className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3"><div className="rounded-xl bg-indigo-400/10 p-3 text-indigo-300"><MessageSquare className="h-5 w-5"/></div><div className="min-w-0"><h2 className="font-semibold text-white break-words">{f.userName||"Sem nome"}</h2><p className="text-xs text-slate-400 break-all">{f.email||"—"}</p></div></div>
          <span className={"shrink-0 rounded-full px-2.5 py-1 text-xs font-medium "+statusTone(f.status)}>{labels[f.status]||f.status}</span>
        </header>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400"><span className="inline-flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5"/> {adminDate(f.createdAt,true)}</span>{f.email&&<a className="inline-flex items-center gap-1.5 text-indigo-200 hover:underline" href={"mailto:"+f.email}><Mail className="h-3.5 w-3.5"/> Email</a>}{f.userPhone&&<a className="inline-flex items-center gap-1.5 text-indigo-200 hover:underline" href={"tel:"+f.userPhone}><Phone className="h-3.5 w-3.5"/> {f.userPhone}</a>}</div>
        <div className="rounded-xl bg-white/[0.025] border border-white/[0.06] p-4"><p className="text-sm leading-relaxed text-slate-200 whitespace-pre-wrap break-words">{f.feedbackText}</p></div>
        <footer className="flex flex-wrap gap-2">
          {f.status!=="read"&&<button disabled={!!busy} onClick={()=>updateStatus(f.id,"read")} className={adminSecondary+" inline-flex items-center gap-2"}><Check className="h-4 w-4"/>Marcar como lido</button>}
          {f.status!=="archived"&&<button disabled={!!busy} onClick={()=>updateStatus(f.id,"archived")} className={adminSecondary+" inline-flex items-center gap-2"}><Archive className="h-4 w-4"/>Arquivar</button>}
          <button disabled={!!busy} onClick={()=>setToDelete(f)} className="ml-auto inline-flex items-center gap-2 rounded-xl border border-red-400/20 px-3 py-2 text-sm text-red-300 hover:bg-red-400/10 disabled:opacity-50"><Trash2 className="h-4 w-4"/>Excluir</button>
        </footer>
      </article>)}
    </div>}
    {toDelete&&<AdminDialog title="Excluir feedback?" onClose={()=>{if(!busy)setToDelete(null)}}><p className="text-sm text-slate-300">A mensagem de {toDelete.userName||toDelete.email||"este usuário"} será removida permanentemente.</p><div className="mt-6 flex justify-end gap-2"><button disabled={!!busy} onClick={()=>setToDelete(null)} className={adminSecondary}>Cancelar</button><button disabled={!!busy} onClick={deleteFeedback} className="rounded-xl bg-red-500 px-4 py-2.5 font-medium text-white hover:bg-red-400 disabled:opacity-50">{busy?"Excluindo...":"Excluir mensagem"}</button></div></AdminDialog>}
  </AdminPage>
}
