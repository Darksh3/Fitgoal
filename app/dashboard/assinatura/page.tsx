"use client"
import PaymentOptions from "@/components/payment-options"
import { useSearchParams } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import styles from "../premium-pages.module.css"

interface Subscription {
  plan: string
  status: string
  startDate: string
  nextBilling: string
  price: string
  paymentMethod: string
  features: string[]
}

export default function AssinaturaPage() {
  const searchParams = useSearchParams()
  const name = searchParams.get("name") || ""
  const email = searchParams.get("email") || ""
  const quizAnswersParam = searchParams.get("quizAnswers")
  const quizAnswers = quizAnswersParam ? JSON.parse(decodeURIComponent(quizAnswersParam)) : null

  return (
    <main className={styles.page}>
      <div className={`${styles.container} !max-w-4xl`}>
        <button
          onClick={() => window.history.back()}
          type="button"
          className={styles.backButton}
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar
        </button>
        <div className="flex flex-col items-center">
          <PaymentOptions initialName={name} initialEmail={email} quizAnswers={quizAnswers} />
        </div>
      </div>
    </main>
  )
}
