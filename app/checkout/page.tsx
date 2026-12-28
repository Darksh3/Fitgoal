"use client"

import React, { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Input } from "@/components/ui/input"
import {
  CreditCard,
  Check,
  Gift,
  Copy,
  Lock,
  QrCode,
  FileText,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Shield,
  Clock,
} from "lucide-react"
import { doc, onSnapshot, getDoc } from "firebase/firestore"
import { onAuthStateChanged } from "firebase/auth"
import { db, auth } from "@/lib/firebaseClient"
import Link from "next/link"
import Image from "next/image"
import { usePixel } from "@/components/pixel-tracker"
import { StripeEmbeddedCheckout } from "./stripe-embedded-checkout"
import styles from "../premium-activation.module.css"

interface PaymentFormData {
  email: string
  name: string
  cpf: string
  phone: string
}

interface AddressData {
  postalCode: string
  addressNumber: string
}

type PaymentMethod = "pix" | "boleto" | "apple" | "google" | "card" | "trial"

export default function CheckoutPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { trackInitiateCheckout } = usePixel()

  const [user, setUser] = useState<any>(null)
  const [checkoutAuthResolved, setCheckoutAuthResolved] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [redirectCountdown, setRedirectCountdown] = useState(90)
  const [selectedPlan, setSelectedPlan] = useState<"mensal" | "trimestral" | "semestral">("semestral")
  const [prefillLoading, setPrefillLoading] = useState(false)
  const [cardRequest, setCardRequest] = useState<{
    amount: number; planType: string; clientUid: string; customerEmail: string; customerName: string;
    orderBumps: { ebook: boolean; protocolo: boolean }
  } | null>(null)
  const cardPrepared = cardRequest !== null
  const [cardProcessing, setCardProcessing] = useState(false)
  const [copiedPix, setCopiedPix] = useState(false)
  const [isComplementosOnly, setIsComplementosOnly] = useState(false)

  // ========== TRIAL STATE ==========
  // ==================================

  // Rastrear InitiateCheckout apenas uma vez por sessão (quando a página de checkout carrega)
  useEffect(() => {
    // Verificar se já foi rastreado nesta sessão
    const initiateCheckoutTracked = typeof window !== 'undefined'
      ? sessionStorage.getItem('initiateCheckout_tracked')
      : null

    if (initiateCheckoutTracked) {
      console.log("[v0] InitiateCheckout already tracked this session")
      return
    }

    const planMap: { [key: string]: { name: string; price: number } } = {
      mensal: { name: 'Plano Mensal', price: 59.90 },
      trimestral: { name: 'Plano Trimestral', price: 179.90 },
      semestral: { name: 'Plano Semestral', price: 239.90 },
    }

    const requestedPlan = searchParams.get("planKey") || selectedPlan
    const plan = planMap[requestedPlan] || planMap.semestral
    trackInitiateCheckout({
      value: plan.price,
      currency: 'BRL',
      content_name: plan.name,
    })

    // Marcar como rastreado para evitar duplicação se o usuário mudar de plano
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('initiateCheckout_tracked', 'true')
      console.log("[v0] InitiateCheckout tracked (checkout page)")
    }
  }, [trackInitiateCheckout])

  const [formData, setFormData] = useState<PaymentFormData>({
    email: "",
    name: "",
    cpf: "",
    phone: "",
  })

  const [addressData, setAddressData] = useState<AddressData>({
    postalCode: "",
    addressNumber: "",
  })

  const [installments, setInstallments] = useState(1)
  const [pixData, setPixData] = useState<{ qrCode: string; copyPaste: string; paymentId: string } | null>(null)
  const [boletoData, setBoletoData] = useState<{ url: string; barCode: string } | null>(null)

  // Order Bump state
  const [selectedOrderBumps, setSelectedOrderBumps] = useState<{
    ebook: boolean
    protocolo: boolean
  }>({
    ebook: false,
    protocolo: false,
  })

  const [orderBumpsStatus, setOrderBumpsStatus] = useState<{
    ebook: boolean
    protocolo: boolean
  } | null>(null)

  // Plan info
  const getPlanName = (plan: string) => {
    switch (plan) {
      case "mensal":
        return "Plano Mensal"
      case "trimestral":
        return "Plano Trimestral"
      case "semestral":
        return "Plano Semestral"
      default:
        return "Plano Semestral"
    }
  }

  const getPlanPrice = (plan: string) => {
    switch (plan) {
      case "mensal":
        return "59.90"
      case "trimestral":
        return "179.90"
      case "semestral":
        return "239.90"
      default:
        return "239.90"
    }
  }

  const planName = getPlanName(selectedPlan)
  const planPrice = getPlanPrice(selectedPlan)

  // Calculate total with order bumps
  const getTotalPrice = () => {
    const orderBumpValue = (selectedOrderBumps.ebook ? 14.9 : 0) + (selectedOrderBumps.protocolo ? 14.9 : 0)

    // Se é só complementos, retorna apenas o valor deles
    if (isComplementosOnly) {
      console.log("[v0] CHECKOUT - Calculando total APENAS complementos:", orderBumpValue)
      return orderBumpValue.toFixed(2)
    }

    // Senão, adiciona o plano
    const basePlanPrice = parseFloat(planPrice)
    const total = (basePlanPrice + orderBumpValue).toFixed(2)
    console.log("[v0] CHECKOUT - Calculando total COM plano:", { basePlanPrice, orderBumpValue, total })
    return total
  }

  const totalPrice = getTotalPrice()

  useEffect(() => {
    const initialPlan = searchParams.get("planKey")
    if (initialPlan === "mensal" || initialPlan === "trimestral" || initialPlan === "semestral") {
      setSelectedPlan(initialPlan)
    }

    // Verificar se é trial gratuito
    const isTrialParam = searchParams.get("trial") === "true"
    if (isTrialParam) {
      router.replace("/trial")
      return
    }

    // Verificar se é checkout somente de complementos
    const isComplementosOnlyParam = searchParams.get("complementosOnly") === "true"
    console.log("[v0] CHECKOUT - complementosOnly:", isComplementosOnlyParam)
    setIsComplementosOnly(isComplementosOnlyParam)

    // Se vem da página de complementos-checkout, pré-selecionar os order bumps
    const bumpsParam = searchParams.get("bumps")
    if (bumpsParam) {
      try {
        const bumps = JSON.parse(bumpsParam)
        console.log("[v0] CHECKOUT - Pré-selecionando order bumps:", bumps)
        setSelectedOrderBumps({
          ebook: bumps.ebook === true,
          protocolo: bumps.protocolo === true,
        })
      } catch (error) {
        console.error("[v0] CHECKOUT - Erro ao parsear bumps:", error)
      }
    }
  }, [searchParams, router])

  useEffect(() => {
    if (!auth || !db) { setCheckoutAuthResolved(true); setError("Não foi possível conectar sua sessão. Atualize a página."); return }
    let loadedUid: string | null | undefined
    let disposed = false
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (disposed) return
      const uid = currentUser?.uid ?? null
      const accountChanged = loadedUid !== uid
      const hadAccount = loadedUid !== undefined
      loadedUid = uid
      setUser(currentUser)
      setCheckoutAuthResolved(true)
      if (accountChanged) {
        setFormData({ email: currentUser?.email || "", name: "", cpf: "", phone: "" })
        setOrderBumpsStatus(null)
        setCardRequest(null)
        setCardProcessing(false)
        if (hadAccount) {
          setPixData(null)
          setBoletoData(null)
          setSuccess(false)
          setPaymentMethod(null)
          setError(null)
          setSelectedOrderBumps({ ebook: false, protocolo: false })
          setAddressData({ postalCode: "", addressNumber: "" })
          setProcessing(false)
        }
      }
      if (!currentUser) return

      // Buscar dados do usuário e pré-preencher formulário
      if (currentUser) {
        try {
          const userDocRef = doc(db!, "users", currentUser.uid)
          const userDocSnap = await getDoc(userDocRef)
          if (disposed || auth?.currentUser?.uid !== currentUser.uid) return

          if (userDocSnap.exists()) {
            const userData = userDocSnap.data()

            // Pré-preencher formulário com dados salvos
            setFormData((prev) => ({
              ...prev,
              email: prev.email || currentUser.email || userData.email || userData.quizData?.email || "",
              name: prev.name || userData.name || userData.quizData?.name || "",
              phone: prev.phone || userData.phone || userData.personalData?.phone || userData.quizData?.phone || "",
              cpf: prev.cpf || userData.cpf || "",
            }))
          } else {
            // Se não existe documento, preencher com dados do Firebase Auth
            setFormData((prev) => ({
              ...prev,
              email: currentUser.email || "",
            }))
          }
        } catch (error) {
          console.error("[v0] CHECKOUT - Erro ao buscar dados do usuário:", error)
        }

        // Buscar status dos order bumps
        const checkOrderBumps = async () => {
          try {
            const response = await fetch("/api/check-order-bumps-purchased", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ userId: currentUser.uid }),
            })

            if (response.ok) {
              const data = await response.json()
              if (disposed || auth?.currentUser?.uid !== currentUser.uid) return
              setOrderBumpsStatus({
                ebook: data.ebook === true,
                protocolo: data.protocolo === true,
              })
              console.log("[v0] CHECKOUT - Order bumps status:", data)
            }
          } catch (error) {
            console.error("[v0] CHECKOUT - Erro ao buscar order bumps status:", error)
          }
        }
        checkOrderBumps()
      }
    })
    return () => { disposed = true; unsubscribe() }
  }, [])



  // Real-time payment listener - PIX only
  useEffect(() => {
    // Listen to PIX payment only
    const currentPaymentId = pixData?.paymentId

    if (!currentPaymentId) {
      console.log("[v0] PAYMENT_LISTENER_SETUP - Nenhum paymentId PIX configurado ainda")
      return
    }

    console.log("[v0] PAYMENT_LISTENER_SETUP - Configurando listener para PIX:", currentPaymentId)

    const paymentRef = doc(db!, "payments", currentPaymentId)
    let unsubscribeRef: any = null

    const unsubscribe = onSnapshot(paymentRef, (snapshot) => {
      console.log("[v0] PAYMENT_LISTENER - Snapshot recebido para:", currentPaymentId)

      if (!snapshot.exists()) {
        console.log("[v0] PAYMENT_LISTENER - Documento de pagamento não existe ainda")
        return
      }

      const paymentData = snapshot.data()
      console.log("[v0] PAYMENT_LISTENER - Status do pagamento:", paymentData?.status, "para:", currentPaymentId)

      // Se pagamento foi confirmado pelo webhook da Asaas
      if (paymentData?.status === "RECEIVED" || paymentData?.status === "CONFIRMED") {
        console.log("[v0] PAYMENT_CONFIRMED - Pagamento confirmado! Acionando feedback visual")
        setSuccess(true)
        console.log("[v0] PAYMENT_CONFIRMED - Desinstalando listener")
        if (unsubscribeRef) {
          unsubscribeRef()
        }
      } else {
        console.log("[v0] PAYMENT_LISTENER - Status não confirmado, aguardando webhook...")
      }
    }, (error) => {
      console.error("[v0] PAYMENT_LISTENER - Erro ao escutar:", error)
    })

    unsubscribeRef = unsubscribe

    return () => {
      console.log("[v0] PAYMENT_LISTENER - Limpando listener para:", currentPaymentId)
      unsubscribe()
    }
  }, [pixData?.paymentId])

  // Countdown redirect
  useEffect(() => {
    if (success && redirectCountdown > 0) {
      const timer = setTimeout(() => setRedirectCountdown(redirectCountdown - 1), 1000)
      return () => clearTimeout(timer)
    } else if (success && redirectCountdown === 0) {
      router.push("/dashboard")
    }
  }, [success, redirectCountdown, router])

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>, field: keyof PaymentFormData) => {
    setFormData((prev) => ({ ...prev, [field]: e.target.value }))
  }



  const handleAddressChange = (e: React.ChangeEvent<HTMLInputElement>, field: keyof AddressData) => {
    setAddressData((prev) => ({ ...prev, [field]: e.target.value }))
  }

  const validateForm = () => {
    if (!formData.name.trim()) return "name"
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) return "email"
    if (paymentMethod === "card") return null
    if (formData.cpf.replace(/\D/g, "").length !== 11) return "cpf"
    if (![10,11].includes(formData.phone.replace(/\D/g, "").length)) return "phone"

    if (paymentMethod === "boleto") {
      if (!addressData.postalCode) return "postalCode"
      if (!addressData.addressNumber) return "addressNumber"
    }

    return null
  }

  const getFieldError = (field: string) => error === field

  const getErrorMessage = () => {
    const errorMessages: Record<string, string> = {
      name: "Nome é obrigatório",
      email: "Informe um e-mail válido",
      cpf: "Informe os 11 dígitos do CPF",
      phone: "Informe um telefone com DDD e 10 ou 11 dígitos",
      cardNumber: "Número do cartão é obrigatório",
      cardExpiry: "Validade é obrigatória",
      cardCcv: "CVV é obrigatório",
      cardHolder: "Nome no cartão é obrigatório",
      postalCode: "CEP é obrigatório",
      addressNumber: "Número da residência é obrigatório",
    }
    return errorMessages[error as string] || error
  }

  const prefillFromProfile = async () => {
    // First priority: Try to get from quiz data in localStorage
    if (typeof window !== 'undefined') {
      const quizDataStr = localStorage.getItem("quizData")
      if (quizDataStr) {
        try {
          const quizData = JSON.parse(quizDataStr)
          if (quizData.uid && quizData.uid === auth?.currentUser?.uid) {
          setFormData((prev) => ({
            ...prev,
            email: prev.email || quizData.email || "",
            name: prev.name || quizData.name || "",
            cpf: prev.cpf || quizData.cpf || "",
            phone: prev.phone || quizData.phone || "",
          }))
          return // Only use a draft proven to belong to the current account.
          }
        } catch (e) {
          console.log("[v0] Erro ao ler quizData:", e)
        }
      }
    }

    // Second priority: Try to get from Firestore user profile
    if (!user) return
    setPrefillLoading(true)

    try {
      const ref = doc(db!, "users", user.uid)
      const snap = await getDoc(ref)

      if (auth?.currentUser?.uid !== user.uid) return
      if (snap.exists()) {
        const data = snap.data() as any

        setFormData((prev) => ({
          ...prev,
          email: prev.email || data.email || user.email || "",
          name: prev.name || data.name || user.displayName || "",
          cpf: prev.cpf || data.cpf || "",
          phone: prev.phone || data.phone || data.personalData?.phone || data.phone || "",
        }))
      } else {
        // If no Firestore document, use Firebase Auth
        setFormData((prev) => ({
          ...prev,
          email: prev.email || user.email || "",
          name: prev.name || user.displayName || "",
        }))
      }
    } catch (err) {
      console.log("[v0] Erro ao buscar perfil:", err)
    } finally {
      setPrefillLoading(false)
    }
  }

  const handlePayment = async () => {
    if (!checkoutAuthResolved || processing || !paymentMethod || pixData || boletoData || cardPrepared) return
    const validationError = validateForm()
    if (validationError) {
      setError(validationError)
      return
    }

    setProcessing(true)
    setError(null)

    try {
      // Validação de campos específicos por método
      const missingFields = []
      if (!formData.email?.trim()) missingFields.push("Email")
      if (!formData.name?.trim()) missingFields.push("Nome Completo")
      if (paymentMethod !== "card" && !formData.cpf?.trim()) missingFields.push("CPF")
      if (paymentMethod !== "card" && !formData.phone?.trim()) missingFields.push("Telefone")

      if (missingFields.length > 0) {
        throw new Error(`Campos obrigatórios faltando: ${missingFields.join(", ")}`)
      }

      // Freeze the reviewed order before mounting the secure Stripe form.
      if (paymentMethod === "card") {
        setCardRequest({
          amount: parseFloat(totalPrice),
          planType: selectedPlan,
          clientUid: auth?.currentUser?.uid || "",
          customerEmail: formData.email,
          customerName: formData.name,
          orderBumps: { ...selectedOrderBumps },
        })
        setProcessing(false)
        return
      }

      // Step 1: Criar pagamento com /api/create-asaas-payment (igual ao modal)
      // Associate the payment only with the current signed-in account.
      const finalClientUid = auth?.currentUser?.uid

      const paymentPayload: Record<string, any> = {
        email: formData.email,
        name: formData.name,
        cpf: formData.cpf.replace(/\D/g, ""),
        phone: formData.phone.replace(/\D/g, ""),
        paymentMethod: paymentMethod || undefined,
        clientUid: finalClientUid,
        totalPrice: totalPrice, // Total including order bumps
      }

      // Apenas adicione planType e planPrice se NÃO for apenas complementos
      if (!isComplementosOnly) {
        paymentPayload.planType = selectedPlan
        paymentPayload.planPrice = planPrice
        paymentPayload.description = `${planName} - Fitgoal Fitness`
      } else {
        paymentPayload.description = "Complementos - Fitgoal Fitness"
      }

      // Add order bumps to payload if selected
      if (selectedOrderBumps.ebook || selectedOrderBumps.protocolo) {
        paymentPayload.orderBumps = {
          ebook: selectedOrderBumps.ebook,
          protocolo: selectedOrderBumps.protocolo,
        }
      }

      if (paymentMethod === "boleto" || paymentMethod === "pix") {
        if (addressData.postalCode) {
          paymentPayload.postalCode = addressData.postalCode.replace(/\D/g, "")
        }
        if (addressData.addressNumber) {
          paymentPayload.addressNumber = addressData.addressNumber
        }
      }

      const paymentResponse = await fetch("/api/create-asaas-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(paymentPayload),
      })

      if (!paymentResponse.ok) {
        const errorData = await paymentResponse.json()
        console.log("[v0] Erro da API:", errorData)
        throw new Error(errorData.error || "Erro ao criar cobrança")
      }

      const paymentResult = await paymentResponse.json()

      if (paymentMethod === "pix") {
        localStorage.setItem("lastPaymentId", paymentResult.paymentId)

        // Nota: O documento de pagamento é criado pelo servidor via Admin SDK
        // O cliente apenas lê/escuta o status via onSnapshot

        // Buscar QR Code
        const qrCodeResponse = await fetch(`/api/get-pix-qrcode?paymentId=${paymentResult.paymentId}`)

        if (qrCodeResponse.ok) {
          const qrCodeResult = await qrCodeResponse.json()
          setPixData({
            qrCode: qrCodeResult.encodedImage || qrCodeResult.qrCode,
            copyPaste: qrCodeResult.payload,
            paymentId: paymentResult.paymentId,
          })
        } else {
          setPixData({
            qrCode: paymentResult.pixQrCode,
            copyPaste: paymentResult.pixCopyPaste,
            paymentId: paymentResult.paymentId,
          })
        }

        setProcessing(false)
        return
      }

      if (paymentMethod === "boleto") {
        setBoletoData({
          url: paymentResult.boletoUrl,
          barCode: paymentResult.boletoBarCode,
        })
        setProcessing(false)
        return
      }


    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Erro ao processar pagamento"
      console.log("[v0] Erro capturado:", errorMsg)
      setError(errorMsg)
      setProcessing(false)
    }
  }



  // Success screen - Redirect to success page (PIX only)
  useEffect(() => {
    if (success) {
      // Get the payment ID and user ID based on payment method
      const currentPaymentId = pixData?.paymentId
      const userId = auth?.currentUser?.uid || ""

      console.log("[v0] SUCCESS REDIRECT - paymentId:", currentPaymentId, "userId:", userId)

      setTimeout(() => {
        // Pass paymentId and userId to success page so it can call handle-post-checkout
        if (currentPaymentId && userId) {
          router.push(`/success?embedded=true&paymentId=${encodeURIComponent(currentPaymentId)}&userId=${encodeURIComponent(userId)}`)
        } else if (currentPaymentId) {
          router.push(`/success?embedded=true&paymentId=${encodeURIComponent(currentPaymentId)}`)
        } else {
          router.push("/success?embedded=true")
        }
      }, 1000) // Small delay to ensure data is saved
    }
  }, [success, router, pixData?.paymentId, user?.uid])



  const money = (amount: number | string) => Number(amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
  const hasPendingPayment = Boolean(pixData || boletoData)
  const canEdit = checkoutAuthResolved && !processing && !cardPrepared && !hasPendingPayment
  const planMonths = selectedPlan === "mensal" ? 1 : selectedPlan === "trimestral" ? 3 : 6
  const addonsValue = (selectedOrderBumps.ebook ? 14.9 : 0) + (selectedOrderBumps.protocolo ? 14.9 : 0)
  const copyPix = async () => {
    if (!pixData?.copyPaste) return
    try {
      await navigator.clipboard.writeText(pixData.copyPaste)
      setCopiedPix(true)
    } catch {
      setError("Não foi possível copiar automaticamente. Use o código exibido abaixo.")
    }
  }
  const CheckoutHeader = () => (
    <header className={styles.header}>
      {!hasPendingPayment && !cardPrepared && !processing ? <button type="button" onClick={() => router.back()} className={styles.back}><ArrowLeft size={16} aria-hidden="true" /> Voltar</button> : <span />}
      <div className={styles.logo}><Image src="/fitgoal-logo.webp" alt="FitGoal" width={126} height={48} priority /></div>
      <div className={styles.headerInfo}><Lock size={15} aria-hidden="true" /><span>Pagamento seguro</span></div>
    </header>
  )

  if (boletoData) {
    return (
      <main className={styles.shell}>
        <div className={styles.frame}>
          <CheckoutHeader />
          <section className={styles.centerPanel}>
            <div className={styles.iconTile}><FileText size={34} aria-hidden="true" /></div>
            <div><h1 className={styles.title}>Boleto gerado</h1><p className={styles.subtitle}>Seu acesso será liberado após a confirmação do pagamento.</p></div>
            <div className={styles.inset}>
              <div className={styles.price}><span className={styles.muted}>Total do pedido</span><strong>{money(totalPrice)}</strong></div>
              <hr className={styles.divider} />
              <p className={styles.detailsTitle}>Linha digitável</p><code className={styles.code}>{boletoData.barCode}</code>
            </div>
            <a href={boletoData.url} target="_blank" rel="noopener noreferrer" className={styles.primary}>Acessar boleto <FileText size={17} aria-hidden="true" /></a>
            <p className={styles.finePrint}>Após o pagamento, aguarde a compensação. Não é necessário fazer uma nova compra.</p>
            <Link href="/auth" className={styles.secondary}>Acessar minha conta</Link>
            <p className={styles.finePrint}>Dúvidas? <a href="mailto:suporte@fitgoal.com.br">Fale conosco</a></p>
          </section>
        </div>
      </main>
    )
  }

  return (
    <main className={styles.shell}>
      <div className={styles.frame}>
        <CheckoutHeader />
        <div className={styles.hero}>
          <h1 className={styles.title}>{isComplementosOnly ? "Finalize seus complementos" : "Finalize seu plano"}</h1>
          <p className={styles.subtitle}>Confira os detalhes do pedido e escolha como prefere pagar.</p>
        </div>

        <div className={styles.grid}>
          <aside className={`${styles.side} ${styles.sticky}`} aria-label="Resumo do pedido">
            <div>
              <p className={styles.muted}>Resumo do pedido</p>
              <h2 className={styles.summaryTitle}>{isComplementosOnly ? "Complementos FitGoal" : planName}</h2>
              {!isComplementosOnly && <p className={styles.muted}>{planMonths} {planMonths === 1 ? "mês" : "meses"} de acesso ao FitGoal.</p>}
            </div>
            {!isComplementosOnly && (
              <ul className={styles.checklist}>
                <li><Check size={17} aria-hidden="true" /><p className={styles.muted}>Treino e alimentação personalizados aos seus objetivos.</p></li>
                <li><Check size={17} aria-hidden="true" /><p className={styles.muted}>Exercícios com séries, repetições e descanso definidos.</p></li>
                <li><Check size={17} aria-hidden="true" /><p className={styles.muted}>Acompanhamento e ajustes conforme sua evolução.</p></li>
              </ul>
            )}
            <div className={styles.inset}>
              {!isComplementosOnly && <div className="flex justify-between gap-2 text-sm"><span className={styles.muted}>{planName}</span><span>{money(planPrice)}</span></div>}
              {selectedOrderBumps.ebook && <div className="flex justify-between gap-2 text-sm"><span className={styles.muted}>Protocolo Anti-Plateau</span><span>{money(14.9)}</span></div>}
              {selectedOrderBumps.protocolo && <div className="flex justify-between gap-2 text-sm"><span className={styles.muted}>Protocolo S.O.S</span><span>{money(14.9)}</span></div>}
              <hr className={styles.divider} />
              <div className={styles.price} aria-live="polite"><span className={styles.detailsTitle}>Total a pagar</span><strong>{money(totalPrice)}</strong></div>
              {!isComplementosOnly && planMonths > 1 && <p className={styles.finePrint}>Equivalente a {money(Number(planPrice) / planMonths)} por mês, sem complementos.</p>}
            </div>
            <div className={styles.row}>
              <Shield size={20} aria-hidden="true" /><div><p className={styles.detailsTitle}>Compra e cancelamento</p><p className={styles.finePrint}>Confira as condições na <Link href="/politica-reembolso">Política de Reembolso</Link> e nos <Link href="/termos-condicoes">Termos de Serviço</Link>.</p></div>
            </div>
          </aside>

          <section className={styles.panel} aria-label="Pagamento">
            {!hasPendingPayment && (
              <>
                <div className={styles.form}>
                  <h2 className={styles.sectionTitle}>Forma de pagamento</h2>
                  <div className={styles.methodGrid} role="group" aria-label="Forma de pagamento">
                    <button type="button" disabled={!canEdit} onClick={async () => { setPaymentMethod("pix"); setError(null); await prefillFromProfile() }} aria-pressed={paymentMethod === "pix"} className={styles.method}>
                      <QrCode size={23} aria-hidden="true" /> Pix
                    </button>
                    <button type="button" disabled={!canEdit} onClick={async () => { setPaymentMethod("card"); setError(null); await prefillFromProfile() }} aria-pressed={paymentMethod === "card"} className={styles.method}>
                      <CreditCard size={23} aria-hidden="true" /> Cartão de crédito
                    </button>
                    <button type="button" disabled={!canEdit} onClick={async () => { setPaymentMethod("boleto"); setError(null); await prefillFromProfile() }} aria-pressed={paymentMethod === "boleto"} className={styles.method}>
                      <FileText size={23} aria-hidden="true" /> Boleto
                    </button>
                  </div>
                  {!isComplementosOnly && !cardPrepared && (
                    <button type="button" disabled={processing} onClick={() => router.push("/trial")} className={styles.secondary}><Gift size={19} aria-hidden="true" /> Experimentar grátis por 7 dias</button>
                  )}
                </div>
                {paymentMethod && paymentMethod !== "trial" && (
                  <>
                    <hr className={styles.divider} />
                    <fieldset className={styles.form} disabled={!canEdit}>
                      <legend className={styles.sectionTitle}>Dados do titular</legend>
                      {prefillLoading && <p className={styles.finePrint} role="status">Buscando os dados da sua conta...</p>}
                      <div className={styles.field}>
                        <label htmlFor="checkout-name">Nome completo</label>
                        <Input id="checkout-name" autoComplete="name" placeholder="Seu nome" value={formData.name} onChange={(e) => handleInputChange(e, "name")} className={styles.input} aria-invalid={getFieldError("name")} />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="checkout-email">E-mail</label>
                        <Input id="checkout-email" type="email" autoComplete="email" placeholder="voce@email.com" value={formData.email} onChange={(e) => handleInputChange(e, "email")} className={styles.input} aria-invalid={getFieldError("email")} />
                      </div>
                      {paymentMethod !== "card" && <div className={styles.inputGrid}>
                        <div className={styles.field}>
                          <label htmlFor="checkout-cpf">CPF</label>
                          <Input id="checkout-cpf" inputMode="numeric" placeholder="000.000.000-00" value={formData.cpf} onChange={(e) => {
                            let value = e.target.value.replace(/\D/g, "")
                            if (value.length > 3 && value.length <= 6) value = value.slice(0, 3) + "." + value.slice(3)
                            else if (value.length > 6 && value.length <= 9) value = value.slice(0, 3) + "." + value.slice(3, 6) + "." + value.slice(6)
                            else if (value.length > 9) value = value.slice(0, 3) + "." + value.slice(3, 6) + "." + value.slice(6, 9) + "-" + value.slice(9, 11)
                            handleInputChange({ target: { value } } as any, "cpf")
                          }} className={styles.input} aria-invalid={getFieldError("cpf")} />
                        </div>
                        <div className={styles.field}>
                          <label htmlFor="checkout-phone">Telefone</label>
                          <Input id="checkout-phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(11) 99999-9999" value={formData.phone} onChange={(e) => {
                            let value = e.target.value.replace(/\D/g, "")
                            if (value.length > 2 && value.length <= 7) value = "(" + value.slice(0, 2) + ") " + value.slice(2)
                            else if (value.length > 7) value = "(" + value.slice(0, 2) + ") " + value.slice(2, 7) + "-" + value.slice(7, 11)
                            handleInputChange({ target: { value } } as any, "phone")
                          }} className={styles.input} aria-invalid={getFieldError("phone")} />
                        </div>
                      </div>}
                      {paymentMethod === "boleto" && (
                        <div className={styles.inputGrid}>
                          <div className={styles.field}><label htmlFor="checkout-cep">CEP</label><Input id="checkout-cep" inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" value={addressData.postalCode} maxLength={9} onChange={(e) => {
                            let value = e.target.value.replace(/\D/g, "")
                            if (value.length > 5) value = value.slice(0, 5) + "-" + value.slice(5, 8)
                            handleAddressChange({ target: { value } } as any, "postalCode")
                          }} className={styles.input} aria-invalid={getFieldError("postalCode")} /></div>
                          <div className={styles.field}><label htmlFor="checkout-number">Número da residência</label><Input id="checkout-number" placeholder="Número" value={addressData.addressNumber} onChange={(e) => handleAddressChange(e, "addressNumber")} className={styles.input} aria-invalid={getFieldError("addressNumber")} /></div>
                        </div>
                      )}
                    </fieldset>
                    {error && <div className={`${styles.notice} ${styles.error}`} role="alert"><div className={styles.row}><AlertCircle size={19} aria-hidden="true" /><p>{getErrorMessage()}</p></div><button type="button" onClick={() => setError(null)} className={styles.inlineLink}>Dispensar aviso</button></div>}
                    <hr className={styles.divider} />
                    <div className={styles.form}>
                      <div><h2 className={styles.sectionTitle}>{isComplementosOnly ? "Seus complementos" : "Complementos opcionais"}</h2><p className={styles.muted}>Escolha apenas os que você deseja incluir.</p></div>
                      {([
                        { key: "ebook" as const, title: "Protocolo Anti-Plateau", description: "Material de apoio para períodos de estagnação.", image: "/order-bump-protocol-metabolico.jpg" },
                        { key: "protocolo" as const, title: "Protocolo S.O.S FitGoal", description: "Material de apoio à organização da rotina alimentar.", image: "/order-bump-protocolo-sos.jpg" },
                      ]).map((addon) => {
                        const purchased = Boolean(orderBumpsStatus?.[addon.key])
                        const selected = selectedOrderBumps[addon.key]
                        return (
                          <button type="button" key={addon.key} disabled={!canEdit || purchased} className={styles.addon} aria-pressed={selected || purchased}
                            onClick={() => { if (!purchased) setSelectedOrderBumps(prev => ({ ...prev, [addon.key]: !prev[addon.key] })) }}>
                            <img src={addon.image} alt="" width={56} height={75} />
                            <span className={styles.addonText}><span className={styles.detailsTitle}>{addon.title}</span><span className={styles.muted}>{purchased ? "Já comprado" : addon.description}</span><span className={styles.addonPrice}>{money(14.9)}</span></span>
                            <span className={styles.selection} aria-hidden="true">{(purchased || selected) && <Check size={15} />}</span>
                          </button>
                        )
                      })}
                    </div>

                    {cardRequest && paymentMethod === "card" ? (
                      <div className={styles.inset}>
                        <div className={styles.price}><span className={styles.muted}>Valor do pagamento</span><strong>{money(cardRequest.amount)}</strong></div>
                        <StripeEmbeddedCheckout {...cardRequest} onProcessingChange={setCardProcessing} />
                        <button type="button" onClick={() => { setCardRequest(null); setError(null) }} disabled={cardProcessing} className={styles.secondary}>Editar dados ou pedido</button>
                      </div>
                    ) : (
                      <div className={styles.form}>
                        <div className={styles.price}><span className={styles.muted}>Total a pagar</span><strong>{money(totalPrice)}</strong></div>
                        <button type="button" onClick={handlePayment} disabled={!paymentMethod || processing || (isComplementosOnly && addonsValue === 0)} className={styles.primary}>
                          {processing ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Lock size={18} aria-hidden="true" />}
                          {processing ? "Preparando pagamento..." : paymentMethod === "pix" ? "Gerar Pix" : paymentMethod === "boleto" ? "Gerar boleto" : "Continuar para o cartão"}
                        </button>
                        {isComplementosOnly && addonsValue === 0 && <p className={styles.finePrint}>Selecione um complemento para continuar.</p>}
                        <p className={styles.finePrint}>O acesso será liberado após a confirmação do pagamento.</p>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {paymentMethod === "pix" && pixData && (
              <section className={styles.form} aria-live="polite">
                {success ? (
                  <><div className={styles.row}><CheckCircle2 size={25} aria-hidden="true" /><h2 className={styles.sectionTitle}>Pagamento confirmado</h2></div><p className={styles.muted}>Estamos preparando a próxima etapa do acesso.</p></>
                ) : (
                  <>
                    <div><h2 className={styles.sectionTitle}>Pix gerado</h2><p className={styles.muted}>Escaneie pelo aplicativo do seu banco ou use o código abaixo. A confirmação aparecerá aqui automaticamente.</p></div>
                    <div className={styles.paymentQr}>
                      {pixData.qrCode ? <img src={pixData.qrCode.startsWith("data:") ? pixData.qrCode : `data:image/png;base64,${pixData.qrCode}`} alt="QR Code para pagamento Pix" /> : <div className={styles.notice}>QR Code indisponível. Use o código Pix abaixo.</div>}
                    </div>
                    {pixData.copyPaste && <><div className={styles.inset}><code className={styles.code}>{pixData.copyPaste}</code></div><button type="button" onClick={copyPix} className={styles.primary}><Copy size={17} aria-hidden="true" />{copiedPix ? "Código copiado" : "Copiar código Pix"}</button></>}
                    {error && <div role="alert" className={`${styles.notice} ${styles.error}`}>{getErrorMessage()}</div>}
                    <div className={styles.notice}><div className={styles.row}><Clock size={17} aria-hidden="true" /><p>Aguardando a confirmação do pagamento. Evite gerar outra cobrança.</p></div></div>
                  </>
                )}
              </section>
            )}

            <footer className={styles.footer}>
              <hr className={styles.divider} />
              <div className={styles.footerLine}><Lock size={14} aria-hidden="true" /> Conexão protegida por SSL</div>
              {!isComplementosOnly && <p className="text-center">Consulte as condições da assinatura e do cancelamento antes de concluir.</p>}
              <p className="text-center"><Link href="/termos-condicoes">Termos de Serviço</Link> · <Link href="/politica-privacidade">Privacidade</Link> · <Link href="/politica-reembolso">Reembolso</Link></p>
              <p className="text-center">Precisa de ajuda? <a href="mailto:suporte@fitgoal.com.br">suporte@fitgoal.com.br</a></p>
            </footer>
          </section>
        </div>
      </div>
    </main>
  )
}
