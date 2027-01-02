"use client"

import React, { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Input } from "@/components/ui/input"
import {
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Shield,
  ArrowRight,
  Mail,
  Dumbbell,
  Utensils,
  Calendar,
  Gift,
} from "lucide-react"
import { doc, getDoc } from "firebase/firestore"
import { EmailAuthProvider, linkWithCredential, onAuthStateChanged } from "firebase/auth"
import { SUPPORT_MAILTO, SUPPORT_WHATSAPP } from "@/lib/fitgoal-contact"
import { sendFitGoalVerification } from "@/lib/send-verification-client"
import { db, auth } from "@/lib/firebaseClient"
import Link from "next/link"
import Image from "next/image"
import styles from "../premium-activation.module.css"

interface TrialFormData {
  email: string
  name: string
  phone: string
}

export default function TrialPage() {
  const router = useRouter()
  
  const [user, setUser] = useState<any>(null)
  const [authResolved, setAuthResolved] = useState(false)
  const [formData, setFormData] = useState<TrialFormData>({
    email: "",
    name: "",
    phone: "",
  })
  const [loading, setLoading] = useState(false)
  const [password, setPassword] = useState("")
  const [verificationPending, setVerificationPending] = useState(false)
  const [expirationDate, setExpirationDate] = useState<string | null>(null)
  const [plansReady, setPlansReady] = useState(false)
  const [welcomeEmailSent, setWelcomeEmailSent] = useState(false)
  const [emailConfigured,setEmailConfigured] = useState(false)
  const [preparationPending,setPreparationPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [redirectCountdown, setRedirectCountdown] = useState(90)

  // Load only the authenticated account's data. Never reuse an anonymous global cache.
  useEffect(() => {
    if (!auth || !db) { setAuthResolved(true); setError("Não foi possível conectar sua sessão. Atualize a página."); return }
    let loadedUid: string | null | undefined
    let disposed = false
    let loadVersion = 0
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (disposed) return
      const uid = currentUser?.uid ?? null
      const accountChanged = loadedUid !== uid
      loadedUid = uid
      setUser(currentUser)
      setAuthResolved(true)
      setVerificationPending(Boolean(currentUser?.email && !currentUser.emailVerified))

      if (!accountChanged) {
        if (currentUser?.email) setFormData(prev => ({ ...prev, email: currentUser.email || "" }))
        return
      }

      const version = ++loadVersion
      setFormData({ email: currentUser?.email || "", name: "", phone: "" })
      setPassword("")
      setError(null)
      setSuccess(false)
      setExpirationDate(null)
      setPlansReady(false)
      setWelcomeEmailSent(false)
      setEmailConfigured(false)
      setPreparationPending(false)
      setRedirectCountdown(90)
      setLoading(false)
      if (!currentUser) return

      try {
        const userDocSnap = await getDoc(doc(db!, "users", uid!))
        if (disposed || loadVersion !== version || loadedUid !== uid || auth?.currentUser?.uid !== uid) return
        if (userDocSnap.exists()) {
          const userData = userDocSnap.data()
          setFormData(prev => ({
            email: auth?.currentUser?.email || prev.email || userData.email || userData.quizData?.email || "",
            name: prev.name || userData.name || userData.quizData?.name || "",
            phone: prev.phone || userData.phone || userData.personalData?.phone || userData.quizData?.phone || "",
          }))
        }
      } catch (error) {
        if (!disposed && loadVersion === version && loadedUid === uid) console.error("[TRIAL] Erro ao buscar dados do usuário:", error)
      }
    })
    return () => {
      disposed = true
      unsubscribe()
    }
  }, [])

  // Countdown para redirecionamento após sucesso
  useEffect(() => {
    if (!success || !plansReady) return
    
    const timer = setInterval(() => {
      setRedirectCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          router.push("/dashboard")
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [success, plansReady, router])

  useEffect(() => {
    if (!success || plansReady || !user?.uid) return
    let disposed = false
    const uid = user.uid
    const started = Date.now()
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      const account = auth?.currentUser
      if (disposed || !account || account.uid !== uid) return
      try {
        const token = await account.getIdToken()
        const response = await fetch("/api/activation-preparation", {headers:{Authorization:"Bearer " + token},cache:"no-store"})
        const result = await response.json()
        if (disposed || auth?.currentUser?.uid !== uid) return
        if (response.ok) {
          setPlansReady(result.plansReady === true)
          setWelcomeEmailSent(result.emailSent === true)
          setEmailConfigured(result.emailConfigured === true)
          setPreparationPending(result.status === "preparing")
          if (result.plansReady) return
          if (result.canRetry) await fetch("/api/activation-preparation", {method:"POST",headers:{Authorization:"Bearer " + token}})
        }
      } catch {}
      if (!disposed && Date.now()-started < 5*60_000) timer=setTimeout(poll,8000)
      else if (!disposed) setPreparationPending(false)
    }
    timer=setTimeout(poll,4000)
    return () => { disposed=true; clearTimeout(timer) }
  }, [success, plansReady, user?.uid])

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    field: keyof TrialFormData
  ) => {
    setFormData((prev) => ({
      ...prev,
      [field]: e.target.value,
    }))
  }

  const validateForm = (): string | null => {
    if (!formData.email?.trim()) return "Email é obrigatório"
    if (!formData.name?.trim()) return "Nome é obrigatório"
    if (![10,11].includes(formData.phone.replace(/\D/g, "").length)) return "Informe um telefone com DDD e 10 ou 11 dígitos"
    
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(formData.email)) return "Email inválido"
    
    return null
  }

  const resendVerification = async () => {
    const current = auth?.currentUser
    if (!current?.email || current.emailVerified || current.uid !== user?.uid) return
    setLoading(true)
    setError(null)
    try {
      await sendFitGoalVerification(current, "trial")
      if (auth?.currentUser?.uid === current.uid) setVerificationPending(true)
    } catch {
      if (auth?.currentUser?.uid === current.uid) setError("Não foi possível reenviar o email agora. Tente novamente em instantes.")
    } finally {
      if (auth?.currentUser?.uid === current.uid) setLoading(false)
    }
  }

  const handleStartTrial = async () => {
    let current = auth?.currentUser
    const uid = current?.uid
    if (!current || !uid || uid !== user?.uid) {
      setError("Entre na sua conta ou retome o quiz antes de ativar o teste.")
      return
    }
    const stillCurrent = () => auth?.currentUser?.uid === uid
    const validationError = validateForm()
    if (validationError) {
      setError(validationError)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const email = formData.email.trim().toLowerCase()
      if (!current.email) {
        // Link credentials to the quiz UID instead of creating a different
        // user or giving the account a server-defined password.
        if (password.length < 8) throw new Error("Crie uma senha com pelo menos 8 caracteres.")
        try {
          const linked = await linkWithCredential(current, EmailAuthProvider.credential(email, password))
          current = linked.user
          if (!stillCurrent()) return
          setUser(current)
        } catch {
          throw new Error("Não foi possível vincular esse email. Se você já tem uma conta, entre com ela ou recupere a senha.")
        }
        setPassword("")
        setVerificationPending(true)
        try {
          await sendFitGoalVerification(current, "trial")
        } catch {
          if (stillCurrent()) setError("Conta vinculada, mas o email não foi enviado. Use a opção de reenviar.")
        }
        return
      }
      if (current.email.toLowerCase() !== email) {
        throw new Error("Use o email vinculado à sua conta.")
      }

      await current.reload()
      if (!stillCurrent()) return
      if (!current.emailVerified) {
        setVerificationPending(true)
        return
      }

      const token = await current.getIdToken(true)
      if (!stillCurrent()) return
      const response = await fetch("/api/start-trial", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          email,
          name: formData.name.trim(),
          phone: formData.phone.replace(/\D/g, ""),
          uid: current.uid,
        }),
      })
      const result = await response.json().catch(() => null)
      if (!stillCurrent()) return
      if (!response.ok || result?.success !== true) {
        throw new Error(result?.error || "Erro ao ativar trial")
      }
      setExpirationDate(result.expirationDate || null)
      setPlansReady(result.plansReady === true)
      setWelcomeEmailSent(result.welcomeEmailSent === true)
      setEmailConfigured(result.emailConfigured === true)
      setPreparationPending(result.status === "preparing")
      setVerificationPending(false)
      setSuccess(true)
      setPassword("")
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Erro ao ativar trial"
      console.error("[TRIAL] Erro:", errorMsg)
      if (stillCurrent()) setError(errorMsg)
    } finally {
      if (stillCurrent()) setLoading(false)
    }
  }

  return (
    <main className={styles.shell}>
      <div className={styles.frame}>
        <header className={styles.header}>
          <button type="button" onClick={() => router.back()} className={styles.back}>
            <ArrowLeft size={16} aria-hidden="true" /> Voltar
          </button>
          <Link href="/" className={styles.logo} aria-label="FitGoal, início">
            <Image src="/brand/logo-primary.svg" alt="FitGoal" width={126} height={48} priority />
          </Link>
          <div className={styles.headerInfo}>
            <Shield size={15} aria-hidden="true" /> <span>Cadastro seguro</span>
          </div>
        </header>

        {!success ? (
          <>
            <div className={styles.hero}>
              <h1 className={styles.title}>Sua rotina, do seu jeito.</h1>
              <p className={styles.subtitle}>Experimente o FitGoal por 7 dias, com acesso ao seu plano de treino e alimentação. Sem cartão de crédito.</p>
            </div>
            <div className={styles.trialGrid}>
              <aside className={styles.side} aria-label="O que está incluído no teste">
                <div className={styles.trialVisual}>
                  <p>Seu progresso começa aqui.</p>
                </div>
                <h2 className={styles.summaryTitle}>7 dias de acesso gratuito</h2>
                <ul className={styles.checklist}>
                  <li><Dumbbell size={19} aria-hidden="true" /><div><p className={styles.detailsTitle}>Treino e dieta personalizados</p><p className={styles.muted}>Planos adaptados aos seus objetivos e à sua rotina.</p></div></li>
                  <li><Gift size={19} aria-hidden="true" /><div><p className={styles.detailsTitle}>Sem cartão de crédito</p><p className={styles.muted}>Nenhuma cobrança durante o teste.</p></div></li>
                  <li><CheckCircle2 size={19} aria-hidden="true" /><div><p className={styles.detailsTitle}>Sem compromisso</p><p className={styles.muted}>Cancele quando quiser, sem multa ou taxas ocultas.</p></div></li>
                </ul>
              </aside>

              <section className={styles.panel} aria-labelledby="trial-form-title">
                <div>
                  <h2 id="trial-form-title" className={styles.sectionTitle}>{verificationPending ? "Confirme seu e-mail" : "Finalize seu cadastro"}</h2>
                  <p className={styles.muted}>{verificationPending ? "A ativação do acesso acontece depois da confirmação." : "Complete os dados da sua conta para começar."}</p>
                </div>
                <form className={styles.form} onSubmit={(event) => { event.preventDefault(); void handleStartTrial() }} noValidate>
                  <div className={styles.field}>
                    <label htmlFor="trial-name">Nome completo</label>
                    <Input id="trial-name" autoComplete="name" placeholder="Seu nome" value={formData.name} onChange={(e) => handleInputChange(e, "name")} className={styles.input} />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="trial-email">E-mail</label>
                    <Input id="trial-email" type="email" autoComplete="email" placeholder="voce@email.com" value={formData.email} readOnly={Boolean(user?.email)} onChange={(e) => handleInputChange(e, "email")} className={styles.input} />
                    {user?.email && <p className={styles.finePrint}>Vinculado à conta atual.</p>}
                  </div>

                  {user && !user.email && (
                    <div className={styles.field}>
                      <label htmlFor="trial-password">Crie sua senha</label>
                      <Input id="trial-password" type="password" autoComplete="new-password" minLength={8} placeholder="Pelo menos 8 caracteres" value={password} onChange={(e) => setPassword(e.target.value)} className={styles.input} />
                    </div>
                  )}

                  <div className={styles.field}>
                    <label htmlFor="trial-phone">Telefone</label>
                    <Input id="trial-phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(11) 99999-9999" value={formData.phone}
                      onChange={(e) => {
                        let value = e.target.value.replace(/\D/g, "")
                        if (value.length > 2 && value.length <= 7) {
                          value = "(" + value.slice(0, 2) + ") " + value.slice(2)
                        } else if (value.length > 7) {
                          value = "(" + value.slice(0, 2) + ") " + value.slice(2, 7) + "-" + value.slice(7, 11)
                        }
                        handleInputChange({ target: { value } } as any, "phone")
                      }} className={styles.input} />
                  </div>

                  {authResolved && !user && (
                    <div className={styles.notice}>
                      <p>Para vincular o teste ao seu plano, <Link href="/auth?next=trial" className={styles.inlineLink}>entre na sua conta</Link> ou <Link href="/quiz" className={styles.inlineLink}>retome o quiz</Link>.</p>
                    </div>
                  )}
                  {verificationPending && (
                    <div className={styles.notice} role="status">
                      <div className={styles.row}><Mail size={18} aria-hidden="true" /><p>Abra o link de verificação recebido por e-mail. Seus 7 dias só começam quando você ativar o teste.</p></div>
                      <button type="button" disabled={loading} onClick={resendVerification} className={styles.inlineLink}>Reenviar e-mail de confirmação</button>
                    </div>
                  )}
                  {error && <div className={`${styles.notice} ${styles.error}`} role="alert"><div className={styles.row}><AlertCircle size={18} aria-hidden="true" /><p>{error}</p></div></div>}

                  <button type="submit" disabled={loading || !user || !authResolved} className={styles.primary}>
                    {loading || !authResolved ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}
                    {!authResolved ? "Verificando sua conta..." : loading ? "Processando..." : verificationPending ? "Já confirmei, ativar meu teste" : user && !user.email ? "Criar conta e confirmar e-mail" : "Iniciar teste gratuito"}
                  </button>
                  <p className={styles.finePrint}>Ao continuar, você concorda com os <Link href="/termos-condicoes">Termos de Serviço</Link> e a <Link href="/politica-privacidade">Política de Privacidade</Link>.</p>
                </form>
                <footer className={styles.footer}><hr className={styles.divider} /><div className={styles.footerLine}><Shield size={14} aria-hidden="true" /> Conexão protegida por SSL</div><p className="text-center">Precisa de ajuda? <a href={SUPPORT_MAILTO}>E-mail</a> ou <a href={SUPPORT_WHATSAPP} target="_blank" rel="noopener noreferrer">WhatsApp</a></p></footer>
              </section>
            </div>
          </>
        ) : (
          <section className={styles.centerPanel} aria-labelledby="trial-success-title" aria-live="polite">
            <div className={styles.iconTile}>{preparationPending && !plansReady ? <Loader2 className="animate-spin" size={34} aria-hidden="true"/> : <CheckCircle2 size={34} aria-hidden="true" />}</div>
            <div>
              <h1 id="trial-success-title" className={styles.title}>{plansReady ? "Bem-vindo ao FitGoal!" : "Estamos preparando seus planos"}</h1>
              <p className={styles.subtitle}>{plansReady ? "Seu teste de 7 dias está ativo." : "Cadastro confirmado. Seu acesso está ativo e a IA está preparando sua estratégia."}</p>
            </div>
            <div className={styles.inset}>
              <div className={styles.row}>
                <Calendar size={20} aria-hidden="true" />
                <div><p className={styles.detailsTitle}>Acesso ativo até {expirationDate ? new Date(expirationDate).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "a data registrada na conta"}</p><p className={styles.muted}>{welcomeEmailSent ? "Enviamos o aviso de planos prontos por e-mail." : "Acesse com seu e-mail e senha cadastrados."}</p></div>
              </div>
              <hr className={styles.divider} />
              <div className={styles.row}>
                <Dumbbell size={20} aria-hidden="true" /><div><p className={styles.detailsTitle}>{plansReady ? "Treino disponível" : "Planos em preparação"}</p><p className={styles.muted}>{plansReady ? "Sua ficha personalizada está disponível." : "No painel, acompanhe o status do treino e da alimentação."}</p></div>
              </div>
              {plansReady && <div className={styles.row}><Utensils size={20} aria-hidden="true" /><div><p className={styles.detailsTitle}>Plano alimentar disponível</p><p className={styles.muted}>Confira suas refeições e opções de ajuste.</p></div></div>}
            </div>
            {!plansReady && <div className={`${styles.notice} ${styles.warning}`}>{preparationPending ? <>Estimativa inicial: até 5 minutos. Você pode fechar esta página; {emailConfigured ? "enviaremos um e-mail quando seu treino e alimentação estiverem prontos." : "acompanhe a liberação no seu painel."} O prazo pode variar.</> : <>A geração pode levar um pouco mais. Confira os planos no painel ou solicite ajuda pelo <a href={SUPPORT_WHATSAPP}>WhatsApp</a>.</>}</div>}
            <button type="button" onClick={() => router.push("/dashboard")} className={styles.primary}>Acessar meu FitGoal <ArrowRight size={18} aria-hidden="true" /></button>
            {plansReady && <p className={styles.finePrint}>Redirecionamento automático em {redirectCountdown}s.</p>}
            <p className={styles.finePrint}>Dúvidas? <a href={SUPPORT_MAILTO}>E-mail</a> ou <a href={SUPPORT_WHATSAPP} target="_blank" rel="noopener noreferrer">WhatsApp</a></p>
          </section>
        )}
      </div>
    </main>
  )
}
