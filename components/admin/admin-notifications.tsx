"use client"
import { useEffect,useState,useCallback } from "react"
import Link from "next/link"
import { Bell,MessageSquare,Activity,RefreshCw,X } from "lucide-react"
type Item={key:string;title:string;date:string|null;href:string}
type Notifications={unreadFeedback:number;feedback:Item[];activity:Item[]}
export function AdminNotifications({pathname}:{pathname:string}){
  const [data,setData]=useState<Notifications|null>(null),[open,setOpen]=useState(false),[failed,setFailed]=useState(false)
  const [busy,setBusy]=useState(false)
  const refresh=useCallback(async()=>{
    setBusy(true)
    try{const res=await fetch("/api/admin/notifications",{cache:"no-store"});if(!res.ok)throw Error();setData(await res.json());setFailed(false)}
    catch{setFailed(true)}finally{setBusy(false)}
  },[])
  useEffect(()=>{setOpen(false);void refresh()},[pathname,refresh])
  useEffect(()=>{
    const update=()=>{if(!document.hidden)void refresh()}
    const timer=window.setInterval(update,60000)
    window.addEventListener("focus",update);window.addEventListener("fitgoal:feedback-updated",update)
    return()=>{window.clearInterval(timer);window.removeEventListener("focus",update);window.removeEventListener("fitgoal:feedback-updated",update)}
  },[refresh])
  useEffect(()=>{if(!open)return;const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape")setOpen(false)};window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey)},[open])
  const items=(rows:Item[],kind:"feedback"|"activity")=>rows.map(row=><Link onClick={()=>setOpen(false)} key={row.key} href={row.href} className="flex items-center gap-3 rounded-xl p-3 hover:bg-white/5"><div className="rounded-lg bg-indigo-400/10 p-2 text-indigo-200">{kind==="feedback"?<MessageSquare size={16}/>:<Activity size={16}/>}</div><div className="min-w-0"><p className="text-sm text-white">{row.title}</p><p className="text-xs text-slate-400">{row.date?new Date(row.date).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}):"Data não informada"}</p></div></Link>)
  return <div className="relative">
    <button type="button" aria-label={"Notificações"+(data?.unreadFeedback?" — "+data.unreadFeedback+" feedbacks não lidos":"")} aria-expanded={open} onClick={()=>{setOpen(v=>!v);if(!open)void refresh()}} className="relative flex size-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10"><Bell size={17}/>{(data?.unreadFeedback??0)>0&&<span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-lime-300 px-1 text-[10px] font-bold text-[#172005]">{data!.unreadFeedback>99?"99+":data!.unreadFeedback}</span>}</button>
    {open&&<><button aria-label="Fechar notificações" onClick={()=>setOpen(false)} className="fixed inset-0 z-30 cursor-default"/><section aria-label="Central de notificações" className="fixed left-3 right-3 top-[67px] z-40 max-h-[75dvh] overflow-y-auto rounded-2xl border border-indigo-300/20 bg-[#151827] p-4 shadow-2xl sm:absolute sm:left-auto sm:right-0 sm:top-12 sm:w-96"><div className="flex justify-between items-center mb-3"><h2 className="font-semibold text-white">Notificações</h2><div className="flex gap-3"><button aria-label="Atualizar notificações" disabled={busy} onClick={()=>void refresh()}><RefreshCw size={16} className={busy?"animate-spin text-indigo-300":"text-slate-400"}/></button><button aria-label="Fechar" onClick={()=>setOpen(false)}><X size={18}/></button></div></div>
    {failed&&<p role="alert" className="text-xs text-amber-300 mb-3">Não foi possível atualizar. Tente novamente.</p>}
    {!data&&!failed?<p className="text-sm text-slate-400">Consultando notificações...</p>:data&&<><div className="flex justify-between items-center text-xs text-slate-400 py-2"><span>Feedbacks não lidos · {data.unreadFeedback}</span><Link href="/admin/feedback" onClick={()=>setOpen(false)} className="text-indigo-300">Ver todos</Link></div>{items(data.feedback,"feedback")}{data.unreadFeedback===0&&<p className="py-3 text-sm text-slate-400">Nenhum feedback pendente.</p>}<div className="border-t border-white/10 mt-3 pt-3 text-xs text-slate-400">Atividade recente · últimos 7 dias</div>{items(data.activity,"activity")}{!data.activity.length&&<p className="py-3 text-sm text-slate-400">Nenhuma atividade recente.</p>}</>}</section></>}
  </div>
}
