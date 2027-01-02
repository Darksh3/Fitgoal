"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type { User } from "firebase/auth"
import { ArrowUpRight, Dumbbell, Headphones, Loader2, MessageCircle, Send, TrendingUp, Utensils, X } from "lucide-react"
import { auth } from "@/lib/firebaseClient"
import { SUPPORT_WHATSAPP } from "@/lib/fitgoal-contact"
import {
  IZA_DESTINATIONS, IZA_MAX_MESSAGE_LENGTH, izaDestinationFromPath, parseIzaReply,
  recentIzaMessages, izaVisibleText, type IzaReply, type IzaMessage,
} from "@/lib/iza-chat-context"
import { localDay } from "@/lib/workout-week"
import HalPortrait from "./hal-portrait"
import styles from "./iza-chat.module.css"

type ChatTurn = IzaMessage & { reply?: IzaReply }

const quickQuestions = [
  { icon: Dumbbell, label: "Alternativa de exercício", question: "Como posso substituir um exercício se a máquina estiver ocupada hoje?" },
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
  }, [turns, pending, active])

  async function sendMessage(custom?: string) {
    const content = (custom ?? input).trim()
    if (!content || content.length > IZA_MAX_MESSAGE_LENGTH || controllerRef.current) return
    if (auth?.currentUser?.uid !== user.uid) return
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
        {pending && (
          <div className={styles.assistantTurn} role="status">
            <IzaMark />
            <div className={styles.thinking}><Loader2 size={15} className={styles.spinner} aria-hidden="true" /> Preparando sua resposta…</div>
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
        <p className={styles.disclaimer}>O Hal pode usar dados relevantes da sua conta para responder. Ele não modifica seus planos e pode cometer erros.</p>
      </footer>
    </section>
  )
}
