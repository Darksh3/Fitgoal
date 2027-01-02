"use client"

import HalLoader from "@/components/hal-loader"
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
  Shield,
  Clock,
} from "lucide-react"
import { doc, getDoc, setDoc } from "firebase/firestore"
import { onAuthStateChanged } from "firebase/auth"
import { db, auth } from "@/lib/firebaseClient"
import Link from "next/link"
import Image from "next/image"
import { PLAN_CATALOG, ADDON_PRICE_CENTS } from "@/lib/checkout-catalog"
import dynamic from "next/dynamic"
import { CheckoutIdentity } from "./checkout-identity"
import { attemptKey, getCheckoutRequestId, recordCheckoutPayment, discardUnsubmittedAttempt } from "@/lib/checkout-attempt"
import styles from "../premium-activation.module.css"

const StripeEmbeddedCheckout = dynamic(() => import("./stripe-embedded-checkout").then(m=>m.StripeEmbeddedCheckout),{ssr:false})
const stripeEnabled=process.env.NEXT_PUBLIC_CHECKOUT_STRIPE_ENABLED==="true"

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

type PaymentMethod = "pix" | "boleto" | "card" | "trial"

export default function CheckoutPage() {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [user, setUser] = useState<any>(null)
  const [checkoutAuthResolved, setCheckoutAuthResolved] = useState(false)
  const [verifiedUid, setVerifiedUid] = useState<string | null>(null)
  const [identityError, setIdentityError] = useState("")
  const [availability,setAvailability]=useState<{uid:string;available:boolean;controlledLiveTest:boolean}|null>(null)
  const checkoutAvailable=availability?.uid===verifiedUid && availability?.uid===user?.uid && availability?.available===true
  const controlledTest=checkoutAvailable && availability?.controlledLiveTest===true
  useEffect(()=>{
    let active=true
    setAvailability(null)
    const account=auth?.currentUser
    if(!account||!verifiedUid||account.uid!==verifiedUid||account.isAnonymous||!account.emailVerified)return
    const uid=account.uid
    void account.getIdToken(true).then(token=>fetch("/api/checkout-availability",{headers:{Authorization:"Bearer "+token},cache:"no-store"}))
      .then(async response=>response.ok?response.json():{available:false})
      .then(data=>{if(active&&auth?.currentUser?.uid===uid)setAvailability({uid,available:data.available===true,
        controlledLiveTest:data.controlledLiveTest===true&&data.amountCents===100&&data.days===30&&data.method==="pix"})})
      .catch(()=>{if(active&&auth?.currentUser?.uid===uid)setAvailability({uid,available:false,controlledLiveTest:false})})
    return()=>{active=false}
  },[verifiedUid,user?.uid])
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null)
  const [recurringAvailable,setRecurringAvailable]=useState(false)
  const [billingResolved,setBillingResolved]=useState(false)
  const [recurring,setRecurring]=useState(true)
  const [recurringConsent,setRecurringConsent]=useState(false)
  useEffect(()=>{
    let live=true
    fetch("/api/recurring?availability=1",{cache:"no-store"}).then(r=>r.json()).then(d=>{if(live)setRecurringAvailable(d.available===true)}).catch(()=>{}).finally(()=>{if(live)setBillingResolved(true)})
    return()=>{live=false}
  },[])

  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [urlPlan, setSelectedPlan] = useState<"mensal" | "trimestral" | "semestral">(() => { const p=searchParams.get("planKey") ?? searchParams.get("plan"); return p==="trimestral"||p==="semestral"?p:"mensal" })
  const [prefillLoading, setPrefillLoading] = useState(false)
  const [cardRequest, setCardRequest] = useState<{
    amount: number; planType: string | null; clientUid: string; customerEmail: string; customerName: string; clientRequestId:string; attempt: string;
    orderBumps: { ebook: boolean; protocolo: boolean }
  } | null>(null)
  const cardPrepared = cardRequest !== null
  const [cardProcessing, setCardProcessing] = useState(false)
  const [copiedPix, setCopiedPix] = useState(false)
  const [urlComplementosOnly, setIsComplementosOnly] = useState(()=>searchParams.get("complementosOnly")==="true")

  // ========== TRIAL STATE ==========
  // ==================================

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

    const [pixData, setPixData] = useState<{ qrCode: string; copyPaste: string; paymentId: string } | null>(null)
  const [hostedCard,setHostedCard]=useState<{url:string;paymentId:string}|null>(null)
  const [boletoData, setBoletoData] = useState<{ url: string; barCode: string; paymentId:string } | null>(null)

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

  const selectedPlan=controlledTest?"mensal":urlPlan
  const isComplementosOnly=!controlledTest&&urlComplementosOnly
  const recurringMode = !controlledTest && recurringAvailable && recurring && !isComplementosOnly && !stripeEnabled
  const effectiveBumps = controlledTest || recurringMode ? {ebook:false,protocolo:false} : selectedOrderBumps
  useEffect(()=>{
    if(recurringMode){setPaymentMethod("card");setRecurringConsent(false)}
  },[recurringMode,selectedPlan])
  const chooseBilling=(isRecurring:boolean)=>{
    setRecurring(isRecurring);setRecurringConsent(false);setError(null)
    if(isRecurring){setPaymentMethod("card");setSelectedOrderBumps({ebook:false,protocolo:false})}
  }
  const planName = controlledTest ? "Teste controlado · 30 dias" : PLAN_CATALOG[selectedPlan].name
  const planPrice = (controlledTest ? 1 : PLAN_CATALOG[selectedPlan].amountCents / 100).toFixed(2)
  const addonPrice = ADDON_PRICE_CENTS / 100
  const getTotalPrice = () => (((isComplementosOnly ? 0 : controlledTest ? 100 : PLAN_CATALOG[selectedPlan].amountCents) +
    ADDON_PRICE_CENTS * (Number(effectiveBumps.ebook) + Number(effectiveBumps.protocolo))) / 100).toFixed(2)

  const totalPrice = getTotalPrice()

  useEffect(() => {
    const initialPlan = searchParams.get("planKey") ?? searchParams.get("plan")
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

  const prepareVerifiedIdentity = async (uid:string,address:string) => {
    setIdentityError("")
    if(!db || !auth?.currentUser || auth.currentUser.uid!==uid || !auth.currentUser.emailVerified) return
    try {
      const ref=doc(db,"users",uid)
      const profile=await getDoc(ref)
      if(auth.currentUser?.uid!==uid)return
      if(!profile.exists()) {
        setIdentityError("Não encontramos seu perfil. Conclua o quiz nesta conta antes de comprar.")
        return
      }
      if(profile.data().email!==address)await setDoc(ref,{email:address},{merge:true})
      if(auth.currentUser?.uid!==uid)return
      setFormData(prev=>({...prev,email:address}))
      setVerifiedUid(uid)
    } catch {
      setIdentityError("Não foi possível validar seu perfil. Atualize a página para tentar novamente.")
    }
  }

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
        setVerifiedUid(null)
        setAvailability(null)
        setIdentityError("")
        setFormData({ email: currentUser?.email || "", name: "", cpf: "", phone: "" })
        setOrderBumpsStatus(null)
        setCardRequest(null)
        setCardProcessing(false)
        if (hadAccount) {
          setPixData(null)
          setBoletoData(null)
          setHostedCard(null)
          setSuccess(false)
          setPaymentMethod(null)
          setError(null)
          setSelectedOrderBumps({ ebook: false, protocolo: false })
          setAddressData({ postalCode: "", addressNumber: "" })
          setProcessing(false)
        }
      }
      if (!currentUser) return
      if (!currentUser.isAnonymous && currentUser.emailVerified && currentUser.email) void prepareVerifiedIdentity(currentUser.uid,currentUser.email)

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
              headers: { "Content-Type": "application/json", Authorization: "Bearer " + await currentUser.getIdToken() },
              body: JSON.stringify({ userId: currentUser.uid }),
            })

            if (response.ok) {
              const data = await response.json()
              if (disposed || auth?.currentUser?.uid !== currentUser.uid) return
              setOrderBumpsStatus({
                ebook: data.ebook === true,
                protocolo: data.protocolo === true,
              })
              setSelectedOrderBumps(prev=>({ebook:prev.ebook&&data.ebook!==true,protocolo:prev.protocolo&&data.protocolo!==true}))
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



  // Only the authenticated server's reconciliation can confirm a payment.
  useEffect(() => {
    const id=pixData?.paymentId
    const owner=auth?.currentUser?.uid
    if(!id||!owner)return
    let disposed=false
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll=async()=>{
      try{
        const account=auth?.currentUser
        if(!account||account.uid!==owner)return
        const res=await fetch("/api/check-payment-status?paymentId="+encodeURIComponent(id),{headers:{Authorization:"Bearer "+await account.getIdToken()},cache:"no-store"})
        const result=await res.json().catch(()=>null)
        if(disposed||auth?.currentUser?.uid!==owner)return
        if(res.ok&&["CONFIRMED","RECEIVED"].includes(result?.status)){setSuccess(true);return}
        if(res.ok&&["DECLINED","FAILED","REFUNDED","CHARGEBACK","CANCELED","OVERDUE","REVIEW_REQUIRED"].includes(result?.status)){setError("A cobrança não foi confirmada. Confira o estado do pedido antes de tentar novamente.");return}
      }catch{}
      if(!disposed)timer=setTimeout(poll,6000)
    }
    void poll()
    return()=>{disposed=true;if(timer)clearTimeout(timer)}
  }, [pixData?.paymentId])

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>, field: keyof PaymentFormData) => {
    setFormData((prev) => ({ ...prev, [field]: e.target.value }))
  }



  const handleAddressChange = (e: React.ChangeEvent<HTMLInputElement>, field: keyof AddressData) => {
    setAddressData((prev) => ({ ...prev, [field]: e.target.value }))
  }

  const validateForm = () => {
    if (!formData.name.trim()) return "name"
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) return "email"
    if (paymentMethod === "card" && stripeEnabled) return null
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
    if (!checkoutAvailable || (controlledTest&&paymentMethod!=="pix") || !billingResolved || !checkoutAuthResolved || processing || !paymentMethod || pixData || boletoData || hostedCard || cardPrepared) return
    const account=auth?.currentUser
    if(!account || account.uid!==verifiedUid || account.isAnonymous || !account.emailVerified || !account.email){setError("Confirme sua conta antes de pagar.");return}
    if(recurringMode && !recurringConsent){setError("Autorize expressamente a renovação automática para continuar.");return}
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
      if (!account.email?.trim()) missingFields.push("Email")
      if (!formData.name?.trim()) missingFields.push("Nome Completo")
      if (!(paymentMethod === "card" && stripeEnabled) && !formData.cpf?.trim()) missingFields.push("CPF")
      if (!(paymentMethod === "card" && stripeEnabled) && !formData.phone?.trim()) missingFields.push("Telefone")

      if (missingFields.length > 0) {
        throw new Error(`Campos obrigatórios faltando: ${missingFields.join(", ")}`)
      }

      const requestedPlan=isComplementosOnly?null:selectedPlan
      const key=attemptKey(account.uid,recurringMode?"asaas-recurring":paymentMethod==="card"?(stripeEnabled?"stripe-card":"asaas-card"):paymentMethod,requestedPlan,effectiveBumps)
      const clientRequestId=getCheckoutRequestId(key)
      const token=await account.getIdToken(true)
      if(auth?.currentUser?.uid!==account.uid)throw new Error("Sessão alterada.")
      if(recurringMode){
        const response=await fetch("/api/recurring",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
          body:JSON.stringify({email:account.email,name:formData.name,clientUid:account.uid,clientRequestId,planType:requestedPlan,paymentMethod:"card",
            cpf:formData.cpf.replace(/\D/g,""),phone:formData.phone.replace(/\D/g,""),totalPrice:planPrice,orderBumps:{ebook:false,protocolo:false},
            recurringConsent,termsVersion:"fitgoal-recurring-v1"})})
        const result=await response.json()
        if(!response.ok){if(result.retryNewOrder===true)discardUnsubmittedAttempt(key,clientRequestId);throw new Error(result.error||"Assinatura não disponível.")}
        if(auth?.currentUser?.uid!==account.uid)return
        if(result.amountCents!==PLAN_CATALOG[selectedPlan].amountCents||typeof result.checkoutUrl!=="string")throw new Error("Pedido em verificação. Consulte Assinaturas antes de repetir.")
        const url=new URL(result.checkoutUrl)
        if(url.protocol!=="https:"||url.username||url.password||url.port||!["asaas.com","sandbox.asaas.com"].includes(url.hostname)||url.pathname!=="/checkoutSession/show")throw new Error("Link de pagamento inválido.")
        window.location.assign(url.href)
        return
      }
      // Freeze the reviewed order before mounting the secure Stripe form.
      if (paymentMethod === "card" && stripeEnabled) {
        setCardRequest({
          amount: parseFloat(totalPrice),
          planType: requestedPlan,
          clientUid: account.uid,
          clientRequestId, attempt:key,
          customerEmail: account.email,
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
        email: account.email,
        name: formData.name,
        clientRequestId,
        cpf: formData.cpf.replace(/\D/g, ""),
        phone: formData.phone.replace(/\D/g, ""),
        paymentMethod: paymentMethod || undefined,
        clientUid: finalClientUid,
        planType: requestedPlan,
        orderBumps: {...effectiveBumps},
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
      if (effectiveBumps.ebook || effectiveBumps.protocolo) {
        paymentPayload.orderBumps = {
          ebook: effectiveBumps.ebook,
          protocolo: effectiveBumps.protocolo,
        }
      }

      if (paymentMethod === "boleto" || paymentMethod === "pix" || paymentMethod === "card") {
        if (addressData.postalCode) {
          paymentPayload.postalCode = addressData.postalCode.replace(/\D/g, "")
        }
        if (addressData.addressNumber) {
          paymentPayload.addressNumber = addressData.addressNumber
        }
      }

      const paymentResponse = await fetch("/api/create-asaas-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization:"Bearer "+token },
        body: JSON.stringify(paymentPayload),
      })

      if (!paymentResponse.ok) {
        const errorData = await paymentResponse.json()
        if(errorData.retryNewOrder===true)discardUnsubmittedAttempt(key,clientRequestId)
        if (auth?.currentUser?.uid===account.uid&&typeof errorData.existingOrderId==="string") {router.push("/success?orderId="+encodeURIComponent(errorData.existingOrderId));return}
        throw new Error(errorData.error || "Erro ao criar cobrança")
      }

      const paymentResult = await paymentResponse.json()
      if(auth?.currentUser?.uid!==account.uid) return
      if(paymentResult.amountCents!==Math.round(Number(totalPrice)*100))throw new Error("O valor do pedido não coincide com o resumo. Não conclua outro pagamento.")
      if(typeof paymentResult.paymentId!=="string")throw new Error("Pedido em verificação. Tente consultar novamente usando a mesma cobrança.")
      recordCheckoutPayment(key,paymentResult.paymentId)

      if (["CONFIRMED","RECEIVED"].includes(paymentResult.status)) {router.push("/success?paymentId="+encodeURIComponent(paymentResult.paymentId));return}
      if (paymentMethod === "card") {
        if(typeof paymentResult.invoiceUrl!=="string")throw new Error("Não foi possível recuperar o link seguro. Consulte o pedido antes de tentar novamente.")
        const invoice=new URL(paymentResult.invoiceUrl)
        if(invoice.protocol!=="https:"||invoice.username||invoice.password||!(invoice.hostname==="asaas.com"||invoice.hostname.endsWith(".asaas.com")))throw new Error("Link de pagamento inválido.")
        setHostedCard({url:invoice.href,paymentId:paymentResult.paymentId});setProcessing(false);return
      }
      if (paymentMethod === "pix") {

        // Buscar QR Code
        const qrCodeResponse = await fetch(`/api/get-pix-qrcode?paymentId=${encodeURIComponent(paymentResult.paymentId)}`,{headers:{Authorization:"Bearer "+token}})

        if (qrCodeResponse.ok) {
          const qrCodeResult = await qrCodeResponse.json()
          if(auth?.currentUser?.uid!==account.uid)return
          setPixData({
            qrCode: qrCodeResult.encodedImage || qrCodeResult.qrCode,
            copyPaste: qrCodeResult.payload,
            paymentId: paymentResult.paymentId,
          })
        } else {
          if(auth?.currentUser?.uid!==account.uid)return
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
          paymentId: paymentResult.paymentId,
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



  useEffect(() => {
    if(success && pixData?.paymentId) router.replace("/success?paymentId="+encodeURIComponent(pixData.paymentId)+"&gateway=asaas")
  },[success,pixData?.paymentId,router])

  const money = (amount: number | string) => Number(amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
  const hasPendingPayment = Boolean(pixData || boletoData || hostedCard)
  const identityReady = !!verifiedUid && verifiedUid===user?.uid
  const canEdit = checkoutAvailable && billingResolved && checkoutAuthResolved && identityReady && !processing && !cardPrepared && !hasPendingPayment
  const planMonths = selectedPlan === "mensal" ? 1 : selectedPlan === "trimestral" ? 3 : 6
  const addonsValue = (selectedOrderBumps.ebook ? addonPrice : 0) + (selectedOrderBumps.protocolo ? addonPrice : 0)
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
      <div className={styles.logo}><Image src="/brand/logo-primary.svg" alt="FitGoal" width={126} height={48} priority /></div>
      <div className={styles.headerInfo}><Lock size={15} aria-hidden="true" /><span>Pagamento seguro</span></div>
    </header>
  )

  if(hostedCard){
    return <main className={styles.shell}><div className={styles.frame}><CheckoutHeader/>
      <section className={styles.centerPanel}>
        <div className={styles.iconTile}><CreditCard size={34} aria-hidden="true"/></div>
        <h1 className={styles.title}>Pagamento com cartão</h1>
        <p className={styles.subtitle}>Conclua o pagamento no ambiente seguro do Asaas. Os dados do cartão não passam pelo FitGoal.</p>
        <div className={styles.inset}><div className={styles.price}><span className={styles.muted}>Total do pedido</span><strong>{money(totalPrice)}</strong></div></div>
        <a href={hostedCard.url} target="_blank" rel="noopener noreferrer" className={styles.primary}>Pagar no Asaas <Lock size={17} aria-hidden="true"/></a>
        <p className={styles.finePrint}>Após pagar, volte para esta página. Não gere outra cobrança.</p>
        <Link href={"/success?paymentId="+encodeURIComponent(hostedCard.paymentId)} className={styles.secondary}>Consultar pagamento</Link>
      </section></div></main>
  }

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
            <Link href={"/success?paymentId="+encodeURIComponent(boletoData.paymentId)+"&gateway=asaas"} className={styles.secondary}>Consultar status do boleto</Link>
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
              {!isComplementosOnly && <p className={styles.muted}>{planMonths} {planMonths === 1 ? "mês" : "meses"} de acesso ao FitGoal. {recurringMode ? "Renovação automática a cada "+planMonths+(planMonths===1?" mês.":" meses.") : "Pagamento único, sem renovação automática."}</p>}
            </div>
            {!isComplementosOnly && (
              <ul className={styles.checklist}>
                <li><Check size={17} aria-hidden="true" /><p className={styles.muted}>Treino e alimentação personalizados aos seus objetivos.</p></li>
                <li><Check size={17} aria-hidden="true" /><p className={styles.muted}>Exercícios com séries, repetições e descanso definidos.</p></li>
                <li><Check size={17} aria-hidden="true" /><p className={styles.muted}>Acompanhamento e ajustes conforme sua evolução.</p></li>
              </ul>
            )}
            <div className={styles.inset}>
              {!isComplementosOnly && <div className="flex justify-between gap-2 text-sm"><span className={styles.muted}>{planName}</span><span className="text-right">{!controlledTest&&<del className={styles.muted}>{money(PLAN_CATALOG[selectedPlan].previousAmountCents/100)}</del>} <strong>{money(planPrice)}</strong></span></div>}
              {effectiveBumps.ebook && <div className="flex justify-between gap-2 text-sm"><span className={styles.muted}>Protocolo Anti-Plateau</span><span>{money(addonPrice)}</span></div>}
              {effectiveBumps.protocolo && <div className="flex justify-between gap-2 text-sm"><span className={styles.muted}>Protocolo S.O.S</span><span>{money(addonPrice)}</span></div>}
              <hr className={styles.divider} />
              <div className={styles.price} aria-live="polite"><span className={styles.detailsTitle}>Total a pagar</span><strong>{money(totalPrice)}</strong></div>
              {!isComplementosOnly && planMonths > 1 && <p className={styles.finePrint}>Equivalente a {money(Number(planPrice) / planMonths)} por mês, sem complementos.</p>}
            </div>
            <div className={styles.row}>
              <Shield size={20} aria-hidden="true" /><div><p className={styles.detailsTitle}>Compra e cancelamento</p><p className={styles.finePrint}>Confira as condições na <Link href="/politica-reembolso">Política de Reembolso</Link> e nos <Link href="/termos-condicoes">Termos de Serviço</Link>.</p></div>
            </div>
          </aside>

          <section className={styles.panel} aria-label="Pagamento">
            {!identityReady && !hasPendingPayment && !cardPrepared && (
              !checkoutAuthResolved ? <p className={styles.muted}>Verificando sua sessão...</p> :
              <><CheckoutIdentity user={user} initialEmail={formData.email} onVerified={prepareVerifiedIdentity}/>{identityError&&<div className={styles.notice} role="alert">{identityError} <Link href="/quiz" className="underline">Ir para o quiz</Link></div>}
              {!isComplementosOnly&&<button type="button" onClick={()=>router.push("/trial")} className={styles.secondary}>Experimentar grátis por 7 dias</button>}</>
            )}
            {identityReady && !hasPendingPayment && !checkoutAvailable && <div className={styles.form}>
              <div className={styles.notice} role="status">{!availability ? "Verificando disponibilidade desta conta..." : "Pagamentos ainda indisponíveis nesta conta."}</div>
              {!isComplementosOnly&&<button type="button" onClick={()=>router.push("/trial")} className={styles.secondary}>Experimentar grátis por 7 dias</button>}
            </div>}
            {identityReady && checkoutAvailable && !hasPendingPayment && (
              <>
                <div className={styles.form}>
                  {controlledTest&&<div className={styles.notice} role="status"><strong>Teste controlado: R$ 1 por 30 dias.</strong><p className={styles.muted}>Pagamento real por Pix, uma única vez. Sem renovação automática ou complementos. Confira o valor antes de pagar.</p></div>}
                  {!controlledTest&&recurringAvailable&&!isComplementosOnly&&!stripeEnabled&&<div className={styles.form}>
                    <h2 className={styles.sectionTitle}>Como deseja manter seu acesso?</h2>
                    <button type="button" disabled={!canEdit} aria-pressed={recurringMode} className={styles.addon} onClick={()=>chooseBilling(true)}>
                      <span className={styles.addonText}><strong>Renovação automática</strong><span className={styles.muted}>{money(planPrice)} a cada {planMonths} {planMonths===1?"mês":"meses"} · cartão de crédito · cancele quando quiser.</span></span><span className={styles.selection}>{recurringMode&&<Check size={15}/>}</span>
                    </button>
                    <button type="button" disabled={!canEdit} aria-pressed={!recurringMode} className={styles.addon} onClick={()=>chooseBilling(false)}>
                      <span className={styles.addonText}><strong>Pagamento único</strong><span className={styles.muted}>{money(planPrice)} por {PLAN_CATALOG[selectedPlan].days} dias, sem cobrança futura. Cartão, Pix ou boleto.</span></span><span className={styles.selection}>{!recurringMode&&<Check size={15}/>}</span>
                    </button>
                  </div>}
                  <h2 className={styles.sectionTitle}>Forma de pagamento</h2>
                  {!billingResolved&&<p className={styles.muted}>Verificando formas de contratação...</p>}
                  <div className={styles.methodGrid} role="group" aria-label="Forma de pagamento">
                    <button type="button" disabled={!canEdit||recurringMode} onClick={async () => { setPaymentMethod("pix"); setError(null); await prefillFromProfile() }} aria-pressed={paymentMethod === "pix"} className={styles.method}>
                      <QrCode size={23} aria-hidden="true" /> Pix
                    </button>
                    {!controlledTest&&<button type="button" disabled={!canEdit} onClick={async () => { setPaymentMethod("card"); setError(null); await prefillFromProfile() }} aria-pressed={paymentMethod === "card"} className={styles.method}>
                      <CreditCard size={23} aria-hidden="true" /> Cartão de crédito
                    </button>}
                    {!controlledTest&&<button type="button" disabled={!canEdit||recurringMode} onClick={async () => { setPaymentMethod("boleto"); setError(null); await prefillFromProfile() }} aria-pressed={paymentMethod === "boleto"} className={styles.method}>
                      <FileText size={23} aria-hidden="true" /> Boleto
                    </button>}
                  </div>
                  {!isComplementosOnly && !cardPrepared && (
                    <button type="button" disabled={processing} onClick={() => router.push("/trial")} className={styles.secondary}><Gift size={19} aria-hidden="true" /> Experimentar grátis por 7 dias</button>
                  )}
                </div>
                {paymentMethod && paymentMethod !== "trial" && (!controlledTest||paymentMethod==="pix") && (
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
                        <Input id="checkout-email" type="email" autoComplete="email" placeholder="voce@email.com" value={formData.email} readOnly className={styles.input} aria-invalid={getFieldError("email")} />
                      </div>
                      {!(paymentMethod === "card" && stripeEnabled) && <div className={styles.inputGrid}>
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
                    {controlledTest ? null : recurringMode ? <div className={styles.inset}>
                      <p className={styles.detailsTitle}>Complementos são pagamentos únicos</p><p className={styles.muted}>Você poderá adquiri-los separadamente no painel, sem adicioná-los à renovação.</p>
                    </div> : <div className={styles.form}>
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
                            <span className={styles.addonText}><span className={styles.detailsTitle}>{addon.title}</span><span className={styles.muted}>{purchased ? "Já comprado" : addon.description}</span><span className={styles.addonPrice}>{money(addonPrice)}</span></span>
                            <span className={styles.selection} aria-hidden="true">{(purchased || selected) && <Check size={15} />}</span>
                          </button>
                        )
                      })}
                    </div>}

                    {cardRequest && paymentMethod === "card" ? (
                      <div className={styles.inset}>
                        <div className={styles.price}><span className={styles.muted}>Valor do pagamento</span><strong>{money(cardRequest.amount)}</strong></div>
                        <StripeEmbeddedCheckout {...cardRequest} onProcessingChange={setCardProcessing} />
                        <button type="button" onClick={() => { setCardRequest(null); setError(null) }} disabled={cardProcessing} className={styles.secondary}>Editar dados ou pedido</button>
                      </div>
                    ) : (
                      <div className={styles.form}>
                        <div className={styles.price}><span className={styles.muted}>Total a pagar</span><strong>{money(totalPrice)}</strong></div>
                        {recurringMode&&<div className={styles.inset}>
                          <label className="flex gap-3 items-start text-sm leading-relaxed"><input type="checkbox" checked={recurringConsent} onChange={e=>setRecurringConsent(e.target.checked)} className="mt-1 h-5 w-5 accent-lime-400 shrink-0" disabled={!canEdit}/>
                          <span>Autorizo a cobrança de <strong>{money(planPrice)} a cada {planMonths} {planMonths===1?"mês":"meses"}</strong> no cartão, até cancelar. A primeira cobrança ocorre na contratação. Poderei cancelar a renovação na aba Assinaturas, sem perder o acesso já pago.</span></label>
                          <p className={styles.finePrint}>Leia a <Link href="/politica-assinatura">Política de Assinatura</Link>. Enviaremos lembretes antes da próxima cobrança.</p>
                        </div>}
                        <button type="button" onClick={handlePayment} disabled={!checkoutAvailable || !billingResolved || !identityReady || !paymentMethod || processing || (recurringMode&&!recurringConsent) || (isComplementosOnly && addonsValue === 0)} className={styles.primary}>
                          {processing ? <HalLoader size={18} tone="current" /> : <Lock size={18} aria-hidden="true" />}
                          {processing ? "Preparando pagamento..." : recurringMode ? "Continuar para assinatura segura" : paymentMethod === "pix" ? "Gerar Pix" : paymentMethod === "boleto" ? "Gerar boleto" : stripeEnabled ? "Continuar para o cartão" : "Preparar pagamento no Asaas"}
                        </button>
                        {isComplementosOnly && addonsValue === 0 && <p className={styles.finePrint}>Selecione um complemento para continuar.</p>}
                        <p className={styles.finePrint}>O acesso será liberado após a confirmação do pagamento. <Link href="/dashboard/assinatura">Consultar assinatura existente</Link></p>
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
                  <Link href={"/success?paymentId="+encodeURIComponent(pixData.paymentId)+"&gateway=asaas"} className={styles.secondary}>Verificar pagamento manualmente</Link></>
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


