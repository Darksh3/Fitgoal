"use client"

import { useEffect, useState } from "react"
import { CalendarDays, Plus, Wallet } from "lucide-react"
import { AdminDialog,AdminLoading,AdminMetric,AdminNotice,adminDate,adminInput,adminPanel,adminPrimary,adminSecondary } from "@/components/admin/admin-ui"

const statusLabels:Record<string,string>={paid:"Pago ativo",trial:"Trial ativo",expired:"Expirado",blocked:"Bloqueado",inactive:"Sem acesso",unknown:"Revisar"}
interface Plan { subscription?:string; expirationDate?:string; accessStatus?:string; blocked?:boolean }
export function AdminPlanManager({userId}:{userId:string}){
  const [plan,setPlan]=useState<Plan|null>(null)
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [confirm,setConfirm]=useState(false)
  const [days,setDays]=useState("")
  const safeDays=Number(days)
  const validDays=days.trim()!==""&&Number.isInteger(safeDays)&&safeDays>=1&&safeDays<=365
  const eligible=Boolean(plan?.expirationDate)&&!plan?.blocked&&["paid","trial","expired"].includes(plan?.accessStatus||"")
  async function load(){
    setLoading(true);setError("")
    try{
      const res=await fetch("/api/admin/user-plan?userId="+encodeURIComponent(userId),{cache:"no-store"})
      const payload=await res.json()
      if(!res.ok)throw new Error(payload.error||"Não foi possível consultar plano.")
      setPlan(payload)
    }catch(e){setPlan(null);setError(e instanceof Error?e.message:"Não foi possível consultar plano.")}
    finally{setLoading(false)}
  }
  useEffect(()=>{void load()},[userId])
  async function extend(){
    if(!eligible||!validDays||saving)return
    setSaving(true);setError("");setNotice("")
    try{
      const res=await fetch("/api/admin/user-plan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId,action:"add-days",daysToAdd:safeDays})})
      const payload=await res.json()
      if(!res.ok||!payload.success)throw new Error(payload.error||"Não foi possível confirmar extensão.")
      setNotice("Extensão confirmada. Novo vencimento: "+adminDate(payload.newExpirationDate));setDays("");await load()
    }catch(e){setError(e instanceof Error?e.message:"Falha na extensão. Consulte o acesso antes de repetir.")}
    finally{setSaving(false);setConfirm(false)}
  }
  return <div className="space-y-4">
    {loading&&<AdminLoading label="Consultando assinatura..."/>}
    {error&&<AdminNotice onRetry={()=>void load()}>{error}</AdminNotice>}
    {notice&&<AdminNotice tone="success">{notice}</AdminNotice>}
    {!loading&&plan&&<>
      <div className="grid gap-3 sm:grid-cols-3"><AdminMetric label="Tipo de plano" value={plan.subscription||"Sem plano"} icon={Wallet}/><AdminMetric label="Vencimento" value={adminDate(plan.expirationDate)} icon={CalendarDays}/><AdminMetric label="Acesso" value={statusLabels[plan.accessStatus||"unknown"]||"Revisar"}/></div>
      <div className={adminPanel+" space-y-4 p-5 sm:p-6"}>
        <div><h3 className="font-semibold text-white">Estender acesso</h3><p className="mt-1 text-sm text-slate-400">Adicione de 1 a 365 dias sem registrar um pagamento ou alterar o plano.</p></div>
        {!eligible?<AdminNotice tone="warning">Não há um plano elegível para extensão. Consulte o cadastro ou acesse a página de trial.</AdminNotice>:<form className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end" onSubmit={e=>{e.preventDefault();if(validDays)setConfirm(true)}}><label className="text-sm text-slate-300 block"><span className="block mb-2">Dias adicionais</span><input type="number" min={1} max={365} step={1} value={days} onChange={e=>setDays(e.target.value)} className={adminInput} required/></label><button type="submit" disabled={!validDays||saving} className={adminPrimary+" flex justify-center items-center gap-2"}><Plus className="h-4 w-4"/>Adicionar dias</button></form>}
      </div>
    </>}
    {confirm&&<AdminDialog title="Confirmar extensão?" onClose={()=>{if(!saving)setConfirm(false)}}><p className="text-sm text-slate-300">Serão adicionados {safeDays} dias ao vencimento (ou à data atual, se expirado). Nenhuma cobrança será registrada.</p><div className="flex justify-end gap-2 mt-6"><button disabled={saving} onClick={()=>setConfirm(false)} className={adminSecondary}>Cancelar</button><button disabled={saving} onClick={extend} className={adminPrimary}>{saving?"Processando...":"Confirmar"}</button></div></AdminDialog>}
  </div>
}
