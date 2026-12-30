import type { Metadata, Viewport } from "next"
import LandingPremium from "./landing-premium"

export const metadata: Metadata = {
  title: "FitGoal — Sua rotina, seu treino, seu plano.",
  description: "Crie uma rotina de treino e alimentação personalizada com o FitGoal. Responda ao quiz, acompanhe sua evolução e adapte seu plano ao seu dia a dia.",
  alternates: { canonical: "https://fitgoal.com.br" },
  openGraph: {
    title: "FitGoal — Sua rotina, seu plano.",
    description: "Treino, alimentação e acompanhamento em um só lugar, personalizados para a sua rotina.",
    url: "https://fitgoal.com.br",
    siteName: "FitGoal",
    locale: "pt_BR",
    type: "website",
  },
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, userScalable: true }

export default function Home() {
  return <LandingPremium />
}
