"use client"

import { useEffect, useState } from "react"
import { BarChart2, CheckCircle2, Clock, Target, Users, ChevronDown, RefreshCw } from "lucide-react"
import { AdminPage,AdminEmpty,AdminLoading,AdminMetric,AdminNotice,adminInput,adminPanel,adminPrimary,adminSecondary,adminDate } from "@/components/admin/admin-ui"
interface StepData {step:number;label?:string;reached:number;dropped:number;dropRate:number;avgTimeMs:number;avgTimeSec:number}
interface ActualScreenData {screenId:string;canonicalStep:number;label:string;reached:number;dropped:number;dropRate:number}
interface AnalyticsData {actualScreens?:{trackedSessions:number;totalCompleted:number;activeSessions:number;screens:ActualScreenData[]};summary:{totalStarted:number;totalCompleted:number;completionRate:number;avgDropRate:number;daysAgo:number;activeSessions?:number;flowVersion?:string};steps:StepData[];timestamp:string}
interface AnswerItem {answer:string;count:number;percentage:number}
interface StepBreakdown {step:number;label:string;totalResponses:number;answers:AnswerItem[]}
interface ResponsesData {weekdayBreakdown?:{answeredSessions:number;totalCompleted:number;days:{day:number;label:string;count:number;percentage:number}[]};totalSessions:number;stepBreakdowns:StepBreakdown[];avatarSummary:Record<string,string|null>;daysAgo:number;timestamp?:string}
const profileLabels:Record<string,string>={objetivo:"Objetivo",genero:"Gênero",faixaEtaria:"Faixa etária",experiencia:"Experiência",diasTreino:"Dias por semana",tempoPorTreino:"Tempo disponível",tipoCorporal:"Tipo corporal"}
const responseLabels:Record<string,string>={"perder-peso":"Perder peso","ganhar-massa":"Ganhar massa","melhorar-saude":"Melhorar saúde","aumentar-resistencia":"Aumentar resistência",homem:"Homem",mulher:"Mulher",ectomorfo:"Ectomorfo",mesomorfo:"Mesomorfo",endomorfo:"Endomorfo",beginner:"Iniciante",intermediate:"Intermediário",advanced:"Avançado",iniciante:"Iniciante",intermediario:"Intermediário",avancado:"Avançado","15-30":"15–30 min","30-45":"30–45 min","45-60":"45–60 min","60+":"60+ min"}
const percent=(n:number)=>Number.isFinite(n)?n.toLocaleString("pt-BR",{maximumFractionDigits:1})+"%":"—"
const number=(n:number)=>Number.isFinite(n)?n.toLocaleString("pt-BR"):"—"
const answerLabel=(s:string)=>s.split(",").map(piece=>responseLabels[piece.trim()]||piece.trim()).join(", ")
function Bar({value,color="indigo"}:{value:number;color?:"indigo"|"amber"}){
  return <div className="h-2 w-full rounded-full bg-white/[0.045] overflow-hidden"><div aria-hidden className={"h-full rounded-full "+(color==="amber"?"bg-amber-400/80":"bg-gradient-to-r from-indigo-500 to-indigo-300")} style={{width:Math.max(0,Math.min(100,value||0))+"%"}}/></div>
}
export default function QuizAnalyticsPage(){
  const [days,setDays]=useState(30)
  const [flow,setFlow]=useState<"premium-v1"|"legacy">("premium-v1")
  const [tab,setTab]=useState<"funnel"|"answers">("funnel")
  const [data,setData]=useState<AnalyticsData|null>(null)
  const [responses,setResponses]=useState<ResponsesData|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [reload,setReload]=useState(0)
  useEffect(()=>{
    let cancelled=false
    setLoading(true);setError("");setData(null);setResponses(null)
    async function load(){
      try{
        const endpoint=tab==="funnel"?"quiz-analytics":"quiz-responses"
        const res=await fetch(`/api/admin/${endpoint}?daysAgo=${days}&flow=${flow}`,{cache:"no-store"})
        const payload=await res.json()
        if(!res.ok)throw new Error(payload.error||"Não foi possível carregar a análise.")
        if(!cancelled){
          if(tab==="funnel"){
            if(!payload.summary||!Array.isArray(payload.steps))throw new Error("Resposta inválida da análise.")
            setData(payload)
          }else{
            if(!Array.isArray(payload.stepBreakdowns)||!payload.avatarSummary)throw new Error("Resposta inválida da análise.")
            setResponses(payload)
          }
        }
      }catch(e){if(!cancelled)setError(e instanceof Error?e.message:"Não foi possível carregar a análise.")}
      finally{if(!cancelled)setLoading(false)}
    }
    if(tab==="answers"&&flow==="legacy"){setLoading(false);return}
    void load()
    return ()=>{cancelled=true}
  },[days,flow,tab,reload])
  const maxReached=Math.max(1,...(data?.steps||[]).map(row=>row.reached))
  const dropped=(data?.steps||[]).reduce((sum,row)=>sum+row.dropped,0)
  const mostDropped=[...(data?.steps||[])].filter(row=>row.dropped>0).sort((a,b)=>b.dropped-a.dropped)[0]
  return <AdminPage title="Análise do quiz" description="Acompanhe a permanência na jornada, conclusão e perfil dos participantes." actions={<button onClick={()=>setReload(n=>n+1)} disabled={loading} className={adminSecondary+" flex items-center gap-2"}><RefreshCw className="h-4 w-4"/>Atualizar</button>}>
    <div className={adminPanel+" grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(200px,1fr)] p-4 sm:p-5"}>
      <label className="text-sm font-medium text-slate-300 block"><span className="block mb-2">Versão da jornada</span><select className={adminInput} value={flow} onChange={e=>setFlow(e.target.value as typeof flow)}><option value="premium-v1">Premium — jornada atual</option><option value="legacy">Anterior — histórico</option></select></label>
      <div><p className="text-sm font-medium text-slate-300 mb-2">Período</p><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[7,30,90,365].map(day=><button key={day} type="button" aria-pressed={day===days} className={day===days?adminPrimary:adminSecondary} onClick={()=>setDays(day)}>{day} dias</button>)}</div></div>
    </div>
    <div className="flex flex-wrap gap-2"><button type="button" aria-pressed={tab==="funnel"} onClick={()=>setTab("funnel")} className={(tab==="funnel"?adminPrimary:adminSecondary)+" flex items-center gap-2"}><BarChart2 className="h-4 w-4"/>Funil de conversão</button><button type="button" aria-pressed={tab==="answers"} onClick={()=>setTab("answers")} className={(tab==="answers"?adminPrimary:adminSecondary)+" flex items-center gap-2"}><Target className="h-4 w-4"/>Respostas e perfil</button></div>
    {flow==="legacy"?<AdminNotice tone="warning">A versão anterior registrava a chegada à última etapa como conclusão. Não compare diretamente as taxas com a jornada Premium. As respostas antigas não são exibidas porque o esquema era diferente.</AdminNotice>:<p className="text-sm text-slate-400">Conclusão após envio confirmado. A nova análise por tela registra o último passo efetivamente exibido; abandono após 30 minutos sem atividade.</p>}
    {error&&<AdminNotice onRetry={()=>setReload(n=>n+1)}>{error}</AdminNotice>}
    {loading?<AdminLoading label="Calculando a análise do quiz..."/>:tab==="funnel"&&data?<div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <AdminMetric label="Sessões iniciadas" value={number(data.summary.totalStarted)} icon={Users}/>
        <AdminMetric label="Conclusões" value={number(data.summary.totalCompleted)} icon={CheckCircle2}/>
        <AdminMetric label="Taxa de conclusão" value={data.summary.totalStarted?percent(data.summary.completionRate):"—"} icon={Target}/>
        <AdminMetric label="Em andamento" value={data.summary.activeSessions==null?"—":number(data.summary.activeSessions)} icon={Clock} detail="Sem abandono confirmado"/>
      </div>
      {flow==="premium-v1"&&data.actualScreens&&<div className={adminPanel+" p-5 sm:p-6 space-y-4"}><h2 className="font-semibold text-white">Telas efetivamente exibidas</h2><p className="text-sm text-slate-400">Disponível a partir desta atualização. Abandono na última tela registrada após 30 minutos; histórico anterior não pode ser reconstruído.</p>{data.actualScreens.trackedSessions===0?<AdminEmpty title="Nenhuma visita no novo rastreamento" description="Os novos acessos preencherão estas métricas, inclusive idade, altura, pesos, checkpoints e revisão."/>:<><div className="grid grid-cols-2 sm:grid-cols-3 gap-3"><AdminMetric label="Sessões com telas registradas" value={number(data.actualScreens.trackedSessions)} icon={Users}/><AdminMetric label="Concluídas" value={number(data.actualScreens.totalCompleted)} icon={CheckCircle2}/><AdminMetric label="Em andamento" value={number(data.actualScreens.activeSessions)} icon={Clock}/></div><div className="divide-y divide-white/[0.06]">{data.actualScreens.screens.map(row=><div key={row.screenId} className="py-3 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(120px,1fr)_minmax(100px,1fr)_120px] gap-3 items-center"><p className="text-sm text-slate-200">{row.label}</p><div className="flex gap-3 items-center"><Bar value={row.reached/data.actualScreens!.trackedSessions*100}/><span className="text-xs text-slate-300 whitespace-nowrap">{number(row.reached)} visitas</span></div><p className="text-xs text-amber-200">{row.reached?percent(row.dropRate):"—"} abandono {row.dropped>0?`(${row.dropped})`:""}</p></div>)}</div></>}</div>}
      {!data.summary.totalStarted?<div className={adminPanel}><AdminEmpty icon={BarChart2} title="Nenhuma sessão no período" description="Quando os visitantes começarem o quiz, serão exibidas as etapas visitadas e os abandonos registrados."/></div>:<>
        <div className={adminPanel+" p-5 sm:p-6 space-y-4"}><div className="flex justify-between items-start gap-3 flex-wrap"><div><h2 className="font-semibold text-white">Alcance por etapa canônica (histórico)</h2><p className="text-sm text-slate-400 mt-1">Grupos originais; abandonos atribuídos à etapa mais avançada. Mantido para comparar períodos anteriores.</p></div><span className="text-xs text-slate-400">{adminDate(data.timestamp,true)}</span></div>
          {mostDropped&&<div className="rounded-xl bg-amber-400/[0.07] border border-amber-400/15 p-4"><p className="text-xs text-amber-200">Maior volume de abandonos registrados</p><p className="mt-1 text-sm text-white font-semibold">{mostDropped.label||"Etapa "+mostDropped.step} · {number(mostDropped.dropped)} de {number(dropped)} abandonos</p></div>}
          <div className="divide-y divide-white/[0.06]">{data.steps.map(row=><div key={row.step} className="py-3 first:pt-0 last:pb-0 grid gap-2 md:grid-cols-[minmax(140px,1fr)_minmax(120px,1fr)_100px_100px] md:items-center"><div className="flex gap-2 items-start min-w-0"><span className="shrink-0 rounded-md px-2 py-1 bg-white/[0.05] text-slate-400 text-xs tabular-nums">{row.step}</span><p className="text-sm text-slate-200 self-center">{row.label||"Etapa "+row.step}</p></div><div className="flex gap-3 items-center"><Bar value={row.reached/maxReached*100}/><span className="text-xs font-medium tabular-nums text-slate-200 whitespace-nowrap">{number(row.reached)} visitas</span></div><p className="text-xs text-amber-200">{row.reached?percent(row.dropRate):"—"} abandono {row.dropped>0&&<span className="text-slate-400">({row.dropped})</span>}</p><p className="text-xs text-slate-400">{row.avgTimeSec>0?`${row.avgTimeSec}s até próxima`:"Tempo —"}</p></div>)}</div>
        </div>
      </>}
    </div>:tab==="answers"&&flow==="legacy"?<div className={adminPanel}><AdminEmpty title="Respostas antigas indisponíveis" description="Selecione a jornada Premium para consultar as respostas categorizadas."/></div>:tab==="answers"&&responses?<div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2"><AdminMetric label="Sessões registradas" value={number(responses.totalSessions)} icon={Users}/><AdminMetric label="Categorias com respostas" value={responses.stepBreakdowns.filter(row=>row.totalResponses>0).length} icon={Target}/></div>
      {responses.weekdayBreakdown&&<div className={adminPanel+" p-5 sm:p-6 space-y-3"}><h2 className="font-semibold text-white">Dias escolhidos no quiz</h2><p className="text-sm text-slate-400">Seleção múltipla: percentual entre perfis concluídos com dias exatos registrados. Registros antigos sem os dias não entram.</p>{responses.weekdayBreakdown.answeredSessions===0?<AdminEmpty title="Nenhuma seleção exata registrada no período" description="Os novos quizzes preenchidos serão incluídos automaticamente."/>:<><p className="text-xs text-slate-400">{number(responses.weekdayBreakdown.answeredSessions)} de {number(responses.weekdayBreakdown.totalCompleted)} conclusões com dias exatos</p>{responses.weekdayBreakdown.days.map(row=><div key={row.day} className="space-y-1"><div className="flex justify-between text-sm text-slate-300"><span>{row.label}</span><span>{number(row.count)} ({percent(row.percentage)})</span></div><Bar value={row.percentage}/></div>)}</>}</div>}
      {responses.stepBreakdowns.length===0?<div className={adminPanel}><AdminEmpty title="Ainda não há respostas agregadas" description="A jornada Premium registra apenas categorias autorizadas após a conclusão."/></div>:<>
        <div className={adminPanel+" p-5 sm:p-6"}><h2 className="font-semibold text-white">Perfil mais frequente por categoria</h2><p className="text-sm text-slate-400 mt-1 mb-4">Cada categoria é calculada separadamente. Não representa necessariamente uma pessoa real.</p><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Object.entries(responses.avatarSummary).filter(([key])=>key in profileLabels).map(([key,value])=><div key={key} className="rounded-xl bg-white/[0.04] p-4"><p className="text-xs text-slate-400">{profileLabels[key]}</p><p className="font-semibold text-white mt-1 break-words">{value?answerLabel(value):"—"}</p></div>)}</div></div>
        <div className={adminPanel+" p-4 sm:p-6 space-y-3"}><h2 className="font-semibold text-white">Distribuição das respostas</h2>{responses.stepBreakdowns.map(row=><details key={row.step} className="group rounded-xl border border-white/[0.08] bg-white/[0.025] p-4"><summary className="flex items-center justify-between cursor-pointer list-none gap-4"><div><p className="font-medium text-sm text-white">{row.label}</p><p className="text-xs text-slate-400 mt-1">{number(row.totalResponses)} respostas</p></div><ChevronDown className="h-4 w-4 text-slate-400 group-open:rotate-180"/></summary><div className="mt-4 space-y-3">{row.answers.map(answer=><div key={answer.answer} className="space-y-1"><div className="flex flex-wrap justify-between text-sm gap-2"><span className="text-slate-300">{answerLabel(answer.answer)}</span><span className="text-slate-400">{number(answer.count)} ({percent(answer.percentage)})</span></div><Bar value={answer.percentage}/></div>)}</div></details>)}</div>
      </>}
    </div>:null}
  </AdminPage>
}
