"use client"

import HalLoader from "@/components/hal-loader"
import type React from "react"
import { useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react"
import styles from "../dashboard/premium-pages.module.css"
import login from "./premium-auth.module.css"
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail } from "firebase/auth"
import { auth } from "@/lib/firebaseClient"
import { useRouter } from "next/navigation"
import { SUPPORT_CHAT } from "@/lib/fitgoal-contact"
import { pendingActivationDestination } from "@/lib/trial-journey"
import { toast } from "@/components/ui/use-toast"
import { db, doc, getDoc, setDoc } from "@/lib/firebaseClient" // Import Firebase Firestore

export default function AuthPage() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loginError, setLoginError] = useState("")
  const [signupError, setSignupError] = useState("")
  const router = useRouter()

  const getErrorMessage = (errorCode: string): string => {
    switch (errorCode) {
      case "auth/user-not-found":
        return "Nenhuma conta encontrada com este email. Verifique o email digitado ou crie uma nova conta."
      case "auth/wrong-password":
        return "Senha incorreta. Verifique se digitou corretamente."
      case "auth/invalid-email":
        return "Email inválido. Verifique o formato do email."
      case "auth/email-already-in-use":
        return "Já existe uma conta com este email. Tente fazer login ou use outro email."
      case "auth/weak-password":
        return "Senha muito fraca. Use pelo menos 6 caracteres."
      case "auth/too-many-requests":
        return "Muitas tentativas de login. Tente novamente mais tarde."
      case "auth/operation-not-allowed":
        return "Login com email e senha não está habilitado."
      default:
        return "Erro ao autenticar. Tente novamente."
    }
  }

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginError("")
    if (!auth || !db) { setLoginError("Conexão indisponível. Tente novamente."); return }
    setLoading(true)
    try {
      const {user: signedIn} = await signInWithEmailAndPassword(auth, email, password)
      // A login after the verification email is not the same as a trial activation.
      // Only read this account's saved record; never attach a different lead by email.
      const profile = await getDoc(doc(db, "users", signedIn.uid))
      if (auth.currentUser?.uid !== signedIn.uid) return
      const continueTrial = new URLSearchParams(window.location.search).get("next") === "trial"
      const destination = pendingActivationDestination(profile.exists()?profile.data():null,continueTrial) ?? "/dashboard"
      toast({
        title: "Sucesso!",
        description: "Login realizado com sucesso.",
      })
      router.push(destination)
    } catch (error: any) {
      const errorCode = error.code || "unknown"
      const errorMessage = getErrorMessage(errorCode)
      setLoginError(errorMessage)
      console.error("[v0] Login error:", errorCode, error.message)
    } finally {
      setLoading(false)
    }
  }

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault()
    setSignupError("")
    if (password !== confirmPassword) {
      setSignupError("As senhas não coincidem.")
      return
    }
    setLoading(true)
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password)
      const userId = userCredential.user.uid

      try {
        const leadsDocRef = doc(db, "leads", userId)
        const leadsDoc = await getDoc(leadsDocRef)

        if (leadsDoc.exists()) {
          const leadData = leadsDoc.data()
          console.log("[v0] Lead data found, copying to user:", userId)

          // Copiar todos os dados do lead para o documento do usuário
          const userDocRef = doc(db, "users", userId)
          await setDoc(
            userDocRef,
            {
              email: email,
              createdAt: new Date().toISOString(),
              lastLogin: new Date().toISOString(),
              // Copiar dados do quiz
              quizData: leadData.quizData || leadData,
              quizAnswers: leadData.quizData || leadData,
              // Copiar dados pessoais
              currentWeight: leadData.currentWeight,
              goalWeight: leadData.goalWeight,
              height: leadData.height,
              age: leadData.age,
              gender: leadData.gender,
              bodyType: leadData.bodyType,
              goal: leadData.goal,
              experience: leadData.experience,
              trainingDaysPerWeek: leadData.trainingDaysPerWeek,
              workoutTime: leadData.workoutTime,
              equipment: leadData.equipment,
              diet: leadData.diet || leadData.dietPreferences,
              allergies: leadData.allergies,
              allergyDetails: leadData.allergyDetails,
              // Copiar planos se existirem
              ...(leadData.dietPlan && { dietPlan: leadData.dietPlan }),
              ...(leadData.workoutPlan && { workoutPlan: leadData.workoutPlan }),
            },
            { merge: true },
          )

          console.log("[v0] Lead data copied to user successfully")
        } else {
          console.log("[v0] No lead data found for user:", userId)
          // Criar documento básico do usuário
          const userDocRef = doc(db, "users", userId)
          await setDoc(userDocRef, {
            email: email,
            createdAt: new Date().toISOString(),
            lastLogin: new Date().toISOString(),
          })
        }
      } catch (error) {
        console.error("[v0] Error copying lead data:", error)
        // Não falhar o cadastro se houver erro na cópia dos dados
      }

      toast({
        title: "Sucesso!",
        description: "Conta criada com sucesso.",
      })
      router.push("/quiz")
    } catch (error: any) {
      const errorCode = error.code || "unknown"
      const errorMessage = getErrorMessage(errorCode)
      setSignupError(errorMessage)
      console.error("[v0] Signup error:", errorCode, error.message)
    } finally {
      setLoading(false)
    }
  }

  const handlePasswordResetRequest = async () => {
    if (!email) {
      toast({
        title: "Erro",
        description: "Por favor, digite seu e-mail para redefinir a senha.",
        variant: "destructive",
      })
      return
    }
    setLoading(true)
    try {
      const actionCodeSettings = {
        url: `${window.location.origin}/login`,
        handleCodeInApp: true,
      }

      await sendPasswordResetEmail(auth, email, actionCodeSettings)
      toast({
        title: "E-mail enviado",
        description: "Verifique sua caixa de entrada para redefinir sua senha.",
      })
    } catch (error: any) {
      console.error("Password reset error:", error)
      let errorMessage = "Erro ao enviar e-mail de redefinição."

      if (error.code === "auth/user-not-found") {
        errorMessage = "Usuário não encontrado. Verifique se o e-mail está correto ou crie uma conta."
      } else if (error.code === "auth/invalid-email") {
        errorMessage = "E-mail inválido. Verifique o formato do e-mail."
      } else if (error.code === "auth/too-many-requests") {
        errorMessage = "Muitas tentativas. Tente novamente mais tarde."
      }

      toast({
        title: "Erro ao enviar e-mail de redefinição",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className={`${styles.page} ${login.shell}`}>
      <div className={login.layout}>
        <section className={login.formPanel}>
          <a href="/" className={login.brand} aria-label="FitGoal — página inicial">
            <img src="/brand/logo-black.svg" className={login.logoLight} alt="FitGoal" />
            <img src="/brand/logo-primary.svg" className={login.logoDark} alt="FitGoal" />
          </a>
          <div className={login.formInner}>
            <div className={login.heading}>
              <h1>Bem-vindo de volta.</h1>
              <p>Acesse seus planos e acompanhe sua evolução.</p>
            </div>
            <Tabs defaultValue="login" className="w-full">
              <TabsContent value="login" className={login.tabContent}>
                <form onSubmit={handleSignIn} className={login.form}>
                  <div className={login.fieldGroup}>
                    <Label htmlFor="email-login" className={login.label}>E-mail</Label>
                    <div className={login.inputWrap}>
                      <Mail size={19} className={login.leadingIcon} aria-hidden="true" />
                      <Input
                        id="email-login" type="email" autoComplete="email" placeholder="seu@email.com"
                        value={email} onChange={(e) => setEmail(e.target.value)}
                        className={`${styles.field} ${login.input}`} required disabled={loading}
                      />
                    </div>
                  </div>
                  <div className={login.fieldGroup}>
                    <Label htmlFor="password-login" className={login.label}>Senha</Label>
                    <div className={login.inputWrap}>
                      <LockKeyhole size={19} className={login.leadingIcon} aria-hidden="true" />
                      <Input
                        id="password-login" type={showPassword ? "text" : "password"} autoComplete="current-password"
                        placeholder="Digite sua senha" value={password} onChange={(e) => setPassword(e.target.value)}
                        className={`${styles.field} ${login.input} ${login.passwordInput}`} required disabled={loading}
                      />
                      <button type="button" className={login.passwordToggle} onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} aria-pressed={showPassword} disabled={loading}>
                        {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
                      </button>
                    </div>
                  </div>
                  {loginError && <div className={styles.danger} role="alert">{loginError}</div>}
                  <button type="button" onClick={handlePasswordResetRequest} className={login.forgot} disabled={loading}>Esqueceu a senha?</button>
                  <button type="submit" className={`${styles.primaryButton} ${login.submit}`} disabled={loading}>
                    {loading ? <>Aguarde… <HalLoader size={17} tone="current" className={login.spinner} /></> : <>Entrar <ArrowRight size={19} aria-hidden="true" /></>}
                  </button>
                </form>
              </TabsContent>
              {/* Legacy signup content remains available to the tab component; the public
                  create-account CTA intentionally follows the existing quiz journey. */}
              <TabsContent value="signup" className={login.tabContent}>
                <form onSubmit={handleSignUp} className={login.form}>
                  <div className={login.fieldGroup}>
                    <Label htmlFor="email-signup" className={login.label}>E-mail</Label>
                    <Input id="email-signup" type="email" autoComplete="email" placeholder="seu@email.com" value={email}
                      onChange={(e) => setEmail(e.target.value)} className={styles.field} required disabled={loading} />
                  </div>
                  <div className={login.fieldGroup}>
                    <Label htmlFor="password-signup" className={login.label}>Senha</Label>
                    <Input id="password-signup" type="password" autoComplete="new-password" value={password}
                      onChange={(e) => setPassword(e.target.value)} className={styles.field} required disabled={loading} />
                  </div>
                  <div className={login.fieldGroup}>
                    <Label htmlFor="confirm-password-signup" className={login.label}>Confirmar senha</Label>
                    <Input id="confirm-password-signup" type="password" autoComplete="new-password" value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)} className={styles.field} required disabled={loading} />
                  </div>
                  {signupError && <div className={styles.danger} role="alert">{signupError}</div>}
                  <button type="submit" className={`${styles.primaryButton} ${login.submit}`} disabled={loading}>
                    {loading ? "Cadastrando…" : "Cadastrar"}
                  </button>
                </form>
              </TabsContent>
            </Tabs>
            <div className={login.createAccount}>
              <span>Ainda não tem uma conta?</span>
              <button type="button" onClick={() => router.push("/quiz")} className={`${styles.secondaryButton} ${login.createButton}`}>
                Criar minha conta <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
          <footer className={login.footer}><a href="/">Voltar ao site</a><a href={SUPPORT_CHAT} target="_blank" rel="noopener noreferrer">Preciso de ajuda</a><a href="/politica-privacidade">Privacidade</a></footer>
        </section>
        <aside className={login.visual} aria-hidden="true">
          <div className={login.visualImage} />
          <div className={login.visualCaption}>
            <span className={login.visualLine} />
            <p>Seu plano.<br />Sua evolução.</p>
          </div>
        </aside>
      </div>
    </main>
  )
}
