"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type { User } from "firebase/auth"
import { ArrowUpRight, Clock3, Dumbbell, Headphones, Loader2, MessageCircle, Send, TrendingUp, Utensils, X } from "lucide-react"
import { auth } from "@/lib/firebaseClient"
import { SUPPORT_WHATSAPP } from "@/lib/fitgoal-contact"
import {
  IZA_DESTINATIONS, IZA_MAX_MESSAGE_LENGTH, izaDestinationFromPath, parseIzaReply,
  recentIzaMessages, izaVisibleText, type IzaReply, type IzaMessage,
} from "@/lib/iza-chat-context"
import { localDay } from "@/lib/workout-week"
import { WORKOUT_TIME_OPTIONS, isWorkoutTimeChangeRequest, isTemporaryWorkoutTime, workoutTimeFromMessage,
  isWorkoutTimeCancel, normalizeTimeMessage, parseWorkoutTimeConfirmation, type WorkoutTimeOption } from "@/lib/workout-time-change"
import { getDocFromServer, doc } from "firebase/firestore"
import { db } from "@/lib/firebaseClient"
import { writeUserCache } from "@/lib/client-plan-view"
import HalPortrait from "./hal-portrait"
import styles from "./iza-chat.module.css"

type ChatTurn = IzaMessage & { reply?: IzaReply }
type TimeStage = { type: "choose" } | { type: "confirm"; option: WorkoutTimeOption; confirmation: string }
const CHOOSE_TIME = "Posso ajustar permanentemente o tempo disponível no seu perfil e gerar apenas o treino. Escolha uma das faixas do quiz. Sua dieta e demais respostas não serão alteradas."
const replyOf = (response: string, destination: IzaReply["destination"] = null, support = false): IzaReply => ({ response, destination, support })

const quickQuestions = [
  { icon: Dumbbell, label: "Alternativa de exercício", question: "Como posso substituir um exercício se a máquina estiver ocupada hoje?" },
  { icon: Clock3, label: "Alterar tempo de treino", question: "Quero alterar meu tempo disponível para treinar." },
  { icon: Utensils, label: "Alternativa de refeição", question: "Preciso de uma alternativa de refeição só para hoje, sem mudar minha dieta." },
  { icon: Utensils, label: "Entender minha dieta", question: "Pode me ajudar a entender minha dieta atual?" },
  { icon: TrendingUp, label: "Minha evolução", question: "Como acompanho minhas medidas e o feedback da análise corporal?" },
  { icon: MessageCircle, label: "Como usar o FitGoal", question: "Quais são as funções do FitGoal e onde encontro cada uma?" },
] as const

export function IzaMark({ large = false }: { large?: boolean }) {
  return <span aria-hidden="true" className={large ? styles.markLarge : styles.mark}><HalPortrait size={large ? 62 : 39} full={large} /></span>
}
export function IzaSupportLink({ button = false }: { button?: boolean }) {
  return (
    <a href={SUPPORT_WHATSAPP} target="_blank" rel="noopener noreferrer" aria-label="Falar com o suporte do FitGoal pelo WhatsApp" className={button ? styles.supportButton : styles.supportLink}>
      <Headphones size={15} aria-hidden="true" />
      <span>{button ? "Falar com suporte no WhatsApp" : "Suporte humano"}</span>
      <ArrowUpRight size={14} aria-hidden="true" />
    </a>
  )
}

export default function IzaConversation({
  user, active = true, onClose,
}: { user: User; active?: boolean; onClose?: () => void }) {
  const pathname = usePathname()
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [input, setInput] = useState("")
  const [pending, setPending] = useState(false)
  const [timeStage, setTimeStage] = useState<TimeStage | null>(null)
  const [generating, setGenerating] = useState(false)
  const [analysisReady, setAnalysisReady] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const controllerRef = useRef<AbortController | null>(null)
  const aliveRef = useRef(true)

  // The parent keys this conversation by UID. No chat state is saved in a browser
  // cache. Discard response and cancel request when the session changes.
  useEffect(() => {
    aliveRef.current = true
    const handleAnalysis = () => setAnalysisReady(true)
    window.addEventListener("photoAnalysisComplete", handleAnalysis)
    return () => {
      aliveRef.current = false
      controllerRef.current?.abort()
      window.removeEventListener("photoAnalysisComplete", handleAnalysis)
    }
  }, [])
  useEffect(() => {
    if (active && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight
  }, [turns, pending, active, timeStage])

  useEffect(() => {
    const start = () => {
      if (controllerRef.current || auth?.currentUser?.uid !== user.uid) return
      setTimeStage({ type: "choose" })
      setInput("")
      const reply = replyOf(CHOOSE_TIME)
      setTurns(previous => [...previous, { role: "user", content: "Quero alterar meu tempo disponível para treinar." }, { role: "assistant", content: reply.response, reply }])
    }
    window.addEventListener("halWorkoutTimeRequested", start)
    return () => window.removeEventListener("halWorkoutTimeRequested", start)
  }, [user.uid])

  const appendReply = (content: string, reply: IzaReply) => {
    setInput("")
    setTurns(previous => [...previous, { role: "user", content }, { role: "assistant", content: reply.response, reply }])
  }

  async function timeAction(content: string, action: "prepare" | "confirm" | "cancel", option?: WorkoutTimeOption) {
    if (controllerRef.current || auth?.currentUser?.uid !== user.uid) return
    const stage = timeStage
    const controller = new AbortController()
    controllerRef.current = controller
    const isCurrent = () => aliveRef.current && !controller.signal.aborted && auth?.currentUser?.uid === user.uid
    setTurns(previous => [...previous, { role: "user", content }])
    setInput("")
    setTimeStage(null)
    setPending(true)
    setGenerating(action === "confirm")
    let reply = replyOf(action === "cancel" ? "Tudo bem, não solicitei um novo treino." :
      "Não consegui confirmar a solicitação. Confira seu treino antes de tentar novamente.", null, action !== "cancel")
    try {
      const token = await user.getIdToken()
      if (!isCurrent()) return
      const confirming = action === "confirm" && stage?.type === "confirm"
      if (action === "confirm" && !confirming) return
      if (action === "cancel" && stage?.type !== "confirm") return
      const body = confirming
        ? { userId: user.uid, scope: "workout", halWorkoutTimeChange: { option: stage.option, confirmation: stage.confirmation } }
        : action === "cancel" && stage?.type === "confirm" ? { cancelConfirmation: stage.confirmation } : { option }
      const response = await fetch(confirming ? "/api/generate-plans-on-demand" : "/api/hal/workout-time", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        cache: "no-store", signal: controller.signal, body: JSON.stringify(body),
      })
      const result = await response.json().catch(() => null)
      if (!isCurrent()) return
      if (action === "cancel") return
      if (!response.ok) {
        if (action === "prepare") {
          setTimeStage({ type: "choose" })
          reply = replyOf(result?.code === "SAME_TIME" ? "Essa duração já está registrada no seu perfil. Se quiser, escolha outra faixa." :
            result?.code === "NO_WORKOUT" ? "Não encontrei seu treino e quiz salvos. Confira seus dados antes de ajustar o tempo." :
            result?.code === "INVALID_FREQUENCY" ? "A frequência semanal registrada está incompleta ou inconsistente. Confira os dias do seu treino antes de alterar a duração." :
            result?.code === "NO_ACCESS" ? "O recurso está disponível durante seu período de acesso ativo." :
            response.status === 403 ? "Confirme seu e-mail e confira se seu acesso está ativo." :
            response.status === 429 ? "Aguarde um pouco antes de solicitar novamente." : "Não consegui preparar a confirmação. Você pode escolher novamente.", null, response.status >= 500)
        } else {
          reply = replyOf(result?.code === "GENERATION_IN_PROGRESS" ? "Já existe uma geração em andamento. Aguarde e confira o treino antes de tentar novamente." :
            result?.code === "CONFIRMATION_EXPIRED" ? "Sua confirmação expirou ou seus dados mudaram. Escolha novamente a duração para confirmar." :
            response.status === 422 ? "Não consegui validar um novo treino. Seu treino e tempo anteriores foram preservados." :
            response.status === 429 ? "Aguarde um pouco antes de solicitar outra geração." :
            response.status === 403 ? "O período de acesso precisa estar ativo e seu e-mail confirmado." :
            "Não consegui confirmar o novo treino. Consulte seu plano antes de tentar novamente.", "treino", response.status >= 500)
        }
        return
      }
      if (action === "prepare") {
        const challenge = parseWorkoutTimeConfirmation({ option: result?.option, confirmation: result?.confirmation })
        if (!challenge || challenge.option !== option) {
          setTimeStage({ type: "choose" })
          reply = replyOf("Não consegui preparar uma confirmação válida. Escolha novamente.")
          return
        }
        setTimeStage({ type: "confirm", ...challenge })
        reply = replyOf("Novo tempo disponível: " + WORKOUT_TIME_OPTIONS[challenge.option] + ". Vou atualizar essa preferência e gerar um novo plano de treino com as demais respostas do seu quiz. Sua dieta e histórico de cargas não mudarão. A alteração é permanente. Confirma?")
      } else if (confirming && result?.success === true && result?.scope === "workout" &&
          result?.plansStatus?.workout === "saved" && result?.plansStatus?.diet === "not_requested") {
        reply = replyOf("Pronto! Seu novo treino para " + WORKOUT_TIME_OPTIONS[stage.option] + " foi validado e salvo. Sua dieta e demais respostas do quiz foram mantidas.", "treino")
        // Don't put a speculative quiz or plan into local caches: fetch the
        // actual committed authenticated document before refreshing views.
        if (isCurrent()) window.dispatchEvent(new CustomEvent("fitgoalWorkoutUpdated", { detail: { uid: user.uid, option: stage.option } }))
        if (db) void getDocFromServer(doc(db, "users", user.uid)).then(snap => {
          if (isCurrent() && snap.exists() && snap.data().quizData) writeUserCache(localStorage, user.uid, "quizData", { ...snap.data().quizData, uid: user.uid })
        }).catch(() => {})
      }
    } catch {
      if (action === "prepare" && isCurrent()) setTimeStage({ type: "choose" })
    } finally {
      if (isCurrent()) {
        setTurns(previous => [...previous, { role: "assistant", content: reply.response, reply }])
        setPending(false)
        setGenerating(false)
      }
      if (controllerRef.current === controller) controllerRef.current = null
    }
  }

  function cancelTime(content = "Cancelar") {
    if (timeStage?.type === "confirm") void timeAction(content, "cancel")
    else {
      setTimeStage(null)
      appendReply(content, replyOf("Tudo bem, seu treino não foi alterado."))
    }
  }

  async function sendMessage(custom?: string) {
    const content = (custom ?? input).trim()
    if (!content || content.length > IZA_MAX_MESSAGE_LENGTH || controllerRef.current) return
    if (auth?.currentUser?.uid !== user.uid) return
    // Only deterministic user input/explicit controls can start a persistent
    // change. A model response is never used to execute any write.
    if (timeStage && isWorkoutTimeCancel(content)) {
      cancelTime(content)
      return
    }
    if (timeStage && isTemporaryWorkoutTime(content)) {
      cancelTime(content)
      return
    }
    if (timeStage || isWorkoutTimeChangeRequest(content)) {
      const option = workoutTimeFromMessage(content)
      if (option) {
        await timeAction(content, "prepare", option)
        return
      }
      if (timeStage?.type === "confirm" && /^(?:sim(?:,? pode gerar)?|confirmo|pode gerar|confirmar)[.!]?$/i.test(normalizeTimeMessage(content))) {
        await timeAction(content, "confirm")
        return
      }
      // If they change their mind about the range, require a fresh confirmation.
      setTimeStage({ type: "choose" })
      appendReply(content, replyOf(CHOOSE_TIME))
      return
    }
    const controller = new AbortController()
    controllerRef.current = controller
    const next: ChatTurn[] = [...turns, { role: "user", content }]
    setTurns(next)
    setInput("")
    setPending(true)
    let reply: IzaReply = {
      response: "Não consegui me conectar agora. Você pode tentar novamente ou falar com o suporte do FitGoal.",
      support: true, destination: null,
    }
    try {
      const token = await user.getIdToken()
      if (!aliveRef.current || controller.signal.aborted || auth?.currentUser?.uid !== user.uid) return
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        cache: "no-store",
        signal: controller.signal,
        body: JSON.stringify({
          messages: recentIzaMessages(next.map(({ role, content }) => ({ role, content }))),
          destination: izaDestinationFromPath(pathname ?? ""),
          weekday: localDay().day,
        }),
      })
      // The endpoint also returns useful, truthful messages on failure statuses.
      const parsed = parseIzaReply(await response.text())
      if (parsed) reply = parsed
    } catch {
      // A genuine connection problem offers support, never simulated advice.
    } finally {
      if (aliveRef.current && !controller.signal.aborted && auth?.currentUser?.uid === user.uid) {
        setTurns(previous => [...previous, { role: "assistant", content: reply.response, reply }])
        setPending(false)
      }
      if (controllerRef.current === controller) controllerRef.current = null
    }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    void sendMessage()
  }

  return (
    <section className={styles.conversation} aria-label="Conversa com o Hal">
      <header className={styles.header}>
        <IzaMark />
        <div className={styles.headerText}>
          <h2>Hal <span>IA</span></h2>
          <p>Assistente do FitGoal</p>
        </div>
        <IzaSupportLink />
        {onClose && <button type="button" className={styles.close} onClick={onClose} aria-label="Fechar conversa"><X size={22} /></button>}
      </header>

      <div ref={scrollRef} className={styles.messages} role="log" aria-live="polite" aria-relevant="additions text" aria-label="Mensagens">
        {!turns.length && (
          <div className={styles.welcome}>
            <IzaMark large />
            <h3>Como posso te ajudar hoje?</h3>
            <p>Entenda seu plano, encontre uma alternativa para o treino de hoje ou descubra onde fazer um ajuste no app.</p>
            <div className={styles.quickGrid}>
              {quickQuestions.map(({ icon: Icon, label, question }) => (
                <button key={label} type="button" disabled={pending} onClick={() => void sendMessage(question)}>
                  <Icon size={18} aria-hidden="true" /><span>{label}</span><ArrowUpRight size={14} aria-hidden="true" />
                </button>
              ))}
              {analysisReady && (
                <button type="button" disabled={pending} onClick={() => void sendMessage("O que meu feedback mais recente da análise corporal registrou?")}>
                  <TrendingUp size={18} aria-hidden="true" /><span>Entender meu novo feedback</span><ArrowUpRight size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}
        {turns.map((turn, index) => (
          <div className={turn.role === "user" ? styles.userTurn : styles.assistantTurn} key={index}>
            {turn.role === "assistant" && <IzaMark />}
            <div className={styles.bubbleWrap}>
              <div className={styles.bubbleName}>{turn.role === "user" ? "Você" : "Hal"}</div>
              <p className={styles.bubble}>{turn.role === "assistant" ? izaVisibleText(turn.content) : turn.content}</p>
              {turn.reply?.destination && (
                <Link className={styles.destination} href={IZA_DESTINATIONS[turn.reply.destination].href} onClick={onClose}>
                  Abrir {IZA_DESTINATIONS[turn.reply.destination].label}<ArrowUpRight size={15} aria-hidden="true" />
                </Link>
              )}
              {turn.reply?.support && <IzaSupportLink button />}
            </div>
          </div>
        ))}
        {!pending && timeStage && (
          <div className={styles.timeActions} role="group" aria-label={timeStage.type === "choose" ? "Escolher tempo disponível" : "Confirmar novo treino"}>
            {timeStage.type === "choose" ? Object.entries(WORKOUT_TIME_OPTIONS).map(([option, label]) => (
              <button type="button" key={option} onClick={() => void timeAction(label, "prepare", option as WorkoutTimeOption)}>{label}</button>
            )) : <button type="button" className={styles.confirmAction} onClick={() => void timeAction("Confirmo gerar meu novo treino", "confirm")}>Confirmar e gerar novo treino</button>}
            <button type="button" onClick={() => cancelTime()}>Cancelar</button>
          </div>
        )}
        {pending && (
          <div className={styles.assistantTurn} role="status">
            <IzaMark />
            <div className={styles.thinking}><Loader2 size={15} className={styles.spinner} aria-hidden="true" /> {generating ? "Gerando e validando seu novo treino… Aguarde." : "Preparando sua resposta…"}</div>
          </div>
        )}
      </div>

      <footer className={styles.footer}>
        <form onSubmit={submit} className={styles.composer}>
          <textarea
            value={input}
            maxLength={IZA_MAX_MESSAGE_LENGTH}
            rows={2}
            aria-label="Digite uma mensagem para o Hal"
            placeholder="Pergunte sobre seu treino ou o app…"
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void sendMessage()
              }
            }}
          />
          <button type="submit" aria-label="Enviar mensagem" disabled={pending || !input.trim()}>
            {pending ? <Loader2 size={19} className={styles.spinner} aria-hidden="true" /> : <Send size={19} aria-hidden="true" />}
          </button>
        </form>
        <p className={styles.disclaimer}>O Hal pode usar dados relevantes da sua conta para responder. Mudanças de treino exigem sua confirmação. Ele pode cometer erros.</p>
      </footer>
    </section>
  )
}
