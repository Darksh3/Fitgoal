"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { onAuthStateChanged } from "firebase/auth"
import { auth } from "@/lib/firebaseClient"
import { Lock, Download, ShoppingCart, ArrowLeft } from "lucide-react"
import { usePixel } from "@/components/pixel-tracker"
import styles from "../premium-pages.module.css"

interface OrderBumpStatus {
  ebook: boolean
  protocolo: boolean
}

interface OrderBump {
  id: string
  name: string
  description: string
  cover: string
  purchaseStatus: "purchased" | "locked"
  downloadUrl?: string
}

export default function ComplementosPage() {
  const router = useRouter()
  const { trackPurchase } = usePixel()
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [orderBumpsStatus, setOrderBumpsStatus] = useState<OrderBumpStatus | null>(null)
  const [loadingBumps, setLoadingBumps] = useState(true)

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (currentUser) {
        setUser(currentUser)
        setLoading(false)
        // Chamar checkOrderBumps aqui após autenticação
        checkOrderBumps(currentUser.uid)
      } else {
        setLoading(false)
        router.push("/auth")
      }
    })

    return () => unsubscribe()
  }, [router])

  const checkOrderBumps = async (userId: string) => {
    try {
      console.log("[v0] COMPLEMENTOS - Checando order bumps para userId:", userId)
      const response = await fetch("/api/check-order-bumps-purchased", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      })

      if (response.ok) {
        const data = await response.json()
        console.log("[v0] COMPLEMENTOS - Order bumps status:", data)
        setOrderBumpsStatus(data)
      }
    } catch (error) {
      console.error("[v0] COMPLEMENTOS - Erro ao verificar order bumps:", error)
    } finally {
      setLoadingBumps(false)
    }
  }

  const handleAcquire = (bumpType: "ebook" | "protocolo") => {
    // Rastrear clique em Upsell/Downsell no Meta Pixel
    const complementNames: { [key: string]: string } = {
      ebook: "E-book Anti-Plateau",
      protocolo: "Protocolo Metabólico",
    }
    
    trackPurchase({
      value: bumpType === "ebook" ? 47.90 : 97.00,
      currency: 'BRL',
      content_name: complementNames[bumpType] || "Complemento FitGoal",
      content_category: 'upsell',
    })
    
    router.push(`/complementos-checkout?item=${bumpType}`)
  }

  const orderBumps: OrderBump[] = [
    {
      id: "ebook",
      name: "Protocolo Anti-Plateau",
      description: "Reverta a estagnação de peso em 7 dias com protocolos comprovados baseados em ciência.",
      cover: "/order-bump-protocol-metabolico.jpg",
      purchaseStatus: orderBumpsStatus?.ebook ? "purchased" : "locked",
      downloadUrl: "/Ebook-anti-plateau.pdf",
    },
    {
      id: "protocolo",
      name: "Protocolo S.O.S FitGoal",
      description: "Protocolo de emergência para quando você desliza na dieta. Recupere o controle em 48 horas.",
      cover: "/order-bump-protocolo-sos.jpg",
      purchaseStatus: orderBumpsStatus?.protocolo ? "purchased" : "locked",
      downloadUrl: "/PROTOCOLO_SOS_FITGOAL.pdf",
    },
  ]

  if (loading || loadingBumps) {
    return (
      <main className={styles.page}>
        <div className={`${styles.container} ${styles.empty}`} role="status">
          <div className="animate-spin rounded-full h-9 w-9 border-2 border-[var(--fg-track)] border-t-[var(--fg-accent)]" aria-hidden="true" />
          <p>Carregando complementos...</p>
        </div>
      </main>
    )
  }

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <button type="button" className={styles.backButton} onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar
        </button>
        <header className={styles.header}>
          <div className={styles.headerTitle}>
            <h1>Complementos</h1>
            <p>Acesse conteúdos exclusivos para potencializar seus resultados</p>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {orderBumps.map((bump) => (
            <article key={bump.id} className={`${styles.card} flex flex-col overflow-hidden`}>
              <div className="relative overflow-hidden bg-[var(--fg-soft)] flex items-center justify-center p-5 sm:p-6">
                <Image
                  src={bump.cover}
                  alt={bump.name}
                  width={400}
                  height={500}
                  className={`w-full max-w-[300px] h-auto max-h-[340px] rounded-xl object-contain transition-all ${bump.purchaseStatus === "locked" ? "blur-sm" : ""}`}
                />
                {bump.purchaseStatus === "locked" && (
                  <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                    <div className="flex flex-col items-center gap-2 text-white">
                      <span className="flex items-center justify-center rounded-2xl bg-black/30 border border-white/30 w-14 h-14">
                        <Lock className="h-6 w-6" aria-hidden="true" />
                      </span>
                      <p className="font-semibold">Bloqueado</p>
                    </div>
                  </div>
                )}
                {bump.purchaseStatus === "purchased" && (
                  <span className={`${styles.badge} absolute top-3 right-3`}>
                    <span aria-hidden="true">✓</span> Adquirido
                  </span>
                )}
              </div>

              <div className="flex flex-col flex-1 gap-3 p-5 sm:p-6 border-t border-[var(--fg-border)]">
                <h2 className={styles.sectionTitle}>{bump.name}</h2>
                <p className={`${styles.muted} leading-relaxed text-sm flex-1`}>{bump.description}</p>
                {bump.purchaseStatus === "purchased" ? (
                  <a href={bump.downloadUrl} download className={`${styles.primaryButton} w-full`}>
                    <Download className="h-4 w-4" aria-hidden="true" /> Baixar agora
                  </a>
                ) : (
                  <button type="button" onClick={() => handleAcquire(bump.id as "ebook" | "protocolo")} className={`${styles.primaryButton} w-full`}>
                    <ShoppingCart className="h-4 w-4" aria-hidden="true" /> Adquirir agora
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>

        <section className={`${styles.card} p-5 sm:p-6 mt-6`}>
          <h2 className={styles.sectionTitle}>Potencialize seus resultados</h2>
          <p className={`${styles.muted} text-sm leading-relaxed mt-2 mb-3`}>
            Nossos complementos foram desenvolvidos para complementar seu plano de transformação corporal.
            Acesse conteúdo exclusivo, dicas avançadas e protocolos especializados para atingir seus objetivos ainda mais rápido.
          </p>
          <p className={`${styles.muted} text-sm`}>Todas as compras incluem acesso vitalício ao conteúdo.</p>
        </section>
      </div>
    </main>
  )
}
