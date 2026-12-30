"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { useState, useEffect } from "react"
import { ArrowLeft, CalendarDays, ClipboardList, Dumbbell, UserRound, Wallet, MessageCircle } from "lucide-react"
import { AdminPlanManager } from "@/components/admin/plan-manager"
import { AdminDietManager } from "@/components/admin/diet-manager"
import { AdminWorkoutManager } from "@/components/admin/workout-manager"
import { AdminPage, AdminLoading, AdminNotice, adminDate, adminPanel, adminSecondary } from "@/components/admin/admin-ui"

interface UserInfo {
  id: string
  email?: string
  name?: string
  plan?: string
  subscriptionStatus?: string
  createdAt?: string
  createdAtEstimated?: boolean
  phone?: {display:string;whatsapp:string}|null
  expirationDate?: string
  accessStatus?: string
  blocked?: boolean
}
const accessLabels: Record<string,string>={ paid:"Assinante",trial:"Trial ativo",expired:"Expirado",blocked:"Bloqueado",inactive:"Sem acesso",unknown:"Revisar" }
const tabs=[{ key:"info", label:"Informações", icon:UserRound },{ key:"plano",label:"Plano de acesso",icon:Wallet },{ key:"dieta",label:"Dieta",icon:ClipboardList },{key:"treino",label:"Treino",icon:Dumbbell}] as const

export default function UserDetailPage() {
  const params=useParams()
  const id=typeof params.id==="string"?params.id:""
  const [activeTab,setActiveTab]=useState<(typeof tabs)[number]["key"]>("info")
  const [user,setUser]=useState<UserInfo|null>(null)
  const [error,setError]=useState("")
  const [loading,setLoading]=useState(true)
  const [reload,setReload]=useState(0)
  useEffect(()=>{
    let cancelled=false
    setLoading(true);setError("");setUser(null)
    async function fetchUser(){
      try{
        if(!id)throw new Error("Identificador inválido.")
        const response=await fetch("/api/admin/users?userId="+encodeURIComponent(id),{cache:"no-store"})
        const payload=await response.json()
        if(!response.ok)throw new Error(payload.error||"Não foi possível consultar o usuário.")
        const record=payload.users?.find((item:UserInfo)=>item.id===id)
        if(!record)throw new Error("Usuário não encontrado.")
        if(!cancelled)setUser(record)
      }catch(e){if(!cancelled)setError(e instanceof Error?e.message:"Falha ao carregar usuário.")}
      finally{if(!cancelled)setLoading(false)}
    }
    void fetchUser()
    return ()=>{cancelled=true}
  },[id,reload])
  const status=user?.accessStatus||"unknown"
  const active=["paid","trial"].includes(status)
  return <AdminPage title="Perfil do usuário" description="Histórico de acesso, treino e dieta." actions={<Link className={adminSecondary+" inline-flex items-center gap-2"} href="/admin/users"><ArrowLeft className="h-4 w-4"/>Usuários</Link>}>
    {loading?<AdminLoading label="Consultando perfil..." />:error?<AdminNotice onRetry={()=>setReload(n=>n+1)}>{error}</AdminNotice>:user&&<>
      <div className={adminPanel+" p-5 sm:p-7 flex flex-wrap items-center justify-between gap-5"}>
        <div className="flex items-center gap-4 min-w-0"><span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500/30 to-indigo-300/10 text-xl text-indigo-200 font-semibold">{user.name?.trim().slice(0,1).toLocaleUpperCase("pt-BR")||<UserRound className="h-6 w-6"/>}</span><div className="min-w-0"><h2 className="font-semibold text-xl sm:text-2xl break-words text-white">{user.name||"Sem nome"}</h2><p className="text-sm text-slate-400 break-all mt-1">{user.email||"Email não informado"}</p></div></div>
        <div className="flex flex-wrap gap-2 items-center"><span className={"text-xs rounded-full px-3 py-1.5 "+(active?"bg-lime-400/10 text-lime-200":status==="blocked"?"bg-red-400/10 text-red-200":"bg-white/[0.06] text-slate-300")}>{accessLabels[status]||"Revisar"}</span>{user.plan&&<span className="rounded-full px-3 py-1.5 bg-indigo-400/10 text-indigo-200 text-xs">{String(user.plan)}</span>}</div>
      </div>
      <div role="group" aria-label="Seções do perfil" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">{tabs.map(({key,label,icon:Icon})=><button key={key} type="button" aria-pressed={activeTab===key} onClick={()=>setActiveTab(key)} className={"rounded-xl text-sm flex items-center justify-center gap-2 px-4 py-3 border font-medium transition-colors "+(activeTab===key?"bg-indigo-400/15 border-indigo-300/25 text-white":"border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.04]")}><Icon className="h-4 w-4 shrink-0"/>{label}</button>)}</div>
      {activeTab==="info"&&<div className={adminPanel+" space-y-4 p-5 sm:p-6"}>
        <div className="flex justify-between gap-2 flex-wrap"><h3 className="font-semibold text-white flex items-center gap-2"><CalendarDays className="h-4 w-4 text-indigo-300"/>Cadastro e assinatura</h3><button onClick={()=>setReload(n=>n+1)} className="text-sm text-indigo-300 hover:text-indigo-200">Atualizar</button></div>
        <dl className="grid gap-3 sm:grid-cols-2">{[["Identificador",user.id],["Nome",user.name||"—"],["Email",user.email||"—"],["Telefone",user.phone?.display||"Não cadastrado"],["Status",accessLabels[status]||"Revisar"],[user.createdAtEstimated?"Primeira atividade registrada":"Criado em",adminDate(user.createdAt)],["Vencimento",adminDate(user.expirationDate)]].map(([label,value])=><div key={label} className="rounded-xl bg-white/[0.035] p-4 min-w-0"><dt className="text-xs text-slate-400">{label}</dt><dd className="mt-1 text-sm break-all font-medium text-white">{value}</dd></div>)}</dl>
        {user.phone?.whatsapp&&<a href={user.phone.whatsapp} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500/15 border border-emerald-400/25 text-emerald-200 p-3 font-medium"><MessageCircle className="h-5 w-5"/>Conversar no WhatsApp</a>}
      </div>}
      {activeTab==="plano"&&<AdminPlanManager key={id} userId={id}/>}
      {activeTab==="dieta"&&<AdminDietManager key={id} userId={id}/>}
      {activeTab==="treino"&&<AdminWorkoutManager key={id} userId={id}/>}
    </>}
  </AdminPage>
}
