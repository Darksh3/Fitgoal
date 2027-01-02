"use client"

import HalLoader from "@/components/hal-loader"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import {
  ArrowRight, ArrowUpRight, CalendarDays, Camera, Check, ChevronDown,
  CircleCheck, Clock, Dumbbell, LockKeyhole, Scale, Sparkles, Utensils,
} from "lucide-react"
import { db, auth } from "@/lib/firebaseClient"
import { doc, getDoc, updateDoc } from "firebase/firestore"
import { onAuthStateChanged } from "firebase/auth"
import { usePixel } from "@/components/pixel-tracker"
import styles from "./premium-results.module.css"
import { SUPPORT_EMAIL, SUPPORT_MAILTO, SUPPORT_WHATSAPP, SUPPORT_PHONE, BUSINESS_LEGAL_NAME, BUSINESS_CNPJ } from "@/lib/fitgoal-contact"
import { PLAN_CATALOG } from "@/lib/checkout-catalog"
import { GoalJourney, JourneyTimeline } from "@/components/onboarding-journey"

type QuizRecord = Record<string, unknown>

const MONTHLY_PLAN = { key: "mensal", name: PLAN_CATALOG.mensal.name, price: (PLAN_CATALOG.mensal.amountCents / 100).toFixed(2) } as const

const GOALS = [
  { value: "perder-peso", label: "Redução de gordura" },
  { value: "ganhar-massa", label: "Ganho muscular" },
  { value: "melhorar-saude", label: "Saúde e bem-estar" },
  { value: "aumentar-resistencia", label: "Condicionamento" },
]

const BENEFITS = [
  { title: "Treino que cabe na sua rotina", description: "Exercícios, séries, repetições e descanso, adaptados à sua experiência, equipamentos e disponibilidade.", icon: Dumbbell },
  { title: "Alimentação feita para você", description: "Refeições, porções e substituições que consideram suas preferências e restrições alimentares.", icon: Utensils },
  { title: "Acompanhe a sua evolução", description: "Registre seu progresso e envie fotos para receber feedback sobre possíveis ajustes no seu treino e na sua alimentação.", icon: Camera },
]

const QUESTIONS = [
  { title: "O que recebo durante o teste?", answer: "Você tem 7 dias de acesso ao FitGoal, incluindo geração de treino e dieta personalizados e os recursos da área do aluno." },
  { title: "Preciso informar cartão de crédito?", answer: "Não. O teste gratuito não exige cartão nem gera cobrança durante o período de teste. Se quiser continuar com o plano pago, confira as condições apresentadas no checkout." },
  { title: "Posso ajustar meus planos?", answer: "Sim. Na área do aluno você pode substituir alimentos e exercícios, acompanhar sua evolução e revisar sugestões de ajuste." },
  { title: "Quem cria o meu treino e minha dieta?", answer: "O sistema de IA do FitGoal utiliza as respostas do quiz para personalizar os planos. As recomendações não substituem avaliação individual de um profissional de saúde, especialmente se você tiver alguma condição de saúde ou restrição específica." },
  { title: "Como recebo acesso ou peço ajuda?", answer: "Inicie seu teste ou escolha o plano pago para concluir o cadastro." },
]

function asRecord(value: unknown): QuizRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as QuizRecord : null
}

function getQuizValue(data: QuizRecord, key: string): unknown {
  // A consulta ao documento do usuário retorna campos de perfil e quizData.
  // Os dados do quiz salvos localmente já vêm no nível raiz.
  const direct = data[key]
  return direct !== undefined && direct !== null && direct !== ""
    ? direct
    : asRecord(data.quizData)?.[key]
}

function hasQuizContext(data: QuizRecord): boolean {
  const gender = getQuizValue(data, "gender")
  const goals = getQuizValue(data, "goal")
  return typeof gender === "string" && gender.length > 0 &&
    (Array.isArray(goals) ? goals.length > 0 : typeof goals === "string" && goals.trim().length > 0)
}

function cachedQuizFor(data: unknown, clientUid: string | null, authUid: string | null): QuizRecord | null {
  const saved = asRecord(data)
  // The current quiz saves both the owner's UID and clientUid, including anonymous users.
  // Never display a cached quiz whose owner is missing or different from the restored session.
  return saved && authUid && clientUid === authUid && getQuizValue(saved, "uid") === authUid && hasQuizContext(saved)
    ? saved
    : null
}

function numeric(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null
  if (typeof value === "string" && !value.trim()) return null
  const parsed = Number(typeof value === "string" ? value.replace(",", ".") : value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function metric(value: number | null, unit: string): string {
  return value === null ? "—" : `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${unit}`
}

function bodyReference(data: QuizRecord): { image: string; range: string } | null {
  const bodyFat = numeric(getQuizValue(data, "bodyFat"))
  const gender = String(getQuizValue(data, "gender") ?? "").toLowerCase()
  const isMale = gender === "male" || gender === "homem"
  if (!bodyFat || bodyFat < 5 || bodyFat > 45 || !["male", "homem", "female", "mulher"].includes(gender)) return null
  const upper = [10, 15, 20, 25, 30, 35, 39, 45]
  const labels = ["5–10%", "11–15%", "16–20%", "21–25%", "26–30%", "31–35%", "36–39%", "40% ou mais"]
  const maleAssets = ["mone", "mtwo", "mthree", "mfour", "mfive", "msix", "mseven", "meight"]
  const femaleAssets = ["bodyfat-one", "bodyfat-two", "bodyfat-three", "bodyfat-four", "bodyfat-five", "bodyfat-six", "bodyfat-seven", "bodyfat-eight"]
  const index = upper.findIndex((value) => bodyFat <= value)
  return {
    image: `/images/${(isMale ? maleAssets : femaleAssets)[index]}.webp`,
    range: labels[index],
  }
}

function describeQuiz(data: QuizRecord) {
  const rawName = getQuizValue(data, "name")
  const firstName = typeof rawName === "string" ? rawName.trim().split(/\s+/)[0] : ""
  const rawGoals = getQuizValue(data, "goal")
  const goals = (Array.isArray(rawGoals) ? rawGoals.map(String) : String(rawGoals ?? "").split(",")).map((goal) => goal.trim().toLowerCase())
  const selected = GOALS.filter((goal) => goals.includes(goal.value))
  const reduce = goals.includes("perder-peso")
  const gain = goals.includes("ganhar-massa")
  // No promises of body-fat reduction or a time to reach a new physique.
  // Selecting both goals reflects recomposition rather than choosing one at random.
  const direction = reduce && gain ? "Recomposição corporal"
    : reduce ? "Redução de gordura"
      : gain ? "Ganho muscular"
        : selected[0]?.label || "Evolução no seu ritmo"
  const weight = numeric(getQuizValue(data, "currentWeight")) ?? numeric(getQuizValue(data, "weight"))
  const target = numeric(getQuizValue(data, "targetWeight"))
  const days = numeric(getQuizValue(data, "trainingDays")) ?? numeric(getQuizValue(data, "trainingDaysPerWeek"))
  const session = String(getQuizValue(data, "workoutTime") ?? "").trim()
  const sessionLabels: Record<string, string> = {
    "15-30": "15–30 min", "30-45": "30–45 min", "45-60": "45–60 min", "60+": "60+ min",
  }
  const experience = String(getQuizValue(data, "strengthTraining") ?? "").toLowerCase()
  const experienceLabels: Record<string, string> = {
    beginner: "Iniciante", iniciante: "Iniciante",
    intermediate: "Intermediário", intermediario: "Intermediário", intermediário: "Intermediário",
    advanced: "Avançado", avançado: "Avançado", avancado: "Avançado",
  }
  return {
    firstName,
    selected,
    direction,
    weight,
    target,
    days: days !== null && Number.isInteger(days) && days <= 7 ? days : null,
    session: sessionLabels[session] || "Não informado",
    experience: experienceLabels[experience] || null,
    body: bodyReference(data),
    age: numeric(getQuizValue(data, "age")),
    height: numeric(getQuizValue(data, "height")),
    experienceValue: experience,
    weightUnit: getQuizValue(data, "weightUnit"),
  }
}

export default function QuizResultsPage() {
  const router = useRouter()
  const { trackViewContent, trackPlanView, trackInitiateCheckout } = usePixel()
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<QuizRecord | null>(null)
  const [profileOwnerUid, setProfileOwnerUid] = useState<string | null>(null)
  const [showStickyBar, setShowStickyBar] = useState(false)
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const checkoutStarted = useRef(false)
  const trackedView = useRef(false)

  useEffect(() => {
    if (trackedView.current) return
    trackedView.current = true
    trackViewContent({ content_name: "Resultado Quiz", content_category: "quiz_result" })
    trackPlanView()
  }, [trackViewContent, trackPlanView])

  useEffect(() => {
    const firebaseAuth = auth
    const firestore = db
    if (!firebaseAuth || !firestore) {
      setLoading(false)
      return
    }
    let active = true
    let generation = 0
    let redirect: ReturnType<typeof setTimeout> | undefined
    const unsubscribe = onAuthStateChanged(firebaseAuth, (user) => {
      const currentGeneration = ++generation
      if (redirect) clearTimeout(redirect)
      setLoading(true)
      setData(null)
      setProfileOwnerUid(null)
      const uid = user?.uid ?? null

      const fetchData = async () => {
        let stored: QuizRecord | null = null
        if (uid) {
          try {
            const local = localStorage.getItem("quizData")
            if (local) stored = cachedQuizFor(JSON.parse(local), localStorage.getItem("clientUid"), uid)
          } catch (error) {
            console.error("[RESULTS] Could not load saved quiz data:", error)
          }

          if (!stored) {
            try {
              const snapshot = await getDoc(doc(firestore, "users", uid))
              if (snapshot.exists()) {
                const profile = asRecord(snapshot.data())
                if (profile && hasQuizContext(profile)) {
                  const registeredUid = getQuizValue(profile, "uid")
                  if (!registeredUid || registeredUid === uid) stored = profile
                }
              }
            } catch (error) {
              console.error("[RESULTS] Could not load account quiz:", error)
            }
          }
        }

        if (!active || currentGeneration !== generation || (firebaseAuth.currentUser?.uid ?? null) !== uid) return
        setData(stored)
        setProfileOwnerUid(stored ? uid : null)
        setLoading(false)

        if (!stored || !uid) {
          redirect = setTimeout(() => router.push("/quiz"), 2000)
          return
        }

        try {
          // The lead record is always the authenticated user; never trust an arbitrary cached ID.
          await updateDoc(doc(firestore, "leads", uid), {
            visitedResults: true,
            visitedResultsAt: new Date().toISOString(),
            lastActivity: new Date().toISOString(),
          })
        } catch (error) {
          console.error("[RESULTS] Could not track results visit:", error)
        }
      }
      void fetchData()
    }, (error) => {
      if (!active) return
      console.error("[RESULTS] Could not restore session:", error)
      setData(null)
      setProfileOwnerUid(null)
      setLoading(false)
    })

    return () => {
      active = false
      unsubscribe()
      if (redirect) clearTimeout(redirect)
    }
  }, [router])

  useEffect(() => {
    const handleScroll = () => setShowStickyBar(window.scrollY > 540)
    handleScroll()
    window.addEventListener("scroll", handleScroll, { passive: true })
    return () => window.removeEventListener("scroll", handleScroll)
  }, [])

  const profileIsCurrent = () => profileOwnerUid !== null && auth?.currentUser?.uid === profileOwnerUid
  const handleStartTrial = () => {
    if (!profileIsCurrent()) { router.push("/quiz"); return }
    router.push("/trial")
  }

  const handleCheckout = async () => {
    if (!profileIsCurrent()) { router.push("/quiz"); return }
    if (checkoutStarted.current) return
    checkoutStarted.current = true
    setCheckoutLoading(true)
    const { key: planKey, name: planName, price: planPrice } = MONTHLY_PLAN
    try {
      if (!sessionStorage.getItem("initiateCheckout_tracked")) {
        trackInitiateCheckout({
          value: parseFloat(planPrice),
          currency: "BRL",
          content_name: planName,
          content_ids: [`plano-${planKey}`],
          num_items: 1,
        })
        sessionStorage.setItem("initiateCheckout_tracked", "true")
      }
    } catch (error) {
      console.error("[RESULTS] Could not track checkout event:", error)
    }

    try {
      const userId = profileOwnerUid
      if (userId && db && auth?.currentUser?.uid === userId) {
        const update = updateDoc(doc(db, "leads", userId), {
          visitedCheckout: true,
          visitedCheckoutAt: new Date().toISOString(),
          lastActivity: new Date().toISOString(),
        }).catch((error) => console.error("[RESULTS] Could not track checkout visit:", error))
        // Do not block checkout when Firestore is offline.
        await Promise.race([update, new Promise<void>((resolve) => setTimeout(resolve, 400))])
      }
    } catch (error) {
      console.error("[RESULTS] Could not record checkout visit:", error)
    }

    router.push(`/checkout?planKey=${planKey}&planName=${encodeURIComponent(planName)}&planPrice=${planPrice}`)
  }

  if (loading || !data) {
    return (
      <main className={styles.page}>
        <div className={styles.loadingState} role="status" aria-live="polite">
          <img src="/brand/logo-primary.svg" alt="FitGoal" className={styles.brandLogo} />
          {loading ? (
            <>
              <HalLoader size={29} tone="lime" className={styles.spinner} />
              <h1>Recuperando seu perfil</h1>
              <p>Buscando suas respostas do quiz.</p>
            </>
          ) : (
            <>
              <h1>Vamos começar pelo seu perfil</h1>
              <p>Não encontramos as respostas do quiz neste acesso.</p>
              <button type="button" className={styles.primaryButton} onClick={() => router.push("/quiz")}>
                Voltar ao quiz <ArrowRight size={18} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </main>
    )
  }

  const profile = describeQuiz(data)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <a href="/" className={styles.brand} aria-label="FitGoal, início">
            <img src="/brand/logo-primary.svg" alt="FitGoal" className={styles.brandLogo} />
          </a>
          <a href="/auth" className={styles.loginLink}>Já tenho conta <ArrowUpRight size={16} aria-hidden="true" /></a>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.hero} aria-labelledby="profile-heading">
          <div className={styles.heroContent}>
            <div className={styles.eyebrow}><CircleCheck size={17} aria-hidden="true" /> Perfil concluído</div>
            <h1 id="profile-heading">
              {profile.firstName ? `${profile.firstName}, seu` : "Seu"} próximo passo <span>começa aqui.</span>
            </h1>
            <p className={styles.intro}>Suas respostas são a base de um treino e uma alimentação adaptados aos seus objetivos, preferências e rotina.</p>
            <div className={styles.heroActions}>
              <button type="button" onClick={handleStartTrial} className={styles.primaryButton}>
                Experimentar grátis por 7 dias <ArrowRight size={20} aria-hidden="true" />
              </button>
              <a href="#planos" className={styles.textLink}>Ver opções de acesso <ChevronDown size={17} aria-hidden="true" /></a>
            </div>
            <p className={styles.reassurance}><LockKeyhole size={15} aria-hidden="true" /> Sem cartão de crédito · Sem cobrança durante o teste</p>
          </div>

          <div className={styles.profileCard}>
            <div className={styles.profileTop}><Sparkles size={19} aria-hidden="true" /><span>Seu perfil no FitGoal</span></div>
            <div className={styles.profileBody}>
              {profile.body && (
                <figure className={styles.reference}>
                  <div className={styles.referenceImage}>
                    <Image
                      src={profile.body.image}
                      fill
                      sizes="(max-width: 420px) 110px, 164px"
                      alt="Ilustração de referência de composição corporal selecionada no quiz"
                      style={{ objectFit: "contain" }}
                    />
                  </div>
                  <figcaption><strong>{profile.body.range}</strong><span>Referência visual informada, não uma medição.</span></figcaption>
                </figure>
              )}
              <div className={styles.profileGoal}>
                <p>Objetivo</p>
                <h2>{profile.direction}</h2>
                {profile.selected.length > 1 && <div className={styles.goalTags}>{profile.selected.map((goal) => <span key={goal.value}>{goal.label}</span>)}</div>}
                {profile.experience && <div className={styles.experience}><Dumbbell size={16} aria-hidden="true" /> Nível {profile.experience.toLowerCase()}</div>}
              </div>
            </div>
            <div className={styles.metrics}>
              <div><Scale size={16} aria-hidden="true" /><span>Peso informado</span><strong>{metric(profile.weight, "kg")}</strong></div>
              <div><Scale size={16} aria-hidden="true" /><span>Meta informada</span><strong>{metric(profile.target, "kg")}</strong></div>
              <div><CalendarDays size={16} aria-hidden="true" /><span>Frequência</span><strong>{profile.days === null ? "—" : `${profile.days}x/sem.`}</strong></div>
              <div><Clock size={16} aria-hidden="true" /><span>Tempo por treino</span><strong>{profile.session}</strong></div>
            </div>
            <p className={styles.profileNote}>As metas podem ser revisadas conforme sua evolução. O plano completo é gerado após ativar o acesso.</p>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="journey-heading">
          <div className={styles.sectionHeading}>
            <h2 id="journey-heading">Sua evolução, no seu ritmo</h2>
            <p>Seu objetivo é o ponto de partida. Acompanharemos sua evolução para revisar o plano quando necessário.</p>
          </div>
          <div className={styles.journeyLayout}>
            <GoalJourney current={profile.weight} target={profile.target} direction={profile.direction} age={profile.age} height={profile.height} experience={profile.experienceValue} weightUnit={profile.weightUnit}/>
            <JourneyTimeline/>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="benefits-heading">
          <div className={styles.sectionHeading}>
            <h2 id="benefits-heading">O que você terá no seu FitGoal</h2>
            <p>Uma experiência integrada de treino, alimentação e acompanhamento.</p>
          </div>
          <div className={styles.benefits}>
            {BENEFITS.map(({ title, description, icon: Icon }) => (
              <article key={title} className={styles.benefit}>
                <div className={styles.featureIcon}><Icon size={24} aria-hidden="true" /></div>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="planos" className={styles.section} aria-labelledby="plans-heading">
          <div className={styles.sectionHeading}>
            <h2 id="plans-heading">Escolha como começar</h2>
            <p>Conheça o FitGoal no teste gratuito ou siga diretamente para o plano mensal.</p>
          </div>
          <div className={styles.plans}>
            <article className={`${styles.planCard} ${styles.trialCard}`}>
              <h3>7 dias grátis</h3>
              <div className={styles.price}>R$ 0<span>no período de teste</span></div>
              <ul className={styles.planList}>
                <li><Check size={18} aria-hidden="true" /> Acesso completo por 7 dias</li>
                <li><Check size={18} aria-hidden="true" /> Treino e alimentação personalizados</li>
                <li><Check size={18} aria-hidden="true" /> Sem cartão de crédito</li>
              </ul>
              <button type="button" className={styles.primaryButton} onClick={handleStartTrial}>
                Iniciar teste gratuito <ArrowRight size={19} aria-hidden="true" />
              </button>
              <p className={styles.planNote}>Sem cobrança durante o teste.</p>
            </article>

            <article className={styles.planCard}>
              <h3>Plano mensal</h3>
              <p className={styles.pricePrevious}>Preço anterior <del>{(PLAN_CATALOG.mensal.previousAmountCents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</del> · Oferta de lançamento</p>
              <div className={styles.price}>{Number(MONTHLY_PLAN.price).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}<span>por mês</span></div>
              <ul className={styles.planList}>
                <li><Check size={18} aria-hidden="true" /> 30 dias de acesso ao FitGoal</li>
                <li><Check size={18} aria-hidden="true" /> Treino, dieta e acompanhamento</li>
                <li><Check size={18} aria-hidden="true" /> Condições informadas no checkout</li>
              </ul>
              <button type="button" className={styles.secondaryButton} onClick={handleCheckout} disabled={checkoutLoading}>
                {checkoutLoading ? "Abrindo checkout…" : "Escolher plano mensal"} <ArrowRight size={19} aria-hidden="true" />
              </button>
              <p className={styles.planNote}>Consulte os <a href="/termos-condicoes">termos da assinatura</a> e a <a href="/politica-reembolso">política de reembolso</a>.</p>
            </article>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="faq-heading">
          <div className={styles.sectionHeading}><h2 id="faq-heading">Perguntas frequentes</h2></div>
          <div className={styles.faq}>
            {QUESTIONS.map(({ title, answer }) => (
              <details key={title}>
                <summary>{title}<ChevronDown size={20} aria-hidden="true" /></summary>
                <p>{answer}{title === "Como recebo acesso ou peço ajuda?" && <> Precisa de ajuda? Fale pelo <a className={styles.supportLink} href={SUPPORT_MAILTO}>e-mail {SUPPORT_EMAIL}</a> ou <a className={styles.supportLink} href={SUPPORT_WHATSAPP} target="_blank" rel="noopener noreferrer">WhatsApp {SUPPORT_PHONE}</a>.</>}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <a href="/" aria-label="FitGoal, início"><img src="/brand/logo-primary.svg" className={styles.brandLogo} alt="FitGoal" /></a>
          <div className={styles.footerLinks}>
            <a href="/termos-condicoes">Termos de serviço</a>
            <a href="/politica-privacidade">Privacidade</a>
            <a href="/politica-reembolso">Reembolso</a>
            <a className={styles.supportLink} href={SUPPORT_MAILTO}>E-mail</a>
            <a className={styles.supportLink} href={SUPPORT_WHATSAPP} target="_blank" rel="noopener noreferrer">WhatsApp</a>
          </div>
          <p className={styles.company}>FitGoal · {BUSINESS_LEGAL_NAME}<br/>CNPJ: {BUSINESS_CNPJ}<br/>© {new Date().getFullYear()} FitGoal. Todos os direitos reservados.</p>
        </div>
      </footer>

      {showStickyBar && (
        <div className={styles.stickyBar}>
          <button type="button" className={styles.primaryButton} onClick={handleStartTrial}>
            Experimentar grátis por 7 dias <ArrowRight size={19} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}

