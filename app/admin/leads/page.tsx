"use client"

import { useEffect, useState } from "react"
import { ArrowUpRight, ClipboardCopy, Download, Eye, RefreshCw, Search, Users, UserCheck, Filter, Percent } from "lucide-react"
import { AdminPage, AdminMetric, AdminNotice, AdminEmpty, AdminDialog, adminPanel, adminInput, adminSecondary, adminDate, safeCsvCell } from "@/components/admin/admin-ui"

interface Lead {
  id: string
  email: string
  name?: string
  firstName?: string
  phone?: string
  whatsapp?: string
  dateSource?: string
  stage?: string
  goal?: string
  primaryGoals?: string[]
  utm_source?: string
  utm_campaign?: string
  createdAt?: string
  hasPaid?: boolean
}

const stageLabels: Record<string,string> = {
  trial:"Trial ativado", novo:"Novo", qualified:"Qualificado", contacted:"Contatado", proposta:"Proposta", cliente:"Cliente",
  perdido:"Perdido", quiz_completed:"Quiz completo", payment_completed:"Pagamento registrado",
}
function Stage({ stage }: { stage?: string }) {
  const tone = stage === "cliente" || stage === "payment_completed" ? "bg-lime-400/10 text-lime-200"
    : stage === "perdido" ? "bg-red-500/10 text-red-300"
    : stage === "qualified" ? "bg-indigo-400/10 text-indigo-200"
    : stage === "contacted" || stage === "proposta" ? "bg-amber-400/10 text-amber-200"
    : "bg-white/5 text-slate-300"
  return <span className={"inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium "+tone}>{stageLabels[stage || ""] || stage || "Novo"}</span>
}
function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href=url; link.download=filename; link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}

export default function LeadsPage() {
  const [leads,setLeads]=useState<Lead[]>([])
  const [total,setTotal]=useState(0)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  const [actionError,setActionError]=useState("")
  const [exporting,setExporting]=useState(false)
  const [searchQuery,setSearchQuery]=useState("")
  const [selectedStage,setSelectedStage]=useState("all")
  const [selectedLeads,setSelectedLeads]=useState<Set<string>>(new Set())
  const [detail,setDetail]=useState<Lead|null>(null)

  const fetchLeads=async()=>{
    setLoading(true);setError("");setNotice("");setActionError("");setSelectedLeads(new Set())
    try{
      const response=await fetch("/api/admin/leads?limit=100",{cache:"no-store"})
      const data=await response.json()
      if(!response.ok || !Array.isArray(data.leads)) throw new Error(data.error||"Não foi possível consultar os leads.")
      setLeads(data.leads);setTotal(Number.isInteger(data.total)?data.total:data.leads.length)
    }catch(err){setLeads([]);setTotal(0);setError(err instanceof Error?err.message:"Não foi possível consultar os leads.")}
    finally{setLoading(false)}
  }
  useEffect(()=>{void fetchLeads()},[])
  const search=searchQuery.toLowerCase().trim()
  const filteredLeads=leads.filter(lead=>
    (!search || [lead.email,lead.name,lead.firstName,lead.phone].some(v=>v?.toLowerCase().includes(search))) &&
    (selectedStage==="all" || (lead.stage||"novo")===selectedStage)
  )
  const selectedRows=filteredLeads.filter(lead=>selectedLeads.has(lead.id))
  const selectedAll=filteredLeads.length>0&&filteredLeads.every(lead=>selectedLeads.has(lead.id))
  const toggleAll=()=>setSelectedLeads(old=>{
    const next=new Set(old)
    filteredLeads.forEach(lead=>selectedAll?next.delete(lead.id):next.add(lead.id))
    return next
  })
  const toggleLead=(id:string)=>setSelectedLeads(old=>{const next=new Set(old); next.has(id)?next.delete(id):next.add(id);return next})
  const resetFilters=()=>{setSearchQuery("");setSelectedStage("all");setSelectedLeads(new Set())}

  const exportEmails=async(copy:boolean)=>{
    setExporting(true);setNotice("");setActionError("")
    try{
      if(selectedRows.length){
        const emails=[...new Set(selectedRows.map(lead=>lead.email).filter(Boolean))]
        if(copy){await navigator.clipboard.writeText(emails.join("; "));setNotice(emails.length+" email(s) selecionado(s) copiado(s).")}
        else{downloadFile(new Blob([["Email",...emails].map(safeCsvCell).join("\r\n")],{type:"text/csv;charset=utf-8"}),"emails_leads_selecionados.csv");setNotice("CSV dos leads selecionados exportado.")}
      }else{
        const response=await fetch("/api/admin/export-emails?type=leads&format="+(copy?"json":"csv"),{cache:"no-store"})
        if(!response.ok)throw new Error("Não foi possível exportar os emails.")
        if(copy){
          const data=await response.json()
          if(!Array.isArray(data.emails))throw new Error("Resposta inválida ao consultar emails.")
          await navigator.clipboard.writeText(data.emails.join("; "))
          setNotice(data.emails.length+" email(s) da base copiado(s).")
        }else{downloadFile(await response.blob(),"emails_leads_"+new Date().toISOString().split("T")[0]+".csv");setNotice("CSV de emails da base exportado.")}
      }
    }catch(err){setNotice("");setActionError(err instanceof Error?err.message:"Falha ao exportar emails.")}
    finally{setExporting(false)}
  }
  const paid=leads.filter(lead=>lead.hasPaid===true).length
  const visibleValue=(v:number|string)=>loading||error?"—":v
  return <AdminPage title="Leads" description="Acompanhe os contatos recentes e os estágios de aquisição." actions={<button type="button" onClick={fetchLeads} disabled={loading} className={adminSecondary+" flex items-center gap-2"}><RefreshCw className={"h-4 w-4 "+(loading?"animate-spin":"")}/>Atualizar</button>}>
    <p className="text-xs text-slate-400">Indicadores dos até 100 registros mais recentes · pagamentos conforme registros internos, sem conciliação.</p>
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <AdminMetric label="Leads registrados" value={visibleValue(total)} icon={Users}/>
      <AdminMetric label="Marcados como pagos" value={visibleValue(paid)} icon={UserCheck}/>
      <AdminMetric label="Qualificados sem pagamento" value={visibleValue(leads.filter(l=>!l.hasPaid&&l.stage==="qualified").length)} icon={Filter}/>
      <AdminMetric label="Conversão registrada" value={visibleValue(leads.length?Math.round(paid/leads.length*100)+"%":"—")} icon={Percent}/>
    </div>
    {error&&<AdminNotice onRetry={fetchLeads}>{error}</AdminNotice>}
    {actionError&&<AdminNotice>{actionError}</AdminNotice>}
    {notice&&<AdminNotice tone="success">{notice}</AdminNotice>}
    <div className={adminPanel+" p-4"}>
      <div className="flex flex-col gap-3 xl:flex-row">
        <label className="relative min-w-0 flex-1"><span className="sr-only">Pesquisar leads</span><Search className="absolute left-3 top-3 h-4 w-4 text-slate-500"/><input className={adminInput+" pl-10"} placeholder="Nome, email ou telefone" value={searchQuery} onChange={e=>{setSearchQuery(e.target.value);setSelectedLeads(new Set())}}/></label>
        <label className="min-w-0 xl:max-w-56"><span className="sr-only">Estágio</span><select value={selectedStage} onChange={e=>{setSelectedStage(e.target.value);setSelectedLeads(new Set())}} className={adminInput}><option value="all">Todos os estágios</option>{Object.entries(stageLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        <div className="flex flex-wrap gap-2">
          <button disabled={loading||exporting} onClick={()=>exportEmails(false)} className={adminSecondary+" inline-flex items-center gap-2"}><Download className="h-4 w-4"/>CSV {selectedRows.length?"selecionados":"da base"}</button>
          <button disabled={loading||exporting} onClick={()=>exportEmails(true)} className={adminSecondary+" inline-flex items-center gap-2"}><ClipboardCopy className="h-4 w-4"/>Copiar emails</button>
        </div>
      </div>
      {selectedRows.length>0&&<p role="status" className="mt-3 text-xs text-indigo-200">{selectedRows.length} selecionado(s) para exportação</p>}
    </div>
    <div className={adminPanel+" overflow-hidden"}>
      <div className="overflow-x-auto" tabIndex={0} aria-label="Tabela de leads, rolagem horizontal">
        <table className="w-full min-w-[750px] text-sm">
          <thead className="border-b border-white/[0.07] bg-white/[0.025] text-xs text-slate-400">
            <tr>{["","Contato","Estágio","Objetivo","Campanha","Data",""].map((label,i)=><th scope="col" key={i} className="px-4 py-3 text-left font-medium">{i===0?<input type="checkbox" aria-label="Selecionar todos os leads visíveis" checked={selectedAll} disabled={!filteredLeads.length} onChange={toggleAll}/>:i===6?<span className="sr-only">Ver detalhes</span>:label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-white/[0.055]">
            {loading?<tr><td colSpan={7} className="p-10 text-center text-slate-400" role="status">Consultando leads...</td></tr>
            :filteredLeads.length===0?<tr><td colSpan={7}><AdminEmpty title={error?"Dados indisponíveis":"Nenhum lead encontrado"} description={error?"Tente atualizar a consulta.":search||selectedStage!=="all"?"Ajuste os filtros para ampliar a pesquisa.":"Os novos contatos aparecerão aqui após o cadastro."} action={!error&&(search||selectedStage!=="all")?<button onClick={resetFilters} className={adminSecondary}>Limpar filtros</button>:undefined}/></td></tr>
            :filteredLeads.map(lead=><tr key={lead.id} className="hover:bg-white/[0.025]">
              <td className="px-4 py-4"><input type="checkbox" aria-label={"Selecionar "+(lead.name||lead.email)} checked={selectedLeads.has(lead.id)} onChange={()=>toggleLead(lead.id)}/></td>
              <td className="px-4 py-4"><p className="font-medium text-white">{lead.name||lead.firstName||"Sem nome"}</p><p className="text-xs text-slate-400 break-all">{lead.email||"—"}</p></td>
              <td className="px-4 py-4"><Stage stage={lead.stage}/></td><td className="px-4 py-4 text-slate-300">{lead.goal||lead.primaryGoals?.[0]||"—"}</td>
              <td className="px-4 py-4 text-slate-300">{lead.utm_campaign||"—"}</td><td className="px-4 py-4 text-slate-400">{adminDate(lead.createdAt)}</td>
              <td className="px-4 py-4"><button onClick={()=>setDetail(lead)} aria-label={"Ver detalhes de "+(lead.name||lead.email)} className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white"><Eye className="h-4 w-4"/></button></td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap justify-between gap-2 border-t border-white/[0.07] px-4 py-3 text-xs text-slate-400"><span>{loading?"Consultando...":filteredLeads.length+" lead(s) exibido(s)"}</span><span>Amostra: {loading?"—":leads.length} de {total}</span></div>
    </div>
    {detail&&<AdminDialog title="Detalhes do lead" onClose={()=>setDetail(null)}>
      <div className="mb-4 flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="text-lg font-semibold break-words">{detail.name||detail.firstName||"Sem nome"}</h3><p className="text-sm break-all text-slate-400">{detail.email||"—"}</p></div><Stage stage={detail.stage}/></div>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">{[["Telefone",detail.phone||"—"],["Objetivo",detail.goal||detail.primaryGoals?.join(", ")||"—"],["Origem",detail.utm_source||"—"],["Campanha",detail.utm_campaign||"—"],[detail.dateSource==="activity"?"Primeira atividade registrada":"Cadastro",adminDate(detail.createdAt,true)],["Pagamento registrado",detail.hasPaid===true?"Sim":detail.hasPaid===false?"Não":"Não informado"]].map(([label,value])=><div className="rounded-xl border border-white/5 bg-white/[0.02] p-3" key={label}><dt className="text-xs text-slate-400">{label}</dt><dd className="mt-1 text-sm break-words text-white">{value}</dd></div>)}</dl>
      {detail.whatsapp&&<a href={detail.whatsapp} target="_blank" rel="noopener noreferrer" className={adminSecondary+" inline-flex items-center gap-2 mt-5 mr-2"}>WhatsApp<ArrowUpRight className="h-4 w-4"/></a>}
      {detail.email&&<a href={"mailto:"+detail.email} className={adminSecondary+" inline-flex items-center gap-2 mt-5"}>Abrir email<ArrowUpRight className="h-4 w-4"/></a>}
    </AdminDialog>}
  </AdminPage>
}
