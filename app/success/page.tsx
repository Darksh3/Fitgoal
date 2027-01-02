"use client"

import HalLoader from "@/components/hal-loader"
import { useEffect, useState, useRef } from "react"
import { useSearchParams } from "next/navigation"
import { CheckCircle2, AlertCircle, Clock, Mail, ArrowRight, Lock } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import { onAuthStateChanged } from "firebase/auth"
import { auth } from "@/lib/firebaseClient"
import { clearConfirmedCheckoutAttempt } from "@/lib/checkout-attempt"
import { trackPurchase } from "@/lib/pixels"
import styles from "../premium-activation.module.css"

import { SUPPORT_MAILTO, SUPPORT_WHATSAPP } from "@/lib/fitgoal-contact"
import { getConfirmedPurchaseValue, type CheckoutStatus } from "@/lib/activation-presentation"

export default function SuccessPage() {
  const searchParams = useSearchParams()
  const paymentId = searchParams.get("paymentId") || searchParams.get("payment_intent")
  const orderId=searchParams.get("orderId")
  const [status,setStatus]=useState<CheckoutStatus|"simulated">("loading")
  const [errorMessage,setErrorMessage]=useState<string|null>(null)
  const [plansReady,setPlansReady]=useState(false)
  const [isAddon,setIsAddon]=useState(false)
  const [checking,setChecking]=useState(false)
  const retry=useRef<()=>void>(()=>{})
  useEffect(()=>{
    let disposed=false
    let generation=0
    let timer: ReturnType<typeof setTimeout>|undefined
    let inFlight=false
    setStatus("loading");setErrorMessage(null);setPlansReady(false);setIsAddon(false)
    if(!auth||(!orderId&&!paymentId)){setStatus("pending");setErrorMessage("Não foi possível localizar esta compra. Entre na conta correta ou fale com o suporte.");return}
    const stop=onAuthStateChanged(auth,account=>{
      generation++;const revision=generation
      if(timer)clearTimeout(timer)
      inFlight=false
      if(!account||account.isAnonymous||!account.emailVerified){setStatus("pending");setErrorMessage("Entre com a conta verificada usada na compra para consultar o pedido.");retry.current=()=>window.location.reload();return}
      const stillActive=()=>!disposed&&revision===generation&&auth?.currentUser?.uid===account.uid
      const query=orderId?"orderId="+encodeURIComponent(orderId):"paymentId="+encodeURIComponent(paymentId!)
      const update=(data:any)=>{
        if(!stillActive())return false
        const confirmed=["CONFIRMED","RECEIVED"].includes(data?.status)
        if(confirmed&&data?.simulatedFulfillment===true&&data?.test===true){
          setStatus("simulated");setErrorMessage(null);if(data.paymentId)clearConfirmedCheckoutAttempt(account.uid,data.paymentId);return true
        }
        if(confirmed&&data?.entitlementGranted===true&&data?.success===true&&data?.test!==true){
          setStatus("success");setPlansReady(data.plansReady===true);setIsAddon(data.planType===null);setErrorMessage(null)
          const id=data.orderId||data.paymentId
          const value=getConfirmedPurchaseValue(data.planPrice)
          if(data.paymentId)clearConfirmedCheckoutAttempt(account.uid,data.paymentId)
          // No synthetic purchase events, and one event ID per verified order.
          if(id&&value!==null&&data.controlledLiveTest!==true){
            const key="fitgoal-purchase-"+id
            try{if(!sessionStorage.getItem(key)){sessionStorage.setItem(key,"1");trackPurchase({value,currency:"BRL",content_name:data.planName||"Complemento FitGoal",content_ids:[data.planType||"fitgoal_complemento"],content_type:"product",num_items:1,eventId:"purchase_"+id,userId:account.uid})}}catch{}
          }
          return true
        }
        if(["DECLINED","FAILED","CANCELED","REFUNDED","CHARGEBACK"].includes(data?.status)){
          setStatus("error");setErrorMessage("O pedido não foi confirmado ou foi cancelado/reembolsado. Consulte o suporte antes de repetir a compra.");return true
        }
        if(data?.requiresReview||data?.status==="REVIEW_REQUIRED"){setStatus("pending");setErrorMessage("O pedido precisa de conferência. Fale com o suporte antes de repetir a compra.");return true}
        if(data?.status==="OVERDUE"){setStatus("error");setErrorMessage("O prazo de pagamento terminou. Confira o pedido antes de tentar novamente.");return true}
        setStatus(confirmed?"paymentConfirmed":"pending")
        return false
      }
      let pollCount=0
      const check=async(reconcile:boolean)=>{
        if(!stillActive()||inFlight)return
        inFlight=true;setChecking(true)
        let done=false
        try{
          const token=await account.getIdToken(true)
          const response=await fetch(reconcile?"/api/handle-post-checkout":"/api/check-payment-status?"+query,{
            method:reconcile?"POST":"GET",headers:{Authorization:"Bearer "+token,...(reconcile?{"Content-Type":"application/json"}:{})},cache:"no-store",
            ...(reconcile?{body:JSON.stringify(orderId?{orderId}:{paymentId})}:{})
          })
          const data=await response.json().catch(()=>null)
          if(!stillActive())return
          if(response.ok){setErrorMessage(null);done=update(data)}
          else{setStatus("pending");setErrorMessage(response.status===401||response.status===403||response.status===404?"Não foi possível localizar este pedido na sua conta. Confira o acesso ou fale com o suporte.":"A confirmação ainda está sendo processada. Não faça outra compra.");done=[401,403,404].includes(response.status)}
        }catch{if(stillActive()){setStatus("pending");setErrorMessage("Não foi possível conectar ao servidor. Seu pedido continua em verificação.")}}
        finally{
          if(stillActive()){
            inFlight=false;setChecking(false)
            if(!done){if(timer)clearTimeout(timer);timer=setTimeout(()=>void check(++pollCount%5===0),7000)}
          }
        }
      }
      retry.current=()=>{if(timer)clearTimeout(timer);void check(true)}
      void check(true)
    })
    return()=>{disposed=true;stop();if(timer)clearTimeout(timer);retry.current=()=>{}}
  },[paymentId,orderId])

  return (
    <main className={styles.shell}>
      <div className={styles.frame}>
        <header className={styles.header}>
          <div className={styles.logo}><Image src="/brand/logo-primary.svg" width={126} height={48} alt="FitGoal" priority /></div>
          <span className={styles.headerInfo}><Lock size={15} aria-hidden="true" /><span>Área segura</span></span>
        </header>

        <section className={styles.centerPanel} aria-live="polite">
          {status === "loading" && (
            <>
              <div className={styles.iconTile}><HalLoader size={32} tone="current" /></div>
              <h1 className={styles.title}>Verificando pagamento</h1>
              <p className={styles.subtitle}>Aguarde enquanto verificamos as informações do seu pedido.</p>
            </>
          )}

          {status === "success" && (
            <>
              <div className={styles.iconTile}><CheckCircle2 size={34} aria-hidden="true" /></div>
              <div><h1 className={styles.title}>Bem-vindo ao FitGoal!</h1><p className={styles.subtitle}>Seu pagamento foi confirmado e o acesso foi registrado.</p></div>
              <div className={styles.inset}>
                <div className={styles.row}><CheckCircle2 size={20} aria-hidden="true" /><div><p className={styles.detailsTitle}>Conta processada</p><p className={styles.muted}>{isAddon?"Seus complementos estão disponíveis no painel.":plansReady?"Seus planos estão disponíveis no painel.":"Sua assinatura está ativa. Estamos preparando seus planos; estimativa inicial de até 5 minutos, sujeita a variação."}</p></div></div>
                <hr className={styles.divider} />
                <div className={styles.row}><Mail size={20} aria-hidden="true" /><div><p className={styles.detailsTitle}>Acesso protegido</p><p className={styles.muted}>{!isAddon&&!plansReady ? "Você pode fechar esta página. Avisaremos por e-mail quando seus planos estiverem realmente disponíveis." : "Use a conta e senha vinculadas antes da compra."}</p></div></div>
              </div>
              <Link href={isAddon?"/dashboard/complementos":"/dashboard"} className={styles.primary}>Acessar meu FitGoal <ArrowRight size={17} aria-hidden="true" /></Link>
            </>
          )}

          {status === "simulated" && (
            <><div className={styles.iconTile}><CheckCircle2 size={34}/></div><h1 className={styles.title}>Teste de pagamento concluído</h1><div className={styles.notice}>O ambiente de teste confirmou esta transação. Nenhuma assinatura comercial foi concedida e nenhuma conversão real foi registrada.</div><Link href="/checkout" className={styles.secondary}>Voltar ao checkout</Link></>
          )}
          {(status === "pending" || status === "paymentConfirmed") && (
            <>
              <div className={styles.iconTile}>{status === "paymentConfirmed" ? <CheckCircle2 size={34} aria-hidden="true" /> : <Clock size={34} aria-hidden="true" />}</div>
              <h1 className={styles.title}>{status === "paymentConfirmed" ? "Pagamento confirmado" : "Aguardando confirmação"}</h1>
              <div className={styles.notice}>
                <p>{status === "paymentConfirmed" ? "O pagamento foi confirmado pelo provedor. A conta e os planos têm etapas próprias de liberação; confira o painel ou fale com o suporte." : errorMessage || "A confirmação do pagamento e a liberação da conta ainda estão sendo verificadas."}</p>
                <p>Se você já pagou, não faça outra compra.</p>
              </div>
              <Link href="/auth" className={styles.primary}>Acessar minha conta <ArrowRight size={17} aria-hidden="true" /></Link>
              <button type="button" onClick={()=>retry.current()} disabled={checking} className={styles.secondary}>Verificar novamente</button>
            </>
          )}

          {status === "error" && (
            <>
              <div className={styles.iconTile}><AlertCircle size={34} aria-hidden="true" /></div>
              <h1 className={styles.title}>Não concluímos a confirmação</h1>
              <div className={`${styles.notice} ${styles.warning}`} role="alert">{errorMessage} Se você já pagou, não repita a compra.</div>
              <button type="button" onClick={()=>retry.current()} disabled={checking} className={styles.primary}>Verificar novamente</button>
              <Link href="/auth" className={styles.secondary}>Acessar minha conta</Link>
            </>
          )}

          <hr className={styles.divider} />
          <p className={styles.finePrint}>Precisa de ajuda? <a href={SUPPORT_MAILTO}>E-mail</a> ou <a href={SUPPORT_WHATSAPP} target="_blank" rel="noopener noreferrer">WhatsApp</a>.</p>
        </section>
      </div>
    </main>
  )
}

