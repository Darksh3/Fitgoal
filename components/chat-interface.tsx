"use client"

import HalLoader from "@/components/hal-loader"
import Link from "next/link"
import { useAuth } from "@/lib/firebaseClient"
import IzaConversation, { IzaMark, IzaSupportLink } from "./iza-conversation"
import styles from "./iza-chat.module.css"

export default function ChatInterface() {
  const { user, loading } = useAuth()
  if (loading || !user) return (
    <section className={styles.standaloneState} aria-live="polite">
      <IzaMark large />
      <h2>{loading ? "Carregando sua sessão…" : "Converse com o Hal"}</h2>
      {loading ? <HalLoader size={21} tone="current" className={styles.spinner} /> : (
        <>
          <p>Entre na sua conta para receber ajuda com seu plano e com o FitGoal.</p>
          <Link href="/auth" className={styles.destination}>Acessar minha conta</Link>
          <IzaSupportLink button />
        </>
      )}
    </section>
  )
  return <IzaConversation key={user.uid} user={user} />
}
