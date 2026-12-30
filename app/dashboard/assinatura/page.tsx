"use client"

import { useEffect,useState } from "react"
import { onAuthStateChanged } from "firebase/auth"
import { auth } from "@/lib/firebaseClient"
import { PLAN_CATALOG, type PlanType } from "@/lib/checkout-catalog"
import { ArrowLeft, ArrowRight, CalendarDays, CreditCard, RefreshCw, ShieldCheck } from "lucide-react"
import Link from "next/link"
import styles from "../premium-pages.module.css"
import { SUPPORT_CHAT } from "@/lib/fitgoal-contact"

type Contract={orderId:string;status:string;planType:PlanType;planName:string;amountCents:number;months:number;nextDueDate:string|null;lastPaidDueDate:string|null;test:boolean;requiresReview:boolean;canCancel:boolean;checkoutUrl:string|null}
const money=(c:number)=>(c/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})
const day=(d:string)=>new Date(d+"T12:00:00-03:00").toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})
const labels:Record<string,string>={creating:"Preparando pedido",pending:"Aguardando confirmação",active:"Renovação ativa",canceling:"Cancelamento em confirmação",canceled:"Renovação cancelada",expired:"Pedido expirado",review:"Em conferência"}
const panel="rounded-2xl border border-white/10 bg-[#161e29] p-5 sm:p-6"
export default function AssinaturaPage(){
  const [contract,setContract]=useState<Contract|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [available,setAvailable]=useState(false)
  const [signedIn,setSignedIn]=useState(false)
  const [confirm,setConfirm]=useState(false)
  const [busy,setBusy]=useState(false)
  const load=async()=>{
    const user=auth?.currentUser
    if(!user||!user.emailVerified){setLoading(false);setSignedIn(false);setContract(null);return}
    setSignedIn(true);setLoading(true);setError("")
    try{
      const response=await fetch("/api/recurring",{headers:{Authorization:"Bearer "+await user.getIdToken()},cache:"no-store"})
      const result=await response.json()
      if(auth?.currentUser?.uid!==user.uid)return
      if(!response.ok)throw new Error(result.error||"Não foi possível consultar a assinatura.")
      setContract(result.contract);setAvailable(result.available===true)
    }catch(e){setError(e instanceof Error?e.message:"Não foi possível consultar a assinatura.")}
    finally{setLoading(false)}
  }
  useEffect(()=>{
    if(!auth){setLoading(false);return}
    const stop=onAuthStateChanged(auth,()=>{setContract(null);void load()})
    return stop
  },[])
  useEffect(()=>{
    if(!contract||!["pending","creating","canceling"].includes(contract.status))return
    const timer=setInterval(()=>{if(document.visibilityState==="visible")void load()},12000)
    return()=>clearInterval(timer)
  },[contract?.status])
  const cancel=async()=>{
    const user=auth?.currentUser
    if(!user||busy)return
    setBusy(true);setError("")
    try{
      const response=await fetch("/api/recurring",{method:"DELETE",headers:{Authorization:"Bearer "+await user.getIdToken(true)}})
      const result=await response.json()
      if(auth?.currentUser?.uid!==user.uid)return
      if(!response.ok)throw new Error(result.error||"Não foi possível confirmar cancelamento.")
      setContract(result);setConfirm(false)
    }catch(e){setError(e instanceof Error?e.message:"Cancelamento ainda não confirmado.")}
    finally{setBusy(false)}
  }
  const blocked=!!contract&&!["canceled","expired"].includes(contract.status)
  return <main className={styles.page}><div className={styles.container+" !max-w-5xl"}>
    <Link href="/dashboard" className={styles.backButton}><ArrowLeft size={17}/> Voltar</Link>
    <div className="mb-6"><h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Assinaturas</h1><p className="text-slate-400 mt-2">Gerencie seu plano e as próximas cobranças.</p></div>
    {!signedIn&&!loading&&<div className={panel+" mb-4"}>Entre com o e-mail verificado da sua conta. <Link className="text-lime-400 underline" href="/login">Entrar</Link></div>}
    {loading&&!contract&&<div className={panel+" mb-4"} role="status">Consultando sua assinatura...</div>}
    {error&&<div className="rounded-xl border border-amber-500/30 bg-amber-400/10 text-amber-200 p-4 mb-4" role="alert">{error} <a href={SUPPORT_CHAT} target="_blank" rel="noopener noreferrer" className="underline">Falar com suporte</a></div>}
    {contract&&<section className={panel+" mb-6 space-y-5"}>
      <div className="flex items-start justify-between gap-3"><div className="flex gap-3 items-center"><div className="p-3 rounded-xl bg-lime-400/10 text-lime-400"><CreditCard size={24}/></div><div><p className="text-sm text-slate-400">{contract.test?"Ambiente de teste":"Seu plano recorrente"}</p><h2 className="text-xl font-semibold">{contract.planName}</h2></div></div><button onClick={()=>void load()} disabled={loading||busy} aria-label="Atualizar" className="rounded-xl p-3 border border-white/10"><RefreshCw size={18} className={loading?"animate-spin":""}/></button></div>
      <div className="flex items-baseline gap-2"><strong className="text-4xl">{money(contract.amountCents)}</strong><span className="text-slate-400">/ {contract.months===1?"mês":contract.months+" meses"}</span></div>
      <p className="text-sm text-lime-300 font-medium">{labels[contract.status]||"Em conferência"}</p>
      {contract.test&&<p className="text-sm text-amber-200">Teste: não concede acesso comercial.</p>}
      {contract.nextDueDate&&<div className="rounded-xl bg-[#111923] p-4 flex gap-3 items-center"><CalendarDays className="text-lime-400 shrink-0" size={21}/><div><p className="text-slate-400 text-sm">Próxima cobrança prevista</p><strong>{day(contract.nextDueDate)} · {money(contract.amountCents)}</strong></div></div>}
      {contract.lastPaidDueDate&&<p className="text-sm text-slate-400">Último ciclo pago: {day(contract.lastPaidDueDate)}. O acesso é atualizado somente após confirmação do pagamento.</p>}
      {contract.checkoutUrl&&<a href={contract.checkoutUrl} className="inline-flex items-center gap-2 bg-lime-400 text-slate-950 rounded-xl px-5 py-3 font-semibold">Continuar no Asaas <ArrowRight size={17}/></a>}
      {["creating","pending","canceling"].includes(contract.status)&&<p className="text-sm text-slate-400">A confirmação depende do Asaas. Não gere outra cobrança enquanto este pedido estiver em andamento.</p>}
      {contract.status==="canceled"&&<p className="text-sm text-slate-300">Novas cobranças foram encerradas. Você mantém o acesso ao período já pago, quando houver.</p>}
      {contract.requiresReview&&<p className="text-sm text-amber-200">Existe um pagamento em conferência. Consulte o suporte se precisar de ajuda.</p>}
      {contract.canCancel&&(!confirm?<button type="button" disabled={busy} className="rounded-xl border border-white/15 px-4 py-3 text-sm" onClick={()=>setConfirm(true)}>Cancelar renovação</button>:
        <div className="rounded-xl border border-white/10 p-4 space-y-3"><p className="font-semibold">Cancelar a renovação automática?</p><p className="text-sm text-slate-400">O Asaas interromperá futuras cobranças. Seu período já pago permanece disponível. Isso não é um pedido de reembolso.</p><div className="flex gap-3 flex-wrap"><button disabled={busy} className="rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 px-4 py-2" onClick={()=>void cancel()}>{busy?"Confirmando...":"Confirmar cancelamento"}</button><button disabled={busy} className="rounded-xl border border-white/10 px-4 py-2" onClick={()=>setConfirm(false)}>Manter assinatura</button></div></div>)}
      {contract.lastPaidDueDate&&!contract.test&&<Link href="/dashboard" className="text-lime-400 inline-flex items-center gap-2">Acessar meu FitGoal <ArrowRight size={16}/></Link>}
    </section>}
    {!blocked&&!loading&&!error&&signedIn&&<><h2 className="text-xl font-semibold my-4">Escolha seu plano</h2><div className="grid gap-4 sm:grid-cols-3">{(Object.entries(PLAN_CATALOG) as [PlanType,typeof PLAN_CATALOG[PlanType]][]).map(([key,p])=><article className={panel+" flex flex-col gap-3"} key={key}><h3 className="font-semibold text-lg">{p.name}</h3><del className="text-sm text-slate-400">{money(p.previousAmountCents)}</del><p className="text-3xl font-bold text-lime-400">{money(p.amountCents)}</p><p className="text-sm text-slate-400">{p.days} dias no pagamento único{available?" ou renovação por cartão":""}.</p><Link href={"/checkout?plan="+key} className="mt-auto px-4 py-3 rounded-xl text-center font-semibold bg-lime-400 text-slate-950">Escolher plano</Link></article>)}</div></>}
    <div className="mt-6 flex items-start gap-2 text-sm text-slate-400"><ShieldCheck size={20} className="text-lime-400 shrink-0"/><p>O teste gratuito não gera cobranças. O pagamento único não renova automaticamente. <Link className="underline" href="/politica-assinatura">Política de assinatura</Link> · <a href={SUPPORT_CHAT} className="underline" target="_blank" rel="noopener noreferrer">Suporte</a></p></div>
  </div></main>
}
