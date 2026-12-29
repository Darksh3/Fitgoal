"use client"

import { useEffect, useState } from "react"
import { BarChart3, TrendingUp, Users, Wallet, AlertCircle, Gift, Layers, Lightbulb, RefreshCw } from "lucide-react"
import { Card } from "@/components/ui/card"

type Overview = {
  totalLeads: number; paidLeads: number; conversionRate: number | null;
  totalUsers: number; activePaid: number; activeTrials: number; accessUnknown: number;
  revenue7d: number | null; failedPayments7d: number; paymentDataIssues: number;
  excludedTestPayments: number; undatedFailed: number; timestamp: string;
}
const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

export function DashboardContent() {
  const [data, setData] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const load = async () => {
    setLoading(true); setError(""); setData(null)
    try {
      const response = await fetch("/api/admin/overview", { cache: "no-store" })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar os indicadores.")
      setData(result)
    } catch (err) { setError(err instanceof Error ? err.message : "Falha ao carregar dados.") }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])
  const metrics = data ? [
    { label: "Receita confirmada · 7 dias", value: data.revenue7d === null ? "Indisponível" : brl(data.revenue7d), icon: Wallet },
    { label: "Conversão acumulada de leads", value: data.conversionRate === null ? "—" : data.conversionRate.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%", icon: TrendingUp },
    { label: "Leads registrados", value: data.totalLeads, icon: Users },
    { label: "Contas cadastradas", value: data.totalUsers, icon: BarChart3 },
    { label: "Planos pagos ativos", value: data.activePaid, icon: Users },
    { label: "Testes ativos", value: data.activeTrials, icon: Gift },
    { label: "Falhas registradas · 7 dias", value: data.undatedFailed ? "Indisponível" : data.failedPayments7d, icon: AlertCircle },
  ] : []
  return <div className="p-4 sm:p-6 space-y-6">
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <div><h1 className="text-3xl font-bold text-white">Visão geral</h1><p className="text-slate-400">Indicadores dos registros do FitGoal</p></div>
      <button onClick={load} disabled={loading} className="rounded-lg border border-slate-700 px-4 py-2 flex gap-2 items-center text-sm text-white disabled:opacity-50"><RefreshCw className="w-4 h-4" /> Atualizar</button>
    </div>
    {loading && <Card role="status" className="bg-slate-900 border-slate-800 p-8 text-slate-300">Consultando registros...</Card>}
    {error && <Card role="alert" className="bg-red-500/10 border-red-500/50 p-4 text-red-300">{error} Nenhuma métrica foi substituída por zero.</Card>}
    {data && <>
      <p className="text-xs text-slate-400">Consultado em {new Date(data.timestamp).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>
      {(data.paymentDataIssues > 0 || data.accessUnknown > 0 || data.excludedTestPayments > 0 || data.undatedFailed > 0) && <Card className="bg-amber-500/10 border-amber-500/40 p-4 space-y-1 text-amber-200 text-sm">
        {data.paymentDataIssues > 0 && <p>{data.paymentDataIssues} registro(s) confirmado(s) sem data ou valor compatível. Receita indisponível até conciliação.</p>}
        {data.accessUnknown > 0 && <p>{data.accessUnknown} conta(s) ativa(s) com plano ou vencimento não identificado; fora das categorias pagas e teste.</p>}
        {data.excludedTestPayments > 0 && <p>{data.excludedTestPayments} registro(s) de diagnóstico excluído(s).</p>}
        {data.undatedFailed > 0 && <p>{data.undatedFailed} falha(s) sem data.</p>}
      </Card>}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {metrics.map(({label,value,icon:Icon}) => <Card key={label} className="bg-slate-900 border-slate-800 p-5">
          <Icon className="w-5 h-5 text-lime-400 mb-4"/><p className="text-slate-400 text-sm">{label}</p><p className="text-2xl font-bold text-white mt-1">{value}</p>
        </Card>)}
      </div>
      <p className="text-xs text-slate-400">Receita bruta confirmada em BRL, conforme registros; não representa receita líquida nem recorrente. Conversão de leads é acumulada, não de anúncios.</p>
    </>}
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <Card className="bg-slate-900 border-slate-800 p-5 space-y-3">
        <h2 className="text-white font-semibold">Operações</h2>
        {[["Leads","/admin/leads"],["Pagamentos","/admin/payments"],["Usuários","/admin/users"],["Trial gratuito","/admin/trial"]].map(([label,href]) => <a key={href} href={href} className="block p-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm">{label} →</a>)}
      </Card>
      <Card className="bg-slate-900 border-slate-800 p-5 space-y-3">
        <h2 className="text-white font-semibold">Produto</h2>
        <a href="/admin/quiz-analytics" className="flex gap-2 p-3 rounded-lg bg-slate-800 text-slate-200 text-sm"><BarChart3 className="w-4 h-4"/> Análise do quiz</a>
        <a href="/admin/quiz-builder" className="flex gap-2 p-3 rounded-lg bg-slate-800 text-slate-200 text-sm"><Layers className="w-4 h-4"/> Quiz Builder</a>
        <a href="/admin/prompt-studio" className="flex gap-2 p-3 rounded-lg bg-slate-800 text-slate-200 text-sm"><Lightbulb className="w-4 h-4"/> Prompt Studio</a>
      </Card>
    </div>
  </div>
}
