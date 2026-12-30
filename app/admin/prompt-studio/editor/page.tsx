"use client"

import { Suspense,useState,useEffect } from "react"
import Link from "next/link"
import { useRouter,useSearchParams } from "next/navigation"
import { getPromptForEditing,savePromptDraft,publishPrompt,createFixture } from "@/app/actions/prompt"
import { PromptEditorWithPreview } from "@/components/prompt-editor/monaco-editor"
import { Save,ArrowLeft,CheckCircle,Zap,Plus } from "lucide-react"
import { AdminPage,AdminLoading,AdminNotice,AdminEmpty,AdminDialog,adminPanel,adminInput,adminPrimary,adminSecondary,adminDate } from "@/components/admin/admin-ui"

function PromptEditorContent(){
  const router=useRouter()
  const searchParams=useSearchParams()
  const promptId=searchParams.get("id")
  const [prompt,setPrompt]=useState<any>(null)
  const [fixtures,setFixtures]=useState<any[]>([])
  const [auditLogs,setAuditLogs]=useState<any[]>([])
  const [loading,setLoading]=useState(!!promptId)
  const [saving,setSaving]=useState(false)
  const [publishing,setPublishing]=useState(false)
  const [fixtureSaving,setFixtureSaving]=useState(false)
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  const [confirm,setConfirm]=useState<"publish"|null>(null)
  const [fixtureName,setFixtureName]=useState("")
  const [fixturePayload,setFixturePayload]=useState("{}")
  const [showFixture,setShowFixture]=useState(false)
  const [key,setKey]=useState("")
  const [name,setName]=useState("")
  const [category,setCategory]=useState("support")
  const [template,setTemplate]=useState("")
  const [description,setDescription]=useState("")
  const [dirty,setDirty]=useState(false)
  const [activeTab,setActiveTab]=useState<"edit"|"test"|"publish">("edit")
  const markDirty=()=>{setDirty(true);setNotice("")}
  const loadPrompt=async()=>{
    if(!promptId)return
    setLoading(true);setError("")
    try{
      const result=await getPromptForEditing(promptId)
      if(!result.success||!result.data)throw new Error(result.error||"Não foi possível carregar o prompt.")
      const {template:t,fixtures:items,auditLogs:logs}=result.data
      setPrompt(t);setKey(t.key);setName(t.name);setCategory(t.category);setTemplate(t.template_text);setDescription(t.description||"")
      setFixtures(items||[]);setAuditLogs(logs||[]);setDirty(false)
    }catch(err){setPrompt(null);setError(err instanceof Error?err.message:"Não foi possível carregar o prompt.")}
    finally{setLoading(false)}
  }
  useEffect(()=>{if(promptId) void loadPrompt()},[promptId])
  const handleSave=async()=>{
    if((promptId&&prompt?.status!=="draft")||!key.trim()||!template.trim()){setError("Identificador e conteúdo são obrigatórios.");setConfirm(null);return}
    setSaving(true);setError("");setNotice("")
    try{
      const result=await savePromptDraft(promptId,{key:key.trim(),name:name.trim()||key.trim(),category:category as any,template_text:template,description},"admin")
      if(!result.success||!result.data)throw new Error(result.error||"Não foi possível salvar.")
      setPrompt(result.data);setDirty(false);setNotice("Prompt salvo.")
      if(!promptId)router.replace("/admin/prompt-studio/editor?id="+encodeURIComponent(result.data.id))
    }catch(err){setError(err instanceof Error?err.message:"Não foi possível salvar.")}
    finally{setSaving(false);setConfirm(null)}
  }
  const handlePublish=async()=>{
    if(!promptId||dirty||prompt?.status!=="draft")return
    setPublishing(true);setError("");setNotice("")
    try{
      const result=await publishPrompt(promptId,"admin")
      if(!result.success||!result.data)throw new Error(result.error||"Não foi possível publicar.")
      setPrompt(result.data);setNotice("Registro publicado; a geração de planos não foi alterada.");await loadPrompt()
    }catch(err){setError(err instanceof Error?err.message:"Não foi possível publicar.")}
    finally{setPublishing(false);setConfirm(null)}
  }
  const handleFixture=async()=>{
    if(!promptId||!key||prompt?.status!=="draft")return
    setFixtureSaving(true);setError("");setNotice("")
    try{
      const payload=JSON.parse(fixturePayload)
      if(!fixtureName.trim()||!payload||typeof payload!=="object"||Array.isArray(payload))throw new Error("Informe nome e um objeto JSON válido.")
      const data={name:fixtureName.trim(),payload_json:payload,description:"Caso de teste de "+key} as Parameters<typeof createFixture>[1]
      const result=await createFixture(key,data,"admin")
      if(!result.success||!result.data)throw new Error(result.error||"Não foi possível salvar o caso de teste.")
      setFixtures(old=>[...old,result.data]);setFixtureName("");setFixturePayload("{}");setShowFixture(false);setNotice("Caso de teste salvo.")
    }catch(err){setError(err instanceof Error?err.message:"Não foi possível salvar o caso de teste.")}
    finally{setFixtureSaving(false)}
  }
  const status=prompt?.status
  const editable=!promptId||status==="draft"
  const tabs=[["edit","Editor"],["test","Casos de teste"],["publish","Publicação"]] as const
  return <AdminPage title={promptId?"Editar prompt":"Novo prompt"} description={promptId?"Gerencie o conteúdo e acompanhe as versões registradas.":"Crie um prompt com identificador próprio."} actions={<Link href="/admin/prompt-studio" className={adminSecondary+" flex gap-2 items-center"}><ArrowLeft className="h-4 w-4"/>Voltar</Link>}>
    {error&&<AdminNotice>{error}</AdminNotice>}
    {notice&&<AdminNotice tone="success">{notice}</AdminNotice>}
    {loading?<AdminLoading label="Consultando prompt..."/>:promptId&&!prompt?<div className={adminPanel}><AdminEmpty title="Prompt indisponível" description="Não foi possível consultar este registro." action={<button onClick={loadPrompt} className={adminSecondary}>Tentar novamente</button>}/></div>:<>
      <div className={adminPanel+" p-4 sm:p-6 space-y-4"}>
        <div className="flex items-center flex-wrap justify-between gap-3"><h2 className="font-semibold text-white">Informações básicas</h2>{status&&<span className="rounded-full bg-indigo-400/10 text-indigo-200 px-3 py-1 text-xs">{({published:"Publicado",draft:"Rascunho",archived:"Arquivado"} as Record<string,string>)[status]||status} · v{prompt.version}</span>}</div>
        <div className="grid gap-4 lg:grid-cols-3">
          <label className="text-sm text-slate-300 space-y-2"><span className="block font-medium">Identificador único</span><input value={key} disabled={!!promptId||!editable} onChange={e=>{setKey(e.target.value);markDirty()}} placeholder="ex: plan.workout.generate" className={adminInput}/></label>
          <label className="text-sm text-slate-300 space-y-2"><span className="block font-medium">Nome</span><input value={name} disabled={!editable} onChange={e=>{setName(e.target.value);markDirty()}} placeholder="Nome descritivo" className={adminInput}/></label>
          <label className="text-sm text-slate-300 space-y-2"><span className="block font-medium">Categoria</span><select value={category} disabled={!editable} onChange={e=>{setCategory(e.target.value);markDirty()}} className={adminInput}>{[["workout","Treino"],["diet","Dieta"],["funnel","Funil"],["support","Suporte"],["segmentation","Segmentação"],["followup","Acompanhamento"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        </div>
        <label className="block space-y-2 text-sm text-slate-300"><span className="block font-medium">Descrição</span><textarea value={description} disabled={!editable} onChange={e=>{setDescription(e.target.value);markDirty()}} placeholder="Propósito deste prompt" className={adminInput+" min-h-20 resize-y"}/></label>
      </div>
      <AdminNotice tone="warning">Este estúdio gerencia registros de prompts. A geração de treino e dieta ainda usa prompts definidos no código, sem integração com estas versões.</AdminNotice>{!editable&&<AdminNotice tone="warning">Este registro não pode ser editado. <Link href="/admin/prompt-studio/editor" className="underline">Crie um novo rascunho</Link> para propor alterações.</AdminNotice>}
      <div className="flex flex-wrap gap-2">{tabs.map(([value,label])=><button type="button" key={value} aria-pressed={activeTab===value} onClick={()=>setActiveTab(value)} className={activeTab===value?adminPrimary:adminSecondary}>{label}</button>)}</div>
      <div className={adminPanel+" min-w-0 p-4 sm:p-6"}>
        {activeTab==="edit"&&<div className="space-y-4"><div className="min-w-0 overflow-x-auto">{editable?<PromptEditorWithPreview value={template} onChange={value=>{setTemplate(value);markDirty()}}/>:<pre className="whitespace-pre-wrap break-words rounded-xl bg-black/20 p-4 text-sm text-slate-200">{template}</pre>}</div>
          {editable&&<div className="flex flex-wrap items-center gap-3"><button onClick={handleSave} disabled={saving||publishing||!key.trim()||!template.trim()} className={adminPrimary+" inline-flex items-center gap-2"}><Save className="h-4 w-4"/>{saving?"Salvando...":"Salvar rascunho"}</button>{dirty&&<span className="text-xs text-amber-200">Alterações não salvas</span>}</div>}
        </div>}
        {activeTab==="test"&&<div className="space-y-4">
          <AdminNotice tone="warning">A execução de testes de IA ainda não está conectada. Cadastre e revise casos de teste, sem resultados, latência ou custos simulados.</AdminNotice>
          {!promptId?<AdminEmpty title="Salve o prompt primeiro" description="Os casos de teste serão associados ao identificador salvo."/>:<>
            <div className="flex flex-wrap justify-between gap-3 items-center"><h2 className="font-semibold">Casos de teste ({fixtures.length})</h2>{editable&&<button onClick={()=>setShowFixture(v=>!v)} className={adminSecondary+" inline-flex items-center gap-2"}><Plus className="h-4 w-4"/>Novo caso</button>}</div>
            {showFixture&&editable&&<div className="space-y-3 rounded-xl border border-white/[0.08] p-4"><label className="block text-sm text-slate-300">Nome<input value={fixtureName} onChange={e=>setFixtureName(e.target.value)} className={adminInput+" mt-2"}/></label><label className="block text-sm text-slate-300">Objeto JSON<textarea value={fixturePayload} onChange={e=>setFixturePayload(e.target.value)} className={adminInput+" mt-2 min-h-24 font-mono"}/></label><div className="flex gap-2"><button disabled={fixtureSaving} onClick={handleFixture} className={adminPrimary}>{fixtureSaving?"Salvando...":"Salvar caso"}</button><button onClick={()=>setShowFixture(false)} disabled={fixtureSaving} className={adminSecondary}>Cancelar</button></div></div>}
            {fixtures.length===0?<AdminEmpty title="Nenhum caso de teste registrado"/>:fixtures.map(f=><details key={f.id} className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-4"><summary className="cursor-pointer text-sm font-semibold">{f.name}</summary><pre className="mt-3 overflow-x-auto rounded-lg bg-black/20 p-3 text-xs text-slate-300">{JSON.stringify(f.payload_json,null,2)}</pre></details>)}
          </>}
        </div>}
        {activeTab==="publish"&&<div className="space-y-4">
          {!promptId?<AdminEmpty title="Salve o rascunho primeiro" description="A publicação requer um registro salvo."/>:<>
            <div className="flex flex-wrap justify-between items-center gap-3"><div><h2 className="font-semibold">Publicação do prompt</h2><p className="mt-1 text-sm text-slate-400">{status==="published"?"O registro está marcado como publicado.":"A publicação muda apenas o registro do estúdio, não os prompts usados pelo gerador."}</p></div>{status==="published"?<span className="text-lime-200 text-sm flex gap-2 items-center"><CheckCircle className="h-4 w-4"/>Publicado</span>:status==="draft"?<button disabled={dirty||publishing||saving} onClick={()=>setConfirm("publish")} className={adminPrimary+" flex gap-2 items-center"}><Zap className="h-4 w-4"/>Publicar registro</button>:null}</div>
            {dirty&&<p className="text-sm text-amber-200">Salve as alterações antes de publicar.</p>}
            <div className="border-t border-white/10 pt-4"><h3 className="font-semibold">Histórico registrado</h3>{auditLogs.length===0?<AdminEmpty title="Sem eventos de auditoria"/>:<div className="space-y-2 mt-3">{auditLogs.map((item,index)=><div key={item.id||index} className="flex flex-wrap justify-between gap-2 rounded-xl bg-white/[0.025] p-3 text-sm"><span>{item.action||"Evento"}</span><span className="text-slate-400">{adminDate(item.created_at,true)}</span></div>)}</div>}</div>
            <p className="text-xs text-slate-400">A restauração automática de versões anteriores ainda não está implementada.</p>
          </>}
        </div>}
      </div>
    </>}
    {confirm&&<AdminDialog title="Publicar este registro?" onClose={()=>{if(!saving&&!publishing)setConfirm(null)}}><p className="text-sm text-slate-300">A publicação altera o registro do estúdio. Não altera o código ou os prompts usados atualmente na geração de planos.</p><div className="mt-6 flex justify-end gap-2"><button className={adminSecondary} disabled={saving||publishing} onClick={()=>setConfirm(null)}>Cancelar</button><button className={adminPrimary} disabled={saving||publishing} onClick={handlePublish}>{saving||publishing?"Processando...":"Confirmar"}</button></div></AdminDialog>}
  </AdminPage>
}
export default function PromptEditorPage(){return <Suspense fallback={<AdminLoading label="Carregando editor..."/>}><PromptEditorContent/></Suspense>}
