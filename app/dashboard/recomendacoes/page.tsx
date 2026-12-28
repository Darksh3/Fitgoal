"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { onAuthStateChanged } from "firebase/auth"
import { auth } from "@/lib/firebaseClient"
import { Button } from "@/components/ui/button"
import { Send, CheckCircle, AlertCircle, ArrowLeft } from "lucide-react"
import styles from "../premium-pages.module.css"

export default function RecomendacoesPage() {
  const router = useRouter()
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [feedback, setFeedback] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (currentUser) {
        setUser(currentUser)
        setLoading(false)
      } else {
        setLoading(false)
        router.push("/auth")
      }
    })

    return () => unsubscribe()
  }, [router])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!feedback.trim()) {
      setError("Por favor, escreva sua sugestão antes de enviar")
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const response = await fetch("/api/submit-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.uid,
          email: user.email,
          feedbackText: feedback,
        }),
      })

      if (!response.ok) {
        throw new Error("Erro ao enviar sugestão")
      }

      setSubmitted(true)
      setFeedback("")
      setTimeout(() => {
        setSubmitted(false)
      }, 5000)
    } catch (error: any) {
      setError(error.message || "Erro ao enviar sugestão")
      console.error("[v0] RECOMENDACOES - Erro:", error)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <main className={styles.page}>
        <div className={`${styles.container} ${styles.empty}`} role="status">
          <div className="animate-spin rounded-full h-9 w-9 border-2 border-[var(--fg-track)] border-t-[var(--fg-accent)]" aria-hidden="true" />
          <p>Carregando...</p>
        </div>
      </main>
    )
  }

  return (
    <main className={styles.page}>
      <div className={`${styles.container} !max-w-4xl`}>
        <button type="button" className={styles.backButton} onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar
        </button>
        <header className={styles.header}>
          <div className={styles.headerTitle}>
            <h1>Recomendações e sugestões</h1>
            <p>Sua opinião é muito importante! Nos ajude a melhorar o FitGoal com suas sugestões.</p>
          </div>
        </header>

        <section className={`${styles.card} p-5 sm:p-7 mb-5`}>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="feedback" className="block font-semibold text-[var(--fg-text)] text-sm mb-3">
                Sua sugestão ou recomendação
              </label>
              <textarea
                id="feedback"
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Conte-nos o que você gostaria de melhorar ou qual nova funcionalidade gostaria de ver no FitGoal..."
                className={`${styles.field} min-h-[160px] resize-y`}
                disabled={submitting}
              />
              <p className={`${styles.muted} text-sm mt-2 text-right`}>{feedback.length}/1000 caracteres</p>
            </div>

            {error && (
              <div className={`${styles.danger} flex items-start gap-3`} role="alert">
                <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <p>{error}</p>
              </div>
            )}

            {submitted && (
              <div className="flex items-start gap-3 p-4 rounded-xl border border-[var(--fg-border)] bg-[var(--fg-success-soft)] text-[var(--fg-success)]" role="status">
                <CheckCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <p>Obrigado! Sua sugestão foi enviada com sucesso.</p>
              </div>
            )}

            <button type="submit" disabled={submitting || !feedback.trim()} className={`${styles.primaryButton} w-full`}>
              {submitting ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-2 border-current border-t-transparent" aria-hidden="true" />
                  Enviando...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" aria-hidden="true" /> Enviar sugestão
                </>
              )}
            </button>
          </form>
        </section>

        <section className={`${styles.card} p-5 sm:p-7`}>
          <h2 className={styles.sectionTitle}>Como suas sugestões nos ajudam</h2>
          <ul className={`${styles.muted} text-sm space-y-3 mt-4`}>
            {[
              "Todas as sugestões são lidas pela nossa equipe de desenvolvimento",
              "Você pode compartilhar ideias de novas funcionalidades",
              "Reportar problemas ou melhorias de usabilidade",
              "Sugerir conteúdo ou recursos que gostaria de ver",
              "Suas sugestões podem influenciar o futuro do FitGoal!",
            ].map((item) => (
              <li key={item} className="flex gap-3 items-start">
                <CheckCircle className="w-4 h-4 mt-0.5 text-[var(--fg-accent)] shrink-0" aria-hidden="true" /> {item}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  )
}
