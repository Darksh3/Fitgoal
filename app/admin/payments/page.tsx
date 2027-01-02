"use client"

import { useState, useEffect } from "react"
import { Search, RefreshCw } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { CheckoutReadinessPanel } from "@/components/admin/checkout-readiness"

interface Payment {
  id: string
  asaasPaymentId?: string
  leadId?: string
  status: string
  value: number | null
  currency?: string
  billingType?: string
  customerEmail?: string
  customerName?: string
  confirmedDate?: string
  updatedAt?: string
  description?: string
  controlledLiveTest?: boolean
}

export default function PaymentsPage() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedStatus, setSelectedStatus] = useState("all")
  const [stats, setStats] = useState({
    total: 0,
    confirmed: 0,
    pending: 0,
    failed: 0,
    totalValue: null as number | null,
  })

  useEffect(() => {
    fetchPayments()
  }, [])

  const fetchPayments = async () => {
    try {
      setLoading(true)
      const response = await fetch("/api/admin/payments?limit=500")
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Erro ao carregar pagamentos")
      setError("")
      setPayments(data.payments || [])
      setStats(data.stats)
      setNotice([data.partial ? "Lista limitada; indicadores incluem todos os registros do período." : "", data.withoutDate ? data.withoutDate + " registro(s) sem data fora do período." : ""].filter(Boolean).join(" "))
    } catch (error) {
      setError(error instanceof Error ? error.message : "Erro ao carregar pagamentos")
      setPayments([])
    } finally {
      setLoading(false)
    }
  }

  const filteredPayments = payments.filter((payment) => {
    const matchesSearch =
      !searchQuery ||
      payment.customerEmail?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      payment.customerName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      payment.asaasPaymentId?.includes(searchQuery)

    const matchesStatus = selectedStatus === "all" || payment.status === selectedStatus

    return matchesSearch && matchesStatus
  })

  const statusColors: Record<string, { badge: string; text: string }> = {
    CONFIRMED: { badge: "bg-green-500/10 border-green-500", text: "text-green-400" },
    PENDING: { badge: "bg-yellow-500/10 border-yellow-500", text: "text-yellow-400" },
    OVERDUE: { badge: "bg-orange-500/10 border-orange-500", text: "text-orange-400" },
    FAILED: { badge: "bg-red-500/10 border-red-500", text: "text-red-400" },
    REFUNDED: { badge: "bg-blue-500/10 border-blue-500", text: "text-blue-400" },
  }

  const getStatusColor = (status: string) => {
    return statusColors[status] || { badge: "bg-slate-700/10 border-slate-600", text: "text-slate-400" }
  }

  return (
    <div className="p-4 sm:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap gap-4 items-center justify-between">
        <div><h1 className="text-3xl font-semibold tracking-tight text-white mb-2">Pagamentos</h1>
        <p className="text-slate-400">Asaas · últimos 30 dias por atividade (Stripe apenas histórico)</p></div>
        <button onClick={fetchPayments} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-white hover:bg-white/[0.08] disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Atualizar</button>
      </div>

      <CheckoutReadinessPanel />
      <p className="text-xs text-slate-400 leading-relaxed">Valores e estados conforme registros internos. A conciliação independente com os gateways ainda está pendente; não utilize estes números como receita liquidada.</p>
      {error && <p className="text-red-300" role="alert">{error}</p>}
      {notice && <p className="text-amber-300">{notice}</p>}
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-5 gap-4">
        <Card className="bg-[#111521] border-white/[0.07] p-4 sm:p-5">
          <p className="text-slate-400 text-sm mb-2">Total de Transações</p>
          <p className="text-3xl font-bold text-white">{error || loading ? "—" : stats.total}</p>
        </Card>
        <Card className="bg-[#111521] border-white/[0.07] p-4 sm:p-5">
          <p className="text-slate-400 text-sm mb-2">Marcadas como confirmadas</p>
          <p className="text-3xl font-bold text-green-400">{error || loading ? "—" : stats.confirmed}</p>
        </Card>
        <Card className="bg-[#111521] border-white/[0.07] p-4 sm:p-5">
          <p className="text-slate-400 text-sm mb-2">Pendentes</p>
          <p className="text-3xl font-bold text-yellow-400">{error || loading ? "—" : stats.pending}</p>
        </Card>
        <Card className="bg-[#111521] border-white/[0.07] p-4 sm:p-5">
          <p className="text-slate-400 text-sm mb-2">Falhadas</p>
          <p className="text-3xl font-bold text-red-400">{error || loading ? "—" : stats.failed}</p>
        </Card>
        <Card className="bg-[#111521] border-white/[0.07] p-4 sm:p-5">
          <p className="text-slate-400 text-sm mb-2">Valor bruto registrado</p>
          <p className="text-2xl font-bold text-lime-400">{error || loading || stats.totalValue === null ? "—" : stats.totalValue.toLocaleString("pt-BR", {style:"currency",currency:"BRL"})}</p>
        </Card>
      </div>

      {/* Filters */}
      <Card className="bg-[#111521] border-white/[0.07] p-4">
        <div className="flex flex-col md:flex-row gap-4">
          {/* Search */}
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-3 w-4 h-4 text-slate-500" />
            <Input
              placeholder="Buscar por email, nome ou ID de transação..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 bg-slate-800 border-slate-700 text-white"
            />
          </div>

          {/* Status Filter */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-4 py-2 bg-slate-800 border border-slate-700 text-white rounded-lg text-sm"
          >
            <option value="all">Todos os Status</option>
            <option value="CONFIRMED">Confirmadas</option>
            <option value="PENDING">Pendentes</option>
            <option value="OVERDUE">Vencidas</option>
            <option value="FAILED">Falhadas</option>
            <option value="REFUNDED">Reembolsadas</option>
          </select>
        </div>
      </Card>

      {/* Table */}
      <Card className="bg-[#111521] border-white/[0.07] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-slate-800 bg-slate-800/50">
              <tr>
                <th className="px-6 py-3 text-left text-sm font-semibold text-slate-300">Email</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-slate-300">Status</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-slate-300">Valor</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-slate-300">Tipo</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-slate-300">Data</th>
                
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-400">
                    Carregando pagamentos...
                  </td>
                </tr>
              ) : error ? (
                <tr><td colSpan={5} className="px-6 py-8 text-center text-red-300">Dados indisponíveis</td></tr>
              ) : filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-400">
                    Nenhum pagamento encontrado
                  </td>
                </tr>
              ) : (
                filteredPayments.map((payment) => {
                  const colors = getStatusColor(payment.status)
                  return (
                    <tr key={payment.id} className="hover:bg-slate-800/50 transition-colors">
                      <td className="px-6 py-4 text-sm text-white font-medium">{payment.customerEmail || "-"}{payment.controlledLiveTest&&<span className="block text-xs text-amber-300">Teste controlado · pagamento real</span>}</td>
                      <td className="px-6 py-4">
                        <span className={`text-xs font-semibold px-2 py-1 rounded-full border ${colors.badge} ${colors.text}`}>
                          {payment.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-white font-semibold">
                        {payment.value === null ? "—" : (payment.currency || "") + " " + payment.value.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-300">{payment.billingType || "-"}</td>
                      <td className="px-6 py-4 text-sm text-slate-400">
                        {payment.confirmedDate ? new Date(payment.confirmedDate).toLocaleDateString("pt-BR") : "-"}
                      </td>

                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-4 border-t border-slate-800 bg-slate-800/50 flex items-center justify-between">
          <p className="text-sm text-slate-400">
            {filteredPayments.length} pagamentos
          </p>
          <p className="text-sm text-slate-500">
            Total: {payments.length} pagamentos
          </p>
        </div>
      </Card>
    </div>
  )
}
