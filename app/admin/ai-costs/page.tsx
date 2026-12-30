"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Activity, ArrowUpRight, CircleDollarSign, Cpu, RefreshCw, Users, Wallet, AlertTriangle } from "lucide-react"
import { FEATURE_LABELS, COHORT_LABELS, type AITotals, type AICohort, type AIFeature, type aggregateUsage } from "@/lib/ai-cost-metrics"

type Report=Omit<ReturnType<typeof aggregateUsage>,"users">&{users:(ReturnType<typeof aggregateUsage>["users"][number]&{name:string|null})[];grossRevenue:number|null;production:boolean;firstMeteredDay:string;period:{from:string;to:string;label:string};updatedAt:string}
const brl=(n:number)=>n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})
const usd=(n:number)=>n.toLocaleString("en-US",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:6})
const num=(n:number)=>n.toLocaleString("pt-BR")
const panel="rounded-2xl border border-white/[0.08] bg-[#141625] p-4 sm:p-5 min-w-0"
const control="rounded-xl border border-white/10 bg-[#191c2c] px-3 py-2.5 text-sm text-white"
const periods=[["today","Hoje"],["yesterday","Ontem"],["5","Últimos 5 dias"],["7","Últimos 7 dias"],["15","Últimos 15 dias"],["30","Últimos 30 dias"],["90","Últimos 90 dias"],["custom","Personalizado"]]
const label=(key:string)=>FEATURE_LABELS[key as AIFeature]??key
const group=(key:string)=>COHORT_LABELS[key as AICohort]??key

export default function AICostsPage(){
  const [data,setData]=useState<Report|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState("")
  const [period,setPeriod]=useState("30"),[from,setFrom]=useState(""),[to,setTo]=useState("")
  const [fx,setFx]=useState("5.50"),[threshold,setThreshold]=useState("10"),[filter,setFilter]=useState(""),[cohort,setCohort]=useState("all"),[page,setPage]=useState(0),[historyMode,setHistoryMode]=useState<"day"|"month">("day")
  const exchange=Number(fx.replace(",",".")),validFx=Number.isFinite(exchange)&&exchange>0&&exchange<=100
  const alertLimit=Number(threshold.replace(",",".")),validThreshold=Number.isFinite(alertLimit)&&alertLimit>0
  const estimate=(n:number)=>validFx?brl(n/1e9*exchange):"—"
  const load=async(selected=period,start=from,end=to)=>{
    setLoading(true);setError("");setData(null);setPage(0)
    try{
      const response=await fetch("/api/admin/ai-costs?"+new URLSearchParams({period:selected,...(selected==="custom"?{from:start,to:end}:{})}),{cache:"no-store"})
      const result=await response.json()
      if(!response.ok)throw new Error(result.error||"Falha ao carregar")
      setData(result)
    }catch(e){setError(e instanceof Error?e.message:"Falha ao carregar")}
    finally{setLoading(false)}
  }
  useEffect(()=>{void load()},[])
  const rows=data?.users.filter(u=>(cohort==="all"||u.cohorts.includes(cohort as AICohort))&&((u.name??"")+" "+u.key).toLowerCase().includes(filter.toLowerCase()))??[]
  const total=data?.total
  const history = (() => {
    const days=data?.days??[]
    if(historyMode==="day")return days
    const months=new Map<string,typeof days[number]>()
    for(const day of days){
      const key=day.key.slice(0,7)
      const previous=months.get(key)
      if(!previous)months.set(key,{...day,key})
      else {for(const field of Object.keys(day) as (keyof typeof day)[]){if(field!=="key")previous[field]+=day[field]}}
    }
    return [...months.values()]
  })()
  const high=data?.users.filter(u=>validFx&&validThreshold&&u.nanoUsd/1e9*exchange>=alertLimit).length??0
  const costLabel=(t:AITotals)=>t.unpricedCalls?"Custo parcial":"Custo estimado"
  const costs=(items: {key:string}&AITotals)=>estimate(items.nanoUsd)
  const coverageComplete=!!data&&data.period.from>=data.firstMeteredDay&&data.total.calls>0&&!data.total.unpricedCalls
  const remaining=coverageComplete&&data?.grossRevenue!=null&&validFx?data.grossRevenue-data.total.nanoUsd/1e9*exchange:null
  function Breakdown({title,items,name}:{title:string;items:({key:string}&AITotals)[];name:(k:string)=>string}){
    const max=Math.max(1,...items.map(i=>i.nanoUsd))
    return <section className={panel}><h2 className="text-lg font-semibold text-white mb-4">{title}</h2>{items.length===0?<p className="text-sm text-slate-400">Nenhum consumo registrado.</p>:<div className="space-y-4">{items.map(i=><div key={i.key}>
      <div className="flex items-start justify-between gap-3 text-sm"><span className="text-slate-200 break-words">{name(i.key)}</span><span className="font-semibold tabular-nums shrink-0">{costs(i)}</span></div>
      <div className="mt-2 h-1.5 rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-violet-400" style={{width:(i.nanoUsd/max*100)+"%"}}/></div>
      <div className="mt-1 flex justify-between gap-2 text-[11px] text-slate-400"><span>{num(i.calls)} chamadas · {num(i.inputTokens+i.outputTokens)} tokens</span>{i.unpricedCalls>0&&<span className="text-amber-300">{i.unpricedCalls} sem preço</span>}</div>
    </div>)}</div>}</section>
  }
  return <div className="p-4 sm:p-6 lg:p-8 space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-[28px] sm:text-4xl font-semibold tracking-tight text-white">Custos de IA</h1><p className="mt-1 text-sm text-slate-400">Consumo por cliente, funcionalidade e modelo.</p></div><button className={control+" flex items-center gap-2"} disabled={loading} onClick={()=>void load()}><RefreshCw size={16} className={loading?"animate-spin":""}/> Atualizar</button></header>
    <div className={panel+" flex flex-wrap items-end gap-3"}>
      <label className="flex flex-1 min-w-[160px] flex-col gap-1 text-xs text-slate-400">Período<select className={control} value={period} disabled={loading} onChange={e=>{setPeriod(e.target.value);if(e.target.value!=="custom")void load(e.target.value)}}>{periods.map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>
      {period==="custom"&&<><label className="flex flex-col gap-1 text-xs text-slate-400">De<input className={control} type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="flex flex-col gap-1 text-xs text-slate-400">Até<input className={control} type="date" min={from} value={to} onChange={e=>setTo(e.target.value)}/></label><button disabled={loading||!from||!to||from>to} className="rounded-xl bg-indigo-500 px-4 py-3 text-sm disabled:opacity-40" onClick={()=>void load()}>Aplicar</button></>}
      <label className="flex flex-col gap-1 text-xs text-slate-400 w-32">Câmbio USD → BRL<input className={control} type="text" inputMode="decimal" value={fx} onChange={e=>setFx(e.target.value)} aria-invalid={!validFx}/></label>
      <label className="flex flex-col gap-1 text-xs text-slate-400 w-36">Alerta / cliente (R$)<input className={control} type="text" inputMode="decimal" value={threshold} onChange={e=>setThreshold(e.target.value)} aria-invalid={!validThreshold}/></label>
      <p className="w-full text-xs text-slate-500">Câmbio de referência editável para esta consulta. Não corresponde à taxa da fatura.</p>
    </div>
    {loading&&<div role="status" className={panel+" text-slate-300"}>Consolidando registros...</div>}{error&&<div role="alert" className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-red-200">{error}</div>}
    {data&&total&&<>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400"><span>{data.production?"Produção":"Ambiente de teste · separado da produção"} · {data.period.label}</span><span>Atualizado em {new Date(data.updatedAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}</span></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className={panel+" bg-gradient-to-br from-indigo-900/70 to-[#141625]"}><CircleDollarSign className="text-lime-300 mb-3" size={21}/><p className="text-xs text-slate-300">{costLabel(total)} · OpenAI</p><p className="text-3xl font-semibold mt-1 tabular-nums">{estimate(total.nanoUsd)}</p><p className="text-xs text-slate-300 mt-1">{usd(total.nanoUsd/1e9)} USD</p></div>
        <div className={panel}><Users size={21} className="text-indigo-300 mb-3"/><p className="text-xs text-slate-400">Contas com consumo</p><p className="text-3xl font-semibold mt-1">{num(data.activeUsers)}</p><p className="text-xs text-slate-400 mt-1">Média: {data.activeUsers?estimate(total.nanoUsd/data.activeUsers):"—"}</p></div>
        <div className={panel}><Cpu size={21} className="text-indigo-300 mb-3"/><p className="text-xs text-slate-400">Tokens reportados</p><p className="text-3xl font-semibold mt-1">{num(total.inputTokens+total.outputTokens)}</p><p className="text-xs text-slate-400 mt-1">{num(total.calls)} chamadas registradas</p></div>
        <div className={panel}><Wallet size={21} className="text-indigo-300 mb-3"/><p className="text-xs text-slate-400">Receita bruta registrada − IA</p><p className="text-3xl font-semibold mt-1">{remaining===null?"—":brl(remaining)}</p><p className="text-xs text-slate-400 mt-1">{data.grossRevenue===null?"Receita indisponível":brl(data.grossRevenue)+" em pagamentos confirmados"}{remaining!==null&&data.grossRevenue!>0?" · "+(remaining/data.grossRevenue!*100).toFixed(1)+"% após IA":""}</p></div>
      </div>
      {(data.period.from<data.firstMeteredDay||!total.calls||total.unpricedCalls>0||total.unknownCacheCalls>0)&&<div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-4 text-sm text-amber-100 flex gap-3"><AlertTriangle size={19} className="shrink-0 mt-0.5"/><div className="space-y-1"><p>Monitoramento a partir de {data.firstMeteredDay.split("-").reverse().join("/")}, sem retroativo. Os valores são estimativas pelas tarifas padrão, não a fatura do provedor.</p>{!total.calls&&<p>Ainda não há registros neste período. Isso não significa custo real zero.</p>}{total.unpricedCalls>0&&<p>{total.unpricedCalls} chamada(s) sem custo calculável (inclui erros, modelo ou uso desconhecido); total parcial.</p>}{total.unknownCacheCalls>0&&<p>{total.unknownCacheCalls} chamada(s) sem detalhe de cache; calculadas pela tarifa integral de entrada.</p>}</div></div>}
      <div className="grid lg:grid-cols-2 gap-4"><Breakdown title="Custos por funcionalidade" items={data.features} name={label}/><Breakdown title="Consumo por modelo" items={data.models} name={k=>k}/></div>
      <section className={panel}><h2 className="text-lg font-semibold mb-4">Custo por tipo de acesso</h2><div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">{Object.keys(COHORT_LABELS).map(k=>{const c=data.cohorts.find(x=>x.key===k);return <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4" key={k}><p className="text-xs text-slate-400">{group(k)}</p><p className="text-2xl font-semibold mt-1">{c?estimate(c.nanoUsd):"—"}</p><p className="text-xs text-slate-400 mt-2">{c?num(c.users)+" contas · média "+estimate(c.nanoUsd/c.users):"Sem registros"}</p></div>})}</div><p className="mt-3 text-xs text-slate-400">Tipo de acesso registrado no momento da chamada. Uma conta pode passar do trial ao plano pago no mesmo período.</p></section>
      <section className={panel}><div className="flex items-center justify-between gap-2"><h2 className="font-semibold text-lg flex items-center gap-2"><Activity className="text-indigo-300" size={19}/> Histórico de consumo</h2><select className={control} value={historyMode} aria-label="Agrupamento do histórico" onChange={e=>setHistoryMode(e.target.value==="month"?"month":"day")}><option value="day">Por dia</option><option value="month">Por mês</option></select></div>{history.length? <div className="mt-5 overflow-x-auto"><div className="flex items-end gap-2 h-32 min-w-full w-max">{history.map(d=><div key={d.key} className="flex flex-col items-center justify-end h-full w-12 gap-1"><div title={d.key+" · "+estimate(d.nanoUsd)} aria-label={d.key+" · "+estimate(d.nanoUsd)} className="flex-1 w-full flex items-end justify-center"><div className="rounded-t-md w-7 bg-gradient-to-t from-indigo-700 to-violet-400" style={{height:(d.nanoUsd/Math.max(1,...history.map(i=>i.nanoUsd))*100)+"%"}}/></div><span className="text-[10px] text-slate-400">{historyMode==="month"?d.key.slice(2).split("-").reverse().join("/"):d.key.slice(5).split("-").reverse().join("/")}</span></div>)}</div></div>:<p className="mt-4 text-sm text-slate-400">Sem histórico no intervalo.</p>}</section>
      <section className={panel}><div className="flex flex-wrap justify-between items-center gap-2"><h2 className="text-lg font-semibold">Custos por conta</h2><span className="text-xs text-amber-300">{validFx&&validThreshold?high+" acima do limite de referência":"Defina câmbio e limite válidos"}</span></div><div className="flex flex-wrap gap-2 my-4"><input className={control+" flex-1 min-w-0"} placeholder="Buscar nome ou ID" aria-label="Buscar conta" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}/><select className={control} value={cohort} aria-label="Tipo de acesso" onChange={e=>{setCohort(e.target.value);setPage(0)}}><option value="all">Todos os acessos</option>{Object.keys(COHORT_LABELS).map(k=><option key={k} value={k}>{group(k)}</option>)}</select></div>
      {!rows.length?<p className="text-sm text-slate-400">Nenhuma conta nesta seleção.</p>:<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-slate-400 border-b border-white/10"><tr><th className="pb-2">Conta</th><th className="pb-2">Acesso</th><th className="pb-2 text-right">Chamadas</th><th className="pb-2 text-right">Custo</th></tr></thead><tbody>{rows.slice(page*25,page*25+25).map(u=><tr key={u.key} className="border-b border-white/[0.05]"><td className="py-3 pr-4"><Link href={"/admin/users/"+encodeURIComponent(u.key)} className="text-indigo-200 hover:underline flex items-center gap-1">{u.name??u.key.slice(0,12)+"…"}<ArrowUpRight size={13}/></Link><p className="text-[10px] text-slate-500 break-all">{u.key}</p></td><td className="py-3 pr-3 text-xs">{u.cohorts.map(group).join(" / ")}</td><td className="text-right tabular-nums">{num(u.calls)}</td><td className="text-right whitespace-nowrap"><span className={validFx&&validThreshold&&u.nanoUsd/1e9*exchange>=alertLimit?"text-amber-300":"text-white"}>{estimate(u.nanoUsd)}</span>{u.unpricedCalls>0&&<p className="text-xs text-amber-300">Parcial</p>}</td></tr>)}</tbody></table></div>}
      {rows.length>25&&<div className="flex items-center justify-between gap-2 mt-4 text-xs text-slate-300"><button className={control} disabled={page===0} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>{page+1}/{Math.ceil(rows.length/25)}</span><button className={control} disabled={(page+1)*25>=rows.length} onClick={()=>setPage(p=>p+1)}>Próxima</button></div>}
      </section><p className="text-xs text-slate-400">Não inclui taxas Asaas, impostos, hospedagem, marketing, estornos nem chamadas sem retorno de uso. Contas filtradas mostram o custo total da conta no intervalo, e não somente o custo de um tipo de acesso. Não há bloqueio automático por consumo.</p>
    </>}
  </div>
}
