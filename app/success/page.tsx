"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { CheckCircle2, AlertCircle, Clock, Loader2, Mail, ArrowRight, Lock } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import { doc, onSnapshot } from "firebase/firestore"
import { onAuthStateChanged } from "firebase/auth"
import { auth, db } from "@/lib/firebaseClient"
import { trackPurchase } from "@/lib/pixels"
import styles from "../premium-activation.module.css"

import { getStripeReturnStatus, getPostCheckoutStatus, getConfirmedPurchaseValue, type CheckoutStatus } from "@/lib/activation-presentation"

export default function SuccessPage() {
  const searchParams = useSearchParams()
  const sessionId = searchParams.get("session_id")
  const embedded = searchParams.get("embedded")
  const paymentId = searchParams.get("paymentId")
  const userId = searchParams.get("userId")
  const intentId = searchParams.get("payment_intent")
  const [status, setStatus] = useState<CheckoutStatus>("loading")
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let disposed = false
    let stopPaymentListener: (() => void) | undefined
    setStatus("loading")
    setErrorMessage(null)

    // The signed Stripe webhook owns post-payment activation. The return URL
    // alone does not prove payment or access. Observe only a payment the
    // current account is authorized to read (also enforced by Firestore rules).
    if (intentId && !embedded && !sessionId) {
      if (!auth || !db) {
        setStatus("pending")
        return
      }
      const firestore = db
      const stopAuth = onAuthStateChanged(auth, (currentUser) => {
        stopPaymentListener?.()
        if (disposed) return
        setStatus("pending")
        if (!currentUser) return
        const uid = currentUser.uid
        stopPaymentListener = onSnapshot(doc(firestore, "payments", intentId), (snapshot) => {
          if (disposed || auth?.currentUser?.uid !== uid) return
          const actualStatus = getStripeReturnStatus(snapshot.data(), uid)
          if (actualStatus === "error") setErrorMessage("O pagamento não foi confirmado. Verifique os dados da cobrança antes de tentar novamente.")
          else setErrorMessage(null)
          setStatus(actualStatus)
        }, () => { if (!disposed && auth?.currentUser?.uid === uid) setStatus("pending") })
      })
      return () => {
        disposed = true
        stopAuth()
        stopPaymentListener?.()
      }
    }

    const handlePostCheckout = async () => {
      const payload = embedded === "true"
        ? paymentId && userId ? { paymentId, userId } : null
        : sessionId ? { sessionId } : null

      if (!payload) {
        if (!disposed) {
          setErrorMessage("Não foi possível localizar a confirmação desta compra.")
          setStatus("pending")
        }
        return
      }

      try {
        // Keep the existing post-checkout integration for paid session/Pix
        // returns, but never announce activation or send purchase analytics
        // when the server has not confirmed success.
        const response = await fetch("/api/handle-post-checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
        const data = await response.json().catch(() => null)
        if (disposed) return
        const actualStatus = getPostCheckoutStatus(response.ok, data, embedded === "true")
        setStatus(actualStatus)
        if (actualStatus === "success") {
          const purchaseValue = getConfirmedPurchaseValue(data.planPrice)
          if (purchaseValue !== null && data.userUid) {
            trackPurchase({
              value: purchaseValue,
              currency: "BRL",
              content_name: data.planName || "Plano FitGoal",
              content_ids: ["fitgoal_plano"],
              content_type: "product",
              num_items: 1,
              eventId: `purchase_${data.userUid}`,
              userId: data.userUid,
            })
          }
        } else {
          setErrorMessage("Ainda não conseguimos confirmar a liberação da conta.")
        }
      } catch {
        if (!disposed) {
          setErrorMessage("A comunicação com o servidor foi interrompida.")
          setStatus("pending")
        }
      }
    }

    void handlePostCheckout()
    return () => { disposed = true }
  }, [sessionId, embedded, paymentId, userId, intentId])

  return (
    <main className={styles.shell}>
      <div className={styles.frame}>
        <header className={styles.header}>
          <div className={styles.logo}><Image src="/fitgoal-logo.webp" width={126} height={48} alt="FitGoal" priority /></div>
          <span className={styles.headerInfo}><Lock size={15} aria-hidden="true" /><span>Área segura</span></span>
        </header>

        <section className={styles.centerPanel} aria-live="polite">
          {status === "loading" && (
            <>
              <div className={styles.iconTile}><Loader2 size={32} className="animate-spin" aria-hidden="true" /></div>
              <h1 className={styles.title}>Verificando pagamento</h1>
              <p className={styles.subtitle}>Aguarde enquanto verificamos as informações do seu pedido.</p>
            </>
          )}

          {status === "success" && (
            <>
              <div className={styles.iconTile}><CheckCircle2 size={34} aria-hidden="true" /></div>
              <div><h1 className={styles.title}>Bem-vindo ao FitGoal!</h1><p className={styles.subtitle}>O processamento da sua conta foi concluído.</p></div>
              <div className={styles.inset}>
                <div className={styles.row}><CheckCircle2 size={20} aria-hidden="true" /><div><p className={styles.detailsTitle}>Conta processada</p><p className={styles.muted}>Confira a assinatura e a disponibilidade dos planos ao acessar o painel.</p></div></div>
                <hr className={styles.divider} />
                <div className={styles.row}><Mail size={20} aria-hidden="true" /><div><p className={styles.detailsTitle}>Acesso por e-mail</p><p className={styles.muted}>Procure a mensagem de boas-vindas, inclusive na pasta de spam, para definir sua senha se necessário.</p></div></div>
              </div>
              <Link href="/auth" className={styles.primary}>Acessar meu FitGoal <ArrowRight size={17} aria-hidden="true" /></Link>
            </>
          )}

          {(status === "pending" || status === "paymentConfirmed") && (
            <>
              <div className={styles.iconTile}>{status === "paymentConfirmed" ? <CheckCircle2 size={34} aria-hidden="true" /> : <Clock size={34} aria-hidden="true" />}</div>
              <h1 className={styles.title}>{status === "paymentConfirmed" ? "Pagamento confirmado" : "Aguardando confirmação"}</h1>
              <div className={styles.notice}>
                <p>{status === "paymentConfirmed" ? "O pagamento foi confirmado pelo provedor. A conta e os planos têm etapas próprias de liberação; confira o painel e seu e-mail." : errorMessage || "A confirmação do pagamento e a liberação da conta ainda estão sendo verificadas."}</p>
                <p>Se você já pagou, não faça outra compra.</p>
              </div>
              <Link href="/auth" className={styles.primary}>Acessar minha conta <ArrowRight size={17} aria-hidden="true" /></Link>
              <button type="button" onClick={() => window.location.reload()} className={styles.secondary}>Verificar novamente</button>
            </>
          )}

          {status === "error" && (
            <>
              <div className={styles.iconTile}><AlertCircle size={34} aria-hidden="true" /></div>
              <h1 className={styles.title}>Não concluímos a confirmação</h1>
              <div className={`${styles.notice} ${styles.warning}`} role="alert">{errorMessage} Se você já pagou, não repita a compra.</div>
              <button type="button" onClick={() => window.location.reload()} className={styles.primary}>Verificar novamente</button>
              <Link href="/auth" className={styles.secondary}>Acessar minha conta</Link>
            </>
          )}

          <hr className={styles.divider} />
          <p className={styles.finePrint}>Precisa de ajuda? <a href="mailto:suporte@fitgoal.com.br">Fale com o suporte.</a></p>
        </section>
      </div>
    </main>
  )
}
