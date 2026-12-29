"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"

interface PlanManagerProps {
    userId: string
}

export function AdminPlanManager({ userId }: PlanManagerProps) {
    const [plan, setPlan] = useState<any>(null)
    const [error, setError] = useState("")
    const [saving, setSaving] = useState(false)
    const [daysToAdd, setDaysToAdd] = useState("")
    const [loading, setLoading] = useState(true)

  // Corrigido: useEffect ausente causava loading infinito e nunca carregava dados
  useEffect(() => {
        if (userId) {
                fetchPlan()
        }
  }, [userId])

  const fetchPlan = async () => {
        try {
                const res = await fetch(`/api/admin/user-plan?userId=${userId}`)
                const data = await res.json()
                if (!res.ok) throw new Error(data.error || "Falha ao carregar plano")
                setError("")
                setPlan(data)
        } catch (error) {
                setError(error instanceof Error ? error.message : "Falha ao carregar plano")
        } finally {
                setLoading(false)
        }
  }

  const addDays = async () => {
        setSaving(true); setError("")
        try {
                const res = await fetch("/api/admin/user-plan", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ userId, action: "add-days", daysToAdd: parseInt(daysToAdd) })
                })
                if (!res.ok) { const data=await res.json(); throw new Error(data.error || "Falha ao estender plano") }
                if (res.ok) {
                          fetchPlan()
                          setDaysToAdd("")
                }
        } catch (error) {
                setError(error instanceof Error ? error.message : "Falha ao estender plano")
        } finally { setSaving(false) }
  }

  if (loading) return <div className="text-slate-300">Carregando plano...</div>
    
      return (
        <Card className="bg-slate-700 border-slate-600 p-6">
              <h3 className="text-white text-lg font-semibold mb-4">Gerenciar Plano</h3>
              <div className="space-y-4">
                      {error && <p role="alert" className="text-red-300">{error}</p>}
                      <div>
                                <p className="text-slate-300">Tipo: {plan?.subscription || "Sem plano"}</p>
                                <p className="text-slate-300">Expira em: {plan?.expirationDate ? new Date(plan.expirationDate).toLocaleDateString("pt-BR") : "Sem data"}</p>
                                <p className={plan?.blocked ? "text-red-400" : "text-green-400"}>
                                            Status: {({paid:"Pago ativo",trial:"Teste ativo",expired:"Expirado",blocked:"Bloqueado",inactive:"Inativo",unknown:"Revisar"} as Record<string,string>)[plan?.accessStatus || "unknown"]}
                                </p>
                      </div>
                      <div className="border-t border-slate-600 pt-4">
                                <label className="block text-sm text-slate-300 mb-2">Adicionar dias extras</label>
                                <div className="flex gap-2">
                                            <Input
                                                            type="number"
                                                            value={daysToAdd}
                                                            onChange={(e) => setDaysToAdd(e.target.value)}
                                                            placeholder="Número de dias"
                                                            className="bg-slate-800 border-slate-600 text-white"
                                                          />
                                            <Button
                                                            onClick={addDays}
                                                            className="bg-green-600 hover:bg-green-700"
                                                            disabled={saving || !daysToAdd || !plan?.expirationDate}
                                                          >
                                                          Adicionar
                                            </Button>
                                </div>
                      </div>
              </div>
        </Card>
      )
}
