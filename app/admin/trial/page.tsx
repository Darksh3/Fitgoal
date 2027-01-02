"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowRight, CalendarDays, CheckCircle2, Gift, Mail, Search, UserRound } from "lucide-react"
import { AdminPage, AdminDialog, AdminNotice, AdminLoading, AdminMetric, adminDate, adminPanel, adminInput, adminPrimary, adminSecondary } from "@/components/admin/admin-ui"

interface LeadInfo {
  found: boolean
  leadId: string | null
  userId?: string | null
  email: string
  name: string | null
  hasPaid: boolean
  hasTrialActivated: boolean
  expirationDate?: string | null
  accessStatus?: "trial" | "paid" | "expired" | "blocked" | "inactive" | "unknown"
  authState?: "unlinked" | "blocked" | "verified" | "unverified"
  quizComplete?: boolean
  quizData: Record<string, unknown>
}
interface ActivationResult {
  success: boolean
  userId: string
  email: string
  name: string | null
  isNewUser: boolean
  expirationDate: string
  plansGenerated: boolean
  plansError: string | null
}
const quizLabels: Record<string, string> = {
  goal: "Objetivo", weight: "Peso atual (kg)", targetWeight: "Peso alvo (kg)", height: "Altura (cm)", age: "Idade", gender: "Gênero",
  activityLevel: "Nível de atividade", workoutTime: "Tempo de treino", workoutDays: "Dias de treino/semana", workoutLocation: "Local de treino",
  fitnessLevel: "Experiência", dietaryRestrictions: "Restrições alimentares",
}
function displayValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(displayValue).filter(Boolean).join(", ") || "Nenhuma"
  if (value == null) return "—"
  if (typeof value === "object") return JSON.stringify(value)
  if (typeof value === "boolean") return value ? "Sim" : "Não"
  return String(value)
}
async function requestTrial(body: Record<string, unknown>) {
  const response = await fetch("/api/admin/activate-trial", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body), cache:"no-store" })
  const data = await response.json().catch(()=>null)
  if (!response.ok || !data) throw new Error(data?.error || "Não foi possível concluir a operação.")
  return data
}

export default function TrialPage() {
  const [email, setEmail] = useState("")
  const [days, setDays] = useState("15")
  const [lead, setLead] = useState<LeadInfo | null>(null)
  const [result, setResult] = useState<ActivationResult | null>(null)
  const [pending, setPending] = useState<"lookup" | "activate" | "email" | null>(null)
  const [error, setError] = useState("")
  const [emailSent,setEmailSent] = useState(false)
  const [confirm,setConfirm] = useState<"activate" | "email" | null>(null)
  const safeDays = Number(days)
  const validDays = Number.isInteger(safeDays) && safeDays >= 1 && safeDays <= 90
  const isExtension = Boolean(lead?.hasPaid || lead?.hasTrialActivated)
  const actionLabel = isExtension ? "Estender acesso" : "Conceder trial gratuito"

  function clearLookup() { setLead(null); setResult(null); setError(""); setEmailSent(false) }
  async function lookup() {
    if (!email.trim() || pending) return
    clearLookup(); setPending("lookup")
    try { setLead(await requestTrial({ email:email.trim(), action:"lookup" })) }
    catch(e) { setError(e instanceof Error ? e.message : "Falha ao consultar conta.") }
    finally { setPending(null) }
  }
  async function activate() {
    if (!lead || !validDays || pending) return
    setPending("activate"); setError(""); setEmailSent(false)
    try {
      const data: ActivationResult = await requestTrial({ email:lead.email, action:isExtension?"extend":"activate", userId:lead.userId, days:safeDays })
      if (!data.success || !data.userId) throw new Error("A confirmação não foi recebida. Consulte a conta antes de tentar novamente.")
      setResult(data)
    } catch(e) { setError(e instanceof Error ? e.message : "Não foi possível confirmar a operação. Consulte novamente antes de repetir.") }
    finally { setPending(null); setConfirm(null) }
  }
  async function sendEmail() {
    if (!result || pending || emailSent) return
    setPending("email"); setError("")
    try {
      const data = await requestTrial({ email:result.email, userId:result.userId, action:"send-email" })
      if (!data.success) throw new Error("Não foi possível confirmar o envio.")
      setEmailSent(true)
    } catch(e) { setError(e instanceof Error? e.message : "Não foi possível enviar o email.") }
    finally { setPending(null);setConfirm(null) }
  }

  return <AdminPage title="Trial gratuito" description="Consulte a conta, conceda dias de acesso ou estenda um plano elegível.">
    <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
      <div className="min-w-0 space-y-5">
        <form onSubmit={e=>{e.preventDefault();void lookup()}} className={adminPanel+" space-y-4 p-5 sm:p-6"}>
          <div className="flex items-center gap-3"><div className="rounded-xl bg-indigo-400/10 p-3"><Search className="h-5 w-5 text-indigo-300"/></div><div><h2 className="font-semibold text-white">Localizar conta</h2><p className="text-sm text-slate-400">Busque pelo email exato do cliente.</p></div></div>
          <label htmlFor="trial-email" className="block text-sm font-medium text-slate-300">Email cadastrado</label>
          <div className="flex flex-col gap-2 sm:flex-row"><input id="trial-email" type="email" required maxLength={254} value={email} autoComplete="off" onChange={e=>{setEmail(e.target.value);clearLookup()}} disabled={!!pending} placeholder="cliente@exemplo.com" className={adminInput}/><button type="submit" disabled={!!pending||!email.trim()} className={adminPrimary+" shrink-0 inline-flex items-center justify-center gap-2"}><Search className="h-4 w-4"/>{pending==="lookup"?"Buscando...":"Buscar"}</button></div>
        </form>
        {error&&<AdminNotice>{error}{pending===null&&!result&&<p className="mt-1">Se a operação anterior ficou sem confirmação, consulte a conta novamente antes de conceder mais dias.</p>}</AdminNotice>}
        {pending==="lookup"&&<AdminLoading label="Consultando cadastro e histórico..."/>}
        {lead&&!result&&<div className={adminPanel+" space-y-5 p-5 sm:p-6"}>
          <div className="flex flex-wrap items-start gap-3 justify-between"><div className="flex items-center gap-3 min-w-0"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-400/10 text-indigo-200"><UserRound className="h-5 w-5"/></span><div className="min-w-0"><h2 className="text-lg font-semibold break-words text-white">{lead.name||(!lead.found?"Novo cadastro":"Conta sem nome")}</h2><p className="break-all text-sm text-slate-400">{lead.email}</p></div></div><div className="flex flex-wrap gap-2">{lead.hasPaid&&<span className="rounded-full bg-lime-400/10 px-3 py-1 text-xs text-lime-200">Histórico de assinatura</span>}{lead.accessStatus==="trial"?<span className="rounded-full bg-lime-400/10 px-3 py-1 text-xs text-lime-200">Trial ativo</span>:lead.hasTrialActivated?<span className="rounded-full bg-amber-400/10 px-3 py-1 text-xs text-amber-200">Histórico de trial</span>:lead.found&&<span className="rounded-full bg-white/[0.06] px-3 py-1 text-xs text-slate-300">Trial não ativado</span>}{!lead.found&&<span className="rounded-full bg-white/[0.06] px-3 py-1 text-xs text-slate-300">Sem cadastro</span>}</div></div>
          {!lead.found&&<AdminNotice tone="warning">Não existe cadastro ou lead desse email. Conceder o trial criará uma conta de acesso; o cliente ainda precisará concluir o quiz.</AdminNotice>}
          {lead.found&&<div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-white/[0.035] p-4"><p className="text-xs text-slate-400">Conta de login</p><p className="mt-1 font-medium text-white">{({verified:"E-mail confirmado",unverified:"E-mail aguardando confirmação",unlinked:"Sem login vinculado",blocked:"Login bloqueado"} as const)[lead.authState||"unlinked"]}</p></div><div className="rounded-xl bg-white/[0.035] p-4"><p className="text-xs text-slate-400">Quiz</p><p className="mt-1 font-medium text-white">{lead.quizComplete?"Perfil registrado":"Perfil pendente"}</p></div></div>}
          {lead.expirationDate&&<div className="rounded-xl bg-white/[0.035] p-4"><p className="text-xs text-slate-400">Vencimento registrado</p><p className="mt-1 font-medium text-white">{adminDate(lead.expirationDate)}</p></div>}
          {Object.entries(lead.quizData||{}).some(([key,value])=>key in quizLabels&&value!=null)&&<details className="rounded-xl border border-white/[0.08] p-4"><summary className="cursor-pointer text-sm font-medium text-slate-200">Informações registradas do quiz</summary><div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">{Object.entries(lead.quizData).filter(([key,value])=>key in quizLabels&&value!=null).map(([key,value])=><div key={key} className="rounded-xl bg-white/[0.035] p-3 min-w-0"><p className="text-xs text-slate-400">{quizLabels[key]}</p><p className="mt-1 break-words text-sm text-white">{displayValue(value)}</p></div>)}</div></details>}
          {isExtension&&<AdminNotice tone="warning">Existe histórico de acesso. O servidor só permitirá extensão de um plano elegível; ela não cria uma nova assinatura nem registra uma venda.</AdminNotice>}
          <div className="border-t border-white/[0.08] pt-5 space-y-3"><label htmlFor="trial-days" className="block font-medium text-sm text-slate-300">Dias de acesso</label><div className="flex flex-wrap gap-2">{[7,15,30,60,90].map(n=><button key={n} type="button" aria-pressed={days===String(n)} onClick={()=>setDays(String(n))} disabled={!!pending} className={days===String(n)?adminPrimary:adminSecondary}>{n} dias</button>)}</div><input id="trial-days" type="number" min={1} max={90} step={1} value={days} onChange={e=>setDays(e.target.value)} disabled={!!pending} className={adminInput+" max-w-[180px]"}/><p className="text-xs text-slate-400">Entre 1 e 90 dias.</p><button type="button" disabled={!validDays||!!pending} onClick={()=>setConfirm("activate")} className={adminPrimary+" w-full flex items-center justify-center gap-2"}><Gift className="h-4 w-4"/>{pending==="activate"?"Processando...":actionLabel}</button></div>
        </div>}
        {result&&<div className={adminPanel+" p-5 sm:p-6 space-y-5"}>
          <div className="flex gap-3 items-start"><span className="rounded-xl bg-lime-400/10 p-3 text-lime-300"><CheckCircle2 className="h-6 w-6"/></span><div><h2 className="font-semibold text-xl text-white">Acesso confirmado</h2><p className="text-slate-400 text-sm mt-1 break-all">{result.email}</p></div></div>
          <div className="grid gap-3 sm:grid-cols-2"><AdminMetric label="Válido até" value={adminDate(result.expirationDate)} icon={CalendarDays}/><AdminMetric label="Treino e dieta" value={result.plansGenerated?"Disponíveis":"Pendentes"} icon={CheckCircle2}/></div>
          {result.plansError&&<AdminNotice tone="warning">{result.plansError}</AdminNotice>}
          <p className="text-sm leading-relaxed text-slate-300">O cliente entra com a senha pessoal. Se ainda não tiver uma, deve usar "Esqueceu a senha?" no login. Senhas não são exibidas nem enviadas pelo painel.</p>
          {emailSent?<AdminNotice tone="success">Envio de email aceito pelo provedor.</AdminNotice>:<button type="button" onClick={()=>setConfirm("email")} disabled={!!pending} className={adminPrimary+" flex w-full items-center justify-center gap-2"}><Mail className="h-4 w-4"/>{pending==="email"?"Enviando...":"Enviar email de acesso"}</button>}
          <div className="grid gap-2 sm:grid-cols-2"><Link className={adminSecondary+" flex justify-center items-center gap-2"} href={"/admin/users/"+encodeURIComponent(result.userId)}>Ver conta <ArrowRight className="h-4 w-4"/></Link><button disabled={!!pending} onClick={()=>{setEmail("");clearLookup()}} className={adminSecondary}>Consultar outra conta</button></div>
        </div>}
      </div>
      <aside className={adminPanel+" h-fit space-y-4 p-5 sm:p-6"}>
        <div className="flex items-center gap-3"><span className="rounded-xl bg-lime-400/10 p-3"><Gift className="h-5 w-5 text-lime-300"/></span><h2 className="font-semibold text-white">Controle de acesso</h2></div>
        <ul className="space-y-3 text-sm text-slate-300 list-disc pl-4 leading-relaxed"><li>O trial não conta como receita ou assinatura paga.</li><li>Extensões preservam o tipo do plano e os registros de pagamento.</li><li>A conta é validada pelo servidor antes de qualquer alteração.</li><li>O envio de email é uma ação separada; confirme após revisar o acesso.</li></ul>
      </aside>
    </div>
    {confirm&&<AdminDialog title={confirm==="activate"?actionLabel+"?":"Enviar email de acesso?"} onClose={()=>{if(!pending)setConfirm(null)}}><p className="text-sm text-slate-300 leading-relaxed">{confirm==="activate"?`Confirme ${safeDays} dias de acesso para ${lead?.email}. Esta ação altera o cadastro no banco de dados.`:`O email será enviado a ${result?.email}.`}</p><div className="flex justify-end gap-2 mt-6"><button className={adminSecondary} onClick={()=>setConfirm(null)} disabled={!!pending}>Cancelar</button><button className={adminPrimary} onClick={confirm==="activate"?activate:sendEmail} disabled={!!pending}>{pending?"Processando...":"Confirmar"}</button></div></AdminDialog>}
  </AdminPage>
}
