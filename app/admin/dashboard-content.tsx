"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowUpRight, BarChart3, TrendingUp, Users, Wallet, AlertCircle, Gift, Layers, Lightbulb, RefreshCw, Cpu, CreditCard, UserRound, ChevronRight } from "lucide-react"
import { Card } from "@/components/ui/card"

type Overview = {
  recurring?: {active:number;canceled:number;mrr:number;upcomingCount:number;upcomingValue:number;review:number};
  totalLeads: number; paidLeads: number; conversionRate: number | null;
  totalUsers: number; activePaid: number; activeTrials: number; accessUnknown: number;
  revenue7d: number | null; failedPayments7d: number; paymentDataIssues: number;
  excludedTestPayments: number; undatedFailed: number; timestamp: string;
  leadDays: { day: string; endDay: string; count: number }[]; undatedLeads: number; period: {from:string;to:string;label:string}; periodLeads:number; periodPaidLeads:number; periodConversionRate:number|null;
}
const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const panel = "rounded-2xl border border-white/[0.08] bg-[#121521] shadow-[0_12px_36px_rgba(0,0,0,0.14)]"
const number = (value: number) => value.toLocaleString("pt-BR")
const dayLabel = (value: string) => new Date(value+"T12:00:00-03:00").toLocaleDateString("pt-BR", {day:"2-digit",month:"2-digit",timeZone:"America/Sao_Paulo"})

function LeadActivity({ data }: { data: Overview }) {
  const max = Math.max(1, ...data.leadDays.map(d=>d.count))
  const total = data.leadDays.reduce((sum,d)=>sum+d.count,0)
  return <Card className={panel+" p-5 sm:p-6 min-w-0"}>
    <div className="flex items-start justify-between gap-3">
      <div><h2 className="font-semibold text-white">Novos leads</h2><p className="text-sm text-slate-400 mt-1">{data.period.label} · {dayLabel(data.period.from)}–{dayLabel(data.period.to)}</p></div>
      <div className="text-right"><p className="text-3xl font-semibold tabular-nums text-white">{number(total)}</p><span className="text-xs text-slate-400">com data registrada</span></div>
    </div>
    <div className="overflow-x-auto"><div style={{minWidth:Math.max(240,data.leadDays.length*34)}}><div className="relative mt-5 h-44 border-b border-white/10">
      <div aria-hidden className="absolute inset-0 flex flex-col justify-between pointer-events-none"><div className="border-t border-dashed border-white/[0.075]"/><div className="border-t border-dashed border-white/[0.075]"/><div className="border-t border-dashed border-white/[0.075]"/></div>
      <div className="relative h-full grid gap-2 px-2 items-end" style={{gridTemplateColumns:"repeat("+data.leadDays.length+",minmax(0,1fr))"}}>
        {data.leadDays.map(d=><div className="h-full flex flex-col justify-end items-center min-w-0" key={d.day} role="img" aria-label={dayLabel(d.day)+": "+number(d.count)+" leads"}>
          <span className="text-xs text-slate-300 tabular-nums mb-1">{number(d.count)}</span>
          <div title={dayLabel(d.day)+": "+d.count+" leads"} className="w-full max-w-11 rounded-t-md bg-gradient-to-t from-indigo-700 to-violet-400" style={{height:(d.count/max*80)+"%"}}/>
        </div>)}
      </div>
    </div>
    <div className="grid gap-2 px-2 mt-2 text-[10px] sm:text-xs text-slate-400 text-center" style={{gridTemplateColumns:"repeat("+data.leadDays.length+",minmax(0,1fr))"}}>{data.leadDays.map(d=><span key={d.day}>{dayLabel(d.day)}{d.endDay!==d.day?"–"+dayLabel(d.endDay):""}</span>)}</div></div></div>
    {data.undatedLeads>0 && <p className="mt-3 text-xs text-amber-200/90">{number(data.undatedLeads)} lead(s) sem data fora do gráfico.</p>}
  </Card>
}

export function DashboardContent() {
  const [data, setData] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [period,setPeriod]=useState("7")
  const [from,setFrom]=useState("")
  const [to,setTo]=useState("")
  const load = async (selected=period,start=from,end=to) => {
    setLoading(true); setError(""); setData(null)
    try {
      const response = await fetch("/api/admin/overview?"+new URLSearchParams({period:selected,...(selected==="custom"?{from:start,to:end}:{})}), { cache: "no-store" })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar os indicadores.")
      setData(result)
    } catch (err) { setError(err instanceof Error ? err.message : "Falha ao carregar dados.") }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])
  const metrics = data ? [
    { label: "Leads registrados", value: number(data.totalLeads), icon: Users, href:"/admin/leads" },
    { label: "Contas cadastradas", value: number(data.totalUsers), icon: UserRound, href:"/admin/users" },
    { label: "Planos pagos registrados", value: number(data.activePaid), icon: CreditCard, href:"/admin/users" },
    { label: "Trials ativos", value: number(data.activeTrials), icon: Gift, href:"/admin/trial" },
  ] : []
  return <div className="p-4 sm:p-6 lg:p-8 space-y-5 sm:space-y-6">
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <div><h1 className="text-[28px] sm:text-4xl font-semibold tracking-tight text-white">Visão geral</h1><p className="text-sm text-slate-400 mt-1">Acompanhe a operação e o crescimento do FitGoal.</p></div>
      <button onClick={()=>void load()} disabled={loading} className="rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] px-4 py-2.5 flex gap-2 items-center text-sm text-white disabled:opacity-50"><RefreshCw className={"w-4 h-4 "+(loading?"animate-spin":"")}/> Atualizar</button>
    </div>
    <div className={panel+" p-4 flex flex-wrap items-end gap-3"}><label className="flex flex-col gap-1.5 text-xs text-slate-400 flex-1 min-w-[150px]">Período dos indicadores<select disabled={loading} value={period} onChange={e=>{const p=e.target.value;setPeriod(p);if(p!=="custom")void load(p)}} className="rounded-xl bg-[#171a29] border border-white/10 p-2.5 text-sm text-white">{[["today","Hoje"],["yesterday","Ontem"],["5","Últimos 5 dias"],["7","Últimos 7 dias"],["15","Últimos 15 dias"],["30","Últimos 30 dias"],["90","Últimos 90 dias"],["custom","Personalizado"]].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>{period==="custom"&&<><label className="text-xs text-slate-400 flex flex-col gap-1.5">De<input type="date" value={from} onChange={e=>setFrom(e.target.value)} className="rounded-xl bg-[#171a29] border border-white/10 p-2.5 text-white"/></label><label className="text-xs text-slate-400 flex flex-col gap-1.5">Até<input type="date" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)} className="rounded-xl bg-[#171a29] border border-white/10 p-2.5 text-white"/></label><button disabled={loading||!from||!to||from>to} onClick={()=>void load()} className="rounded-xl bg-indigo-500 px-4 py-2.5 text-white text-sm disabled:opacity-40">Aplicar</button></>}</div>
    {loading && <Card role="status" className={panel+" p-8 text-slate-300"}>Consultando registros...</Card>}
    {error && <Card role="alert" className="rounded-2xl bg-red-500/10 border-red-500/30 p-4 text-red-300">{error} Nenhuma métrica foi substituída por zero.</Card>}
    {data && <>
      <div className="flex flex-wrap items-center gap-2 justify-between text-xs text-slate-400">
        <span>Fonte: registros internos · não conciliados com gateways</span>
        <span>Atualizado em {new Date(data.timestamp).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="relative overflow-hidden rounded-2xl border border-indigo-400/20 bg-[radial-gradient(ellipse_at_top_right,rgba(99,102,241,0.30),transparent_68%),linear-gradient(145deg,#1b1d37,#141624_80%)] p-5 sm:p-6 flex flex-col justify-between min-h-[280px]">
          <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="rounded-xl bg-indigo-400/15 text-indigo-200 p-2.5"><Wallet className="h-5 w-5"/></div><div><h2 className="text-sm font-medium text-slate-200">Valor bruto registrado</h2><p className="text-xs text-slate-400">{data.period.label}</p></div></div><Link href="/admin/payments" aria-label="Ver pagamentos" className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:text-white"><ArrowUpRight className="h-5 w-5"/></Link></div>
          <div className="py-5"><p className="text-4xl sm:text-5xl font-semibold tracking-tight text-white tabular-nums">{data.revenue7d === null ? "Indisponível" : brl(data.revenue7d)}</p><p className="text-xs text-slate-400 mt-2">BRL · valor marcado como confirmado, não receita liquidada.</p></div>
          <div className="grid grid-cols-2 gap-3 pt-4 border-t border-white/10">
            <div><p className="text-xs text-slate-400">Leads do período marcados como clientes</p><p className="text-xl font-semibold tabular-nums mt-1 text-white">{number(data.periodPaidLeads)}</p></div>
            <div><p className="text-xs text-slate-400">Conversão do grupo</p><p className="text-xl font-semibold tabular-nums mt-1 text-white">{data.periodConversionRate === null ? "—" : data.periodConversionRate.toLocaleString("pt-BR", { maximumFractionDigits: 1 })+"%"}</p></div>
          </div>
        </Card>
        <LeadActivity data={data}/>
      </div>
      {data.recurring&&<Card className={panel+" p-5 sm:p-6"}><div className="flex items-center gap-3"><div className="rounded-xl bg-indigo-400/15 text-indigo-200 p-2.5"><RefreshCw className="h-5 w-5"/></div><div><h2 className="font-semibold text-white">Receita recorrente</h2><p className="text-xs text-slate-400">Contratos reais registrados · projeção, não receita recebida</p></div></div><div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5"><div><p className="text-sm text-slate-400">MRR estimada</p><p className="text-2xl font-semibold text-white">{brl(data.recurring.mrr)}</p></div><div><p className="text-sm text-slate-400">Assinaturas ativas</p><p className="text-2xl font-semibold text-white">{data.recurring.active}</p></div><div><p className="text-sm text-slate-400">Canceladas (histórico)</p><p className="text-2xl font-semibold text-white">{data.recurring.canceled}</p></div><div><p className="text-sm text-slate-400">Renovações previstas · próximos 30 dias</p><p className="text-xl font-semibold text-white">{brl(data.recurring.upcomingValue)}</p><p className="text-xs text-slate-400">{data.recurring.upcomingCount} cobranças</p></div></div>{data.recurring.review>0&&<p className="text-sm text-amber-300 mt-3">{data.recurring.review} contrato(s) aguardando conferência ou cancelamento.</p>}</Card>}
      <Link href="/admin/ai-costs" className={panel+" p-4 sm:p-5 flex items-center gap-3 hover:border-indigo-300/30 transition-colors"}><span className="rounded-xl bg-indigo-400/15 p-2.5 text-indigo-200"><Cpu size={21}/></span><div className="flex-1"><p className="font-semibold text-white">Custos de IA</p><p className="text-xs text-slate-400 mt-1">Consumo e custo por cliente, trial e modelo</p></div><ChevronRight size={18} className="text-slate-400"/></Link><p className="text-xs text-slate-400">Totais gerais e situação atual das contas (independentes do período).</p>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {metrics.map(({label,value,icon:Icon,href})=><Link key={label} href={href} className={panel+" p-4 sm:p-5 hover:border-indigo-300/30 transition-colors min-w-0"}>
          <div className="flex justify-between items-center mb-4"><div className="rounded-xl p-2.5 bg-white/[0.05]"><Icon className="w-5 h-5 text-indigo-300"/></div><ChevronRight className="w-4 h-4 text-slate-500"/></div><p className="text-3xl font-semibold text-white tabular-nums">{value}</p><p className="text-xs sm:text-sm text-slate-400 mt-1">{label}</p>
        </Link>)}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className={panel+" p-5"}>
          <h2 className="text-white font-semibold mb-4">Acompanhamento de pagamentos</h2>
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-sm text-slate-300"><AlertCircle className="w-4 h-4 text-amber-300"/> Falhas registradas · {data.period.label}</p>
            <p className="font-semibold text-white tabular-nums">{data.undatedFailed ? "Indisponível" : number(data.failedPayments7d)}</p>
          </div>
          <p className="text-xs text-slate-400 mt-3">A validação de checkout e a conciliação ainda precisam ser concluídas antes do lançamento comercial.</p>
        </Card>
        <Card className={panel+" p-5"}>
          <h2 className="text-white font-semibold mb-4">Qualidade dos registros</h2>
          <div className="space-y-2 text-sm text-slate-300">
            <div className="flex justify-between gap-2"><span>Contas ativas sem plano identificado</span><span className="font-semibold text-white">{number(data.accessUnknown)}</span></div>
            <div className="flex justify-between gap-2"><span>Pagamentos com valor/data ausente</span><span className="font-semibold text-white">{number(data.paymentDataIssues)}</span></div>
            <div className="flex justify-between gap-2"><span>Registros de teste excluídos</span><span className="font-semibold text-white">{number(data.excludedTestPayments)}</span></div>
          </div>
        </Card>
      </div>
    </>}
    <Card className={panel+" p-5 sm:p-6"}>
      <h2 className="text-white font-semibold mb-4">Acesso rápido</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {([{label:"Funil",href:"/admin/funnel",icon:TrendingUp},{label:"Análise do quiz",href:"/admin/quiz-analytics",icon:BarChart3},{label:"Quiz Builder",href:"/admin/quiz-builder",icon:Layers},{label:"Prompt Studio",href:"/admin/prompt-studio",icon:Lightbulb}]).map(({label,href,icon:Icon})=><Link key={href} href={href} className="flex items-center gap-2.5 px-3 py-3 rounded-xl border border-white/[0.07] bg-white/[0.025] hover:bg-white/[0.06] text-slate-200 text-sm"><Icon className="w-4 h-4 text-lime-300"/>{label}<ChevronRight className="ml-auto w-4 h-4 text-slate-500"/></Link>)}
      </div>
    </Card>
  </div>
}
