"use client"

import { Users,Activity,CalendarDays,Target } from "lucide-react"
import { AdminMetric,AdminEmpty,adminPanel } from "@/components/admin/admin-ui"

type Distribution=Record<string,number>
function DistributionPanel({title,values,tone="indigo"}:{title:string;values:Distribution|undefined;tone?:"indigo"|"lime"}){
  const rows=Object.entries(values||{}).filter(([,v])=>typeof v==="number"&&v>0).sort(([,a],[,b])=>b-a)
  const max=Math.max(1,...rows.map(([,v])=>v))
  return <section className={adminPanel+" min-w-0 p-5"}>
    <h3 className="font-semibold text-white">{title}</h3>
    {rows.length===0?<AdminEmpty title="Sem registros" description="Esta distribuição ainda não possui dados."/>:
    <div className="mt-5 space-y-4">{rows.map(([label,value])=><div key={label}><div className="mb-2 flex items-start justify-between gap-2 text-sm"><span className="min-w-0 break-words text-slate-300">{label}</span><span className="font-semibold tabular-nums text-white">{value.toLocaleString("pt-BR")}</span></div><div className="h-2.5 overflow-hidden rounded-full bg-white/[0.06]" role="img" aria-label={label+": "+value+" registros"}><div className={"h-full rounded-full "+(tone==="lime"?"bg-gradient-to-r from-lime-600 to-lime-300":"bg-gradient-to-r from-indigo-600 to-violet-400")} style={{width:value/max*100+"%"}}/></div></div>)}</div>}
  </section>
}
export function SegmentsAnalytics({analytics}:{analytics:any}){
  const mean=(data:any,suffix:string)=>typeof data?.average==="number"&&Number.isFinite(data.average)&&data.average>0?data.average+" "+suffix:"—"
  const range=(data:any,suffix:string)=>data?.min>0&&data?.max>0?data.min+"–"+data.max+" "+suffix:"Não informado"
  const genders=Object.entries(analytics.genderDistribution||{}).filter(([,count])=>Number(count)>0)
  return <div className="space-y-4">
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
      <AdminMetric label="Leads registrados" value={analytics.totalLeads} icon={Users}/>
      <AdminMetric label="Idade média" value={mean(analytics.ageStats,"anos")} icon={CalendarDays} detail={range(analytics.ageStats,"anos")}/>
      <AdminMetric label="Peso médio" value={mean(analytics.weightStats,"kg")} icon={Activity} detail={range(analytics.weightStats,"kg")}/>
      <AdminMetric label="Gêneros registrados" value={genders.filter(([label])=>label!=="não informado").length} icon={Target}/>
    </div>
    <div className="grid lg:grid-cols-2 gap-4">
      <DistributionPanel title="Distribuição por idade" values={analytics.ageStats?.distribution}/>
      <DistributionPanel title="Distribuição por gênero" values={analytics.genderDistribution} tone="lime"/>
      <DistributionPanel title="Distribuição por peso" values={analytics.weightStats?.distribution}/>
      <DistributionPanel title="Tipo de corpo declarado" values={analytics.bodyTypeDistribution}/>
      <DistributionPanel title="Objetivos declarados" values={analytics.objectivesDistribution} tone="lime"/>
      <DistributionPanel title="Experiência de treino" values={analytics.experienceDistribution}/>
    </div>
  </div>
}
