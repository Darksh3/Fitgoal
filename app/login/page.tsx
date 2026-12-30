import type { Metadata } from "next"
import AuthPage from "../auth/auth-form"

export const metadata: Metadata = {
  title: "Entrar no FitGoal",
  description: "Acesse sua conta FitGoal.",
  alternates: {canonical:"https://fitgoal.com.br/login"},
  robots: {index:false,follow:true},
}
export default function LoginPage(){return <AuthPage/>}
