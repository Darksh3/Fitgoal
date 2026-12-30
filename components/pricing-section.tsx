"use client"

import type React from "react"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { PLAN_CATALOG } from "@/lib/checkout-catalog"
import { ArrowRight } from "lucide-react"

interface PricingSectionProps {
  gender: string
  discount: number
}

const plans = [
  {
    id: "monthly",
    name: "PLANO MENSAL",
    targetPrice: PLAN_CATALOG.mensal.amountCents/100,
    original: PLAN_CATALOG.mensal.previousAmountCents/100,
    period: "por dia",
    tag: null,
    key: "mensal",
  },
  {
    id: "quarterly",
    name: "PLANO TRIMESTRAL",
    targetPrice: PLAN_CATALOG.trimestral.amountCents/100,
    original: PLAN_CATALOG.trimestral.previousAmountCents/100,
    period: "por dia (méd.)",
    tag: "TRÊS MESES",
    key: "trimestral",
  },
  {
    id: "semiannual",
    name: "PLANO SEMESTRAL",
    targetPrice: PLAN_CATALOG.semestral.amountCents/100,
    original: PLAN_CATALOG.semestral.previousAmountCents/100,
    period: "por dia (méd.)",
    tag: "MELHOR VALOR",
    key: "semestral",
  },
]

export function PricingSection({ gender }: PricingSectionProps) {
  const router = useRouter()
  const [selectedPlan, setSelectedPlan] = useState("quarterly")
  const [particles, setParticles] = useState<Array<{ id: number; tx: string; ty: string }>>([])
  const [particleId, setParticleId] = useState(0)

  useEffect(() => {
    const particleInterval = setInterval(() => {
      const newParticle = {
        id: particleId,
        tx: `${(Math.random() - 0.5) * 60}px`, // reduced spread from 100px to 60px for more compact glow, increased frequency
        ty: `${-Math.random() * 100 - 30}px`,
      }
      setParticles((prev) => [...prev, newParticle])
      setParticleId((prev) => prev + 1)

      setTimeout(() => {
        setParticles((prev) => prev.filter((p) => p.id !== newParticle.id))
      }, 2000)
    }, 150) // increased frequency from 300ms to 150ms for more particles

    return () => clearInterval(particleInterval)
  }, [particleId])

  const getCharacterImage = () => {
    return gender === "male" ? "/images/homemfinal.webp" : "/images/mulherfinal.webp"
  }

  return (
    <div className="w-full max-w-md mx-auto bg-black text-white p-4 space-y-6">
      <div
        className="relative w-full mx-auto flex justify-center items-center overflow-visible"
        style={{ aspectRatio: "4/5", maxHeight: "20rem", perspective: "1000px" }}
      >
        {particles.map((particle) => (
          <div
            key={particle.id}
            className="absolute w-3 h-3 bg-orange-500 rounded-full animate-float-particle pointer-events-none"
            style={
              {
                "--tx": particle.tx,
                "--ty": particle.ty,
                left: "50%",
                top: "50%",
                opacity: 0.95,
                zIndex: 5,
                willChange: "transform",
                marginLeft: "-6px",
                marginTop: "-6px",
              } as React.CSSProperties
            }
          />
        ))}

        <div
          className="absolute inset-0 w-full h-full rounded-full glow-orange pointer-events-none opacity-100"
          style={{ filter: "blur(0px)" }}
        />
        <div className="absolute inset-0 w-full h-full bg-gradient-to-b from-orange-600/30 via-transparent to-orange-500/20 rounded-full pointer-events-none" />
        <div className="absolute inset-0 w-full h-full bg-gradient-radial pointer-events-none opacity-20" />

        <div className="relative w-full h-full flex items-center justify-center z-30">
          <Image
            src={getCharacterImage() || "/placeholder.svg"}
            alt="Character"
            fill
            className="object-contain"
            priority
          />
        </div>
      </div>

      <h2 className="text-2xl font-bold text-center pt-2">Escolha o melhor plano para você</h2>

      <div className="space-y-3">
        {plans.map((plan) => {
          const shownOriginalPrice = plan.original
          const finalPrice = plan.targetPrice

          const days = plan.id === "monthly" ? 30 : plan.id === "quarterly" ? 90 : 180
          const dailyPrice = finalPrice / days

          return (
            <div
              key={plan.id}
              onClick={() => setSelectedPlan(plan.id)}
              className={`relative cursor-pointer rounded-xl border-2 p-4 transition-all ${
                selectedPlan === plan.id ? "border-orange-500 bg-orange-500/5" : "border-zinc-800 bg-zinc-900"
              }`}
            >
              <div className="flex items-center gap-4">
                <div
                  className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${
                    selectedPlan === plan.id ? "border-orange-500" : "border-zinc-700"
                  }`}
                >
                  {selectedPlan === plan.id && <div className="w-3 h-3 rounded-full bg-orange-500" />}
                </div>
                <div className="flex-1">
                  <div className="flex justify-between items-start">
                    <div>
                      <h4 className="font-bold text-sm tracking-tight">{plan.name}</h4>
                      <div className="flex items-center gap-2">
                        <span className="text-zinc-500 line-through text-xs">R$ {shownOriginalPrice.toFixed(2)}</span>
                        <span className="text-orange-500 font-bold text-xs">R$ {finalPrice.toFixed(2)}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="flex items-baseline justify-end gap-1">
                        <span className="text-xl font-bold">{dailyPrice.toFixed(2)}</span>
                        <span className="text-[10px] text-zinc-400 font-medium">BRL</span>
                      </div>
                      <span className="text-[10px] text-zinc-500 block">{plan.period}</span>
                    </div>
                  </div>
                  <div className="mt-2 inline-block bg-orange-600/20 text-orange-500 text-[10px] font-bold px-2 py-0.5 rounded border border-orange-500/30">
                    Oferta de lançamento
                  </div>
                </div>
              </div>
              {plan.tag && (
                <div className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 bg-orange-500 text-black text-[10px] font-black px-4 py-0.5 rounded-sm whitespace-nowrap">
                  {plan.tag}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <button
        onClick={() => {
          const planKey = plans.find((p) => p.id === selectedPlan)?.key || "mensal"
          router.push(`/checkout?planKey=${planKey}`)
        }}
        className="w-full bg-white rounded-full h-16 text-xl font-bold text-black flex items-center justify-center gap-2 hover:bg-gray-100 transition-colors shadow-lg"
      >
        Continuar
        <ArrowRight className="w-5 h-5" />
      </button>
    </div>
  )
}

