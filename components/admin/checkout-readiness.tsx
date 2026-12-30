"use client"
import { useEffect, useState } from "react"
import { ShieldCheck, RefreshCw, AlertCircle, CheckCircle2 } from "lucide-react"
import { adminPanel, adminSecondary } from "@/components/admin/admin-ui"
import type { checkoutReadiness } from "@/lib/checkout-readiness"

type Readiness = ReturnType<typeof checkoutReadiness>
const blockers: Record<string,string> = {
  ASAAS_API_KEY_MISSING: "Chave do Asaas ausente neste ambiente.",
  ASAAS_ENVIRONMENT_INVALID: "Ambiente do Asaas não definido como sandbox ou production.",
  ASAAS_WEBHOOK_TOKEN_MISSING: "Token de webhook ausente ou inválido.",
  FIREBASE_UNAVAILABLE: "Firebase Admin não inicializado.",
  LIVE_CHECKOUT_DISABLED: "Cobranças reais bloqueadas por segurança. Para homologar, configure as três variáveis com dados do sandbox exclusivamente no Preview.",
  GATEWAY_UNAVAILABLE: "Configuração do gateway indisponível.",
}

export function CheckoutReadinessPanel() {
  const [data,setData]=useState<Readiness|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const load=async()=>{
    setLoading(true);setError("");setData(null)
    try {
      const response=await fetch("/api/admin/checkout-readiness",{cache:"no-store"})
      if(!response.ok)throw new Error()
      setData(await response.json())
    }catch{setError("Não foi possível consultar a configuração. Confira a sessão administrativa.")}
    finally{setLoading(false)}
  }
  useEffect(()=>{void load()},[])
  return <section className={adminPanel+" p-4 sm:p-5 space-y-4"} aria-label="Configuração do checkout">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex gap-3"><div className="h-10 w-10 rounded-xl border border-indigo-400/20 bg-indigo-500/10 flex items-center justify-center shrink-0"><ShieldCheck className="h-5 w-5 text-indigo-300" aria-hidden/></div><div><h2 className="font-semibold text-white">Configuração do checkout</h2><p className="text-xs text-slate-400 mt-1">Verificação local, sem enviar cobranças ou consultar dados do gateway.</p></div></div>
      <button type="button" disabled={loading} onClick={load} className={adminSecondary+" flex items-center gap-2"}><RefreshCw className={"h-4 w-4 "+(loading?"animate-spin":"")} aria-hidden/>Verificar</button>
    </div>
    {loading?<p className="text-sm text-slate-400" role="status">Verificando configuração...</p>:error?<p className="text-sm text-red-300" role="alert">{error}</p>:data&&<>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Ambiente do site",data.deployment==="production"?"Produção":data.deployment==="preview"?"Homologação":"Local"],
          ["Asaas",data.asaasMode==="sandbox"?"Sandbox":data.asaasMode==="production"?"Produção":"Não definido"],
          ["Chave / token webhook",data.keyPresent&&data.webhookPresent?"Cadastrados":data.keyPresent?"Token pendente":"Configuração incompleta"],
          ["Recorrência",data.recurringStatus==="configured"?"Configuração presente":"Standby — homologação"],
          ["Lembretes",data.reminderConfigured?"Configuração presente":"Configuração pendente"],
          ["Stripe",data.stripeStatus==="standby"?"Standby":data.stripeStatus==="enabled"?"Habilitado":"Revisar flags"],
        ].map(([label,value])=><div key={label} className="rounded-xl border border-white/5 bg-black/10 p-3"><p className="text-xs text-slate-400">{label}</p><p className="text-sm font-medium text-white mt-1">{value}</p></div>)}
      </div>
      <div className={"rounded-xl p-3 text-sm border "+(data.status==="blocked"?"bg-amber-500/10 border-amber-400/20 text-amber-100":"bg-lime-500/10 border-lime-300/20 text-lime-100")}>
        <div className="flex gap-2 items-center font-medium">{data.status==="blocked"?<AlertCircle className="h-4 w-4" aria-hidden/>:<CheckCircle2 className="h-4 w-4" aria-hidden/>}{data.status==="blocked"?"Checkout bloqueado neste ambiente":"Configuração local presente"}</div>
        {data.blocked.length>0&&<ul className="pl-5 mt-2 list-disc space-y-1">{data.blocked.map(code=><li key={code}>{blockers[code]||"Revisar configuração."}</li>)}</ul>}
        <p className="mt-2 text-xs">A validade das credenciais, o recebimento de webhooks e o fluxo completo ainda precisam ser testados no sandbox.</p>
      </div>
      <p className="text-xs text-slate-400">Endpoint do webhook: <code className="text-slate-200 break-all">{data.webhookPath}</code></p>
    </>}
  </section>
}
