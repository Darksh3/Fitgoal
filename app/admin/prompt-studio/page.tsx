"use client"

import { Suspense, useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { getPromptsList, initializeDefaultPrompts } from "@/app/actions/prompt"
import { PromptTemplate } from "@/lib/schemas/prompt"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Plus, Search, Code2, AlertCircle, ChevronRight } from "lucide-react"
import Link from "next/link"
import { AdminNotice, AdminLoading, AdminEmpty, adminPanel, adminDate } from "@/components/admin/admin-ui"

function PromptStudioContent() {
  const router = useRouter()
  const [prompts, setPrompts] = useState<PromptTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [initializing, setInitializing] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [selectedStatus, setSelectedStatus] = useState<string | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    fetchPrompts()
  }, [selectedCategory, selectedStatus])

  const fetchPrompts = async () => {
    try {
      setLoading(true)
      setError("")
      const result = await getPromptsList(selectedCategory || undefined, selectedStatus || undefined)
      if (result.success) {
        setPrompts(result.data || [])
      } else { setPrompts([]); setError(result.error || "Não foi possível consultar os prompts.") }
    } catch (error) {
      setPrompts([]); setError("Não foi possível consultar os prompts.")
    } finally {
      setLoading(false)
    }
  }

  const handleInitialize = async () => {
    try {
      setInitializing(true)
      setError("")
      const result = await initializeDefaultPrompts()
      if (result.success) {
        await fetchPrompts()
        const errors=result.data?.filter(item=>item.status==="error") || []
        if(errors.length)setError(errors.length+" prompt(s) padrão não puderam ser criados.")
      } else {
        setError(result.error || "Erro ao inicializar prompts")
      }
    } catch (err) {
      setError("Não foi possível criar os prompts padrão.")
    } finally {
      setInitializing(false)
    }
  }

  const filteredPrompts = prompts.filter((p) => {
    const matchesSearch = p.key.toLowerCase().includes(searchQuery.toLowerCase()) || p.name.toLowerCase().includes(searchQuery.toLowerCase())
    return matchesSearch
  })

  const categories = ["workout", "diet", "funnel", "support", "segmentation", "followup"]
  const statuses = ["draft", "published", "archived"]

  const getCategoryColor = (category: string) => {
    const colors: Record<string, string> = {
      workout: "bg-blue-500/10 text-blue-400",
      diet: "bg-green-500/10 text-green-400",
      funnel: "bg-purple-500/10 text-purple-400",
      support: "bg-yellow-500/10 text-yellow-400",
      segmentation: "bg-pink-500/10 text-pink-400",
      followup: "bg-indigo-500/10 text-indigo-400",
    }
    return colors[category] || "bg-slate-700 text-slate-300"
  }

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      draft: "text-yellow-400",
      published: "text-green-400",
      archived: "text-slate-500",
    }
    return colors[status] || "text-slate-400"
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] sm:text-4xl font-semibold tracking-tight text-white mb-1">Prompt Studio</h1>
          <p className="text-slate-400">Gerencie registros, rascunhos e versões de prompts.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!loading && !error && !selectedCategory && !selectedStatus && prompts.length === 0 && (
            <Button
              onClick={handleInitialize}
              disabled={initializing}
              className="bg-lime-300 hover:bg-lime-200 text-[#172005] rounded-xl"
            >
              {initializing ? "Inicializando..." : "+ Criar rascunhos padrão"}
            </Button>
          )}
          <Button onClick={() => router.push("/admin/prompt-studio/editor")} className="gap-2 bg-lime-300 hover:bg-lime-200 text-[#172005] rounded-xl">
            <Plus className="w-4 h-4" />
            Novo Prompt
          </Button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <AdminNotice onRetry={fetchPrompts}>{error}</AdminNotice>
      )}

      {/* Search and Filters */}
      <AdminNotice tone="warning">Os registros do estúdio não alteram os prompts usados atualmente pela IA na geração de planos.</AdminNotice>
      <Card className="bg-slate-900 border-slate-800 p-4">
        <div className="space-y-4">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-3 w-4 h-4 text-slate-500" />
            <input
              type="text"
              aria-label="Buscar prompts por identificador ou nome"
              placeholder="Buscar por identificador ou nome..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-slate-600"
            />
          </div>

          {/* Category Filter */}
          <div>
            <label className="text-sm font-medium text-slate-300 mb-2 block">Categoria</label>
            <div className="flex flex-wrap gap-2">
              <button
                aria-pressed={selectedCategory===null}
                onClick={() => setSelectedCategory(null)}
                className={`px-3 py-1 rounded text-sm transition-colors ${
                  selectedCategory === null ? "bg-slate-700 text-white" : "bg-slate-800 text-slate-400 hover:bg-slate-700"
                }`}
              >
                Todas
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  aria-pressed={selectedCategory===cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1 rounded text-sm transition-colors ${
                    selectedCategory === cat ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-400 hover:bg-slate-700"
                  }`}
                >
                  {({workout:"Treino",diet:"Dieta",funnel:"Funil",support:"Suporte",segmentation:"Segmentação",followup:"Acompanhamento"} as Record<string,string>)[cat] || cat}
                </button>
              ))}
            </div>
          </div>

          {/* Status Filter */}
          <div>
            <label className="text-sm font-medium text-slate-300 mb-2 block">Status</label>
            <div className="flex flex-wrap gap-2">
              <button
                aria-pressed={selectedStatus===null}
                onClick={() => setSelectedStatus(null)}
                className={`px-3 py-1 rounded text-sm transition-colors ${
                  selectedStatus === null ? "bg-slate-700 text-white" : "bg-slate-800 text-slate-400 hover:bg-slate-700"
                }`}
              >
                Todos
              </button>
              {statuses.map((status) => (
                <button
                  key={status}
                  aria-pressed={selectedStatus===status}
                  onClick={() => setSelectedStatus(status)}
                  className={`px-3 py-1 rounded text-sm transition-colors ${
                    selectedStatus === status ? "bg-green-600 text-white" : "bg-slate-800 text-slate-400 hover:bg-slate-700"
                  }`}
                >
                  {({draft:"Rascunho",published:"Publicado",archived:"Arquivado"} as Record<string,string>)[status] || status}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* Prompts List */}
      {loading ? (
        <AdminLoading label="Consultando prompts..."/>
      ) : filteredPrompts.length === 0 ? (
        <div className={adminPanel}><AdminEmpty title={error?"Dados indisponíveis":"Nenhum prompt encontrado"} description={error?"Tente atualizar a consulta.":"Altere os filtros ou crie um novo prompt."} icon={Code2} action={!error?<Button onClick={()=>{setSearchQuery("");setSelectedCategory(null);setSelectedStatus(null)}} variant="outline">Limpar filtros</Button>:undefined}/></div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filteredPrompts.map((prompt) => (
            <Link key={prompt.id} href={`/admin/prompt-studio/editor?id=${encodeURIComponent(prompt.id)}`} className={adminPanel+" p-5 transition-colors hover:border-indigo-300/40 min-w-0"}>
              <div className="flex items-start gap-3 justify-between">
                <div className="min-w-0"><div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${getCategoryColor(prompt.category)}`}>{({workout:"Treino",diet:"Dieta",funnel:"Funil",support:"Suporte",segmentation:"Segmentação",followup:"Acompanhamento"} as Record<string,string>)[prompt.category]||prompt.category}</span>
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(prompt.status)}`}>{({draft:"Rascunho",published:"Publicado",archived:"Arquivado"} as Record<string,string>)[prompt.status]||prompt.status}</span>
                </div>
                  <h3 className="text-lg font-semibold text-white break-words">{prompt.name}</h3>
                  <p className="text-xs text-slate-400 font-mono break-all mt-1">{prompt.key}</p>
                  {prompt.description&&<p className="text-sm text-slate-300 leading-relaxed mt-3">{prompt.description}</p>}
                </div><ChevronRight className="h-4 w-4 shrink-0 text-slate-400"/>
              </div>
              <p className="mt-4 border-t border-white/[0.08] pt-3 text-xs text-slate-400">v{prompt.version} · {adminDate(prompt.created_at)}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

export default function PromptStudioPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400">Carregando Prompt Studio...</div>}>
      <PromptStudioContent />
    </Suspense>
  )
}
