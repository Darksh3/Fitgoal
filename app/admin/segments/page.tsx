"use client"
import { useEffect,useRef,useState } from "react"
import { Plus,RefreshCw,SlidersHorizontal,Users,UserRound,Activity,Target,ArrowUpRight } from "lucide-react"
import { AdminPage,AdminLoading,AdminNotice,AdminEmpty,adminPanel,adminPrimary,adminSecondary } from "@/components/admin/admin-ui"
import { SegmentsAnalytics } from "@/components/admin/segments-analytics"
import { FilterBuilder,type SegmentFilterValues } from "@/components/admin/filter-builder"

const presets: {name:string;description:string;filters:Partial<SegmentFilterValues>;icon:typeof Users}[]=[
  {name:"Mulheres · 25–35",description:"Gênero feminino e faixa de idade",filters:{gender:["Feminino"],ageMin:"25",ageMax:"35"},icon:Users},
  {name:"Homens · IMC ≥ 25",description:"Gênero masculino e IMC registrado",filters:{gender:["Masculino"],imcMin:"25"},icon:UserRound},
  {name:"Iniciantes",description:"Experiência iniciante declarada",filters:{trainingExperience:["Iniciante","Nenhuma"]},icon:Activity},
  {name:"Objetivo: perder peso",description:"Objetivo declarado no quiz",filters:{objectives:["Perder peso"]},icon:Target},
]
export default function SegmentsPage(){
  const [analytics,setAnalytics]=useState<any>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [builder,setBuilder]=useState<{key:number;filters:Partial<SegmentFilterValues>}>()
  const builderRef=useRef<HTMLDivElement>(null)
  const fetchAnalytics=async()=>{
    setLoading(true);setError("")
    try{
      const response=await fetch("/api/admin/analytics",{cache:"no-store"})
      const data=await response.json()
      if(!response.ok||!data.stats)throw new Error(data.error||"Não foi possível consultar os segmentos.")
      setAnalytics(data.stats)
    }catch(err){setAnalytics(null);setError(err instanceof Error?err.message:"Não foi possível consultar os segmentos.")}
    finally{setLoading(false)}
  }
  useEffect(()=>{void fetchAnalytics()},[])
  useEffect(()=>{if(builder)builderRef.current?.scrollIntoView({block:"start",behavior:"instant"})},[builder])
  const openBuilder=(filters:Partial<SegmentFilterValues>={})=>setBuilder(old=>({key:(old?.key??0)+1,filters}))
  return <AdminPage title="Segmentos" description="Entenda a composição da audiência e consulte recortes dos dados registrados." actions={<>
    <button disabled={loading} onClick={fetchAnalytics} className={adminSecondary+" inline-flex gap-2 items-center"}><RefreshCw className={"h-4 w-4 "+(loading?"animate-spin":"")}/>Atualizar</button>
    <button onClick={()=>openBuilder()} className={adminPrimary+" inline-flex items-center gap-2"}><Plus className="h-4 w-4"/>Novo filtro</button>
  </>}>
    {error&&<AdminNotice onRetry={fetchAnalytics}>{error}</AdminNotice>}
    {loading?<AdminLoading label="Consultando dados demográficos..."/>:analytics&&analytics.totalLeads>0?<SegmentsAnalytics analytics={analytics}/>:!error?<div className={adminPanel}><AdminEmpty title="Sem leads registrados" description="As distribuições da audiência serão exibidas assim que houver dados." icon={Users}/></div>:null}
    <section className="space-y-4"><div><h2 className="text-xl font-semibold tracking-tight text-white">Modelos de filtro</h2><p className="text-sm text-slate-400 mt-1">Carregue um modelo no construtor ou ajuste os critérios antes de consultar.</p></div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {presets.map(p=><button key={p.name} onClick={()=>openBuilder(p.filters)} className={adminPanel+" flex flex-col items-start text-left min-w-0 p-4 transition-colors hover:border-indigo-300/40"}>
          <div className="flex w-full justify-between gap-3"><span className="rounded-xl bg-indigo-400/10 p-2.5 text-indigo-200"><p.icon className="h-5 w-5"/></span><ArrowUpRight className="h-4 w-4 text-slate-400"/></div>
          <h3 className="mt-4 font-semibold text-white">{p.name}</h3><p className="mt-1 text-xs leading-relaxed text-slate-400">{p.description}</p>
        </button>)}
      </div>
    </section>
    {builder&&<div ref={builderRef} className="scroll-mt-24"><FilterBuilder key={builder.key} initialFilters={builder.filters} onClose={()=>setBuilder(undefined)}/></div>}
  </AdminPage>
}
