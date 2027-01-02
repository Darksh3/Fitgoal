"use client"
import HalLoader from "@/components/hal-loader"
import { useEffect, useState } from "react"
import { EmailAuthProvider, createUserWithEmailAndPassword, linkWithCredential, signInWithEmailAndPassword, type User } from "firebase/auth"
import { sendFitGoalVerification } from "@/lib/send-verification-client"
import { Mail, ShieldCheck } from "lucide-react"
import { auth } from "@/lib/firebaseClient"
import { Input } from "@/components/ui/input"
import styles from "../premium-activation.module.css"

export function CheckoutIdentity({ user, initialEmail, onVerified }: { user:User|null; initialEmail:string; onVerified:(uid:string,email:string)=>void }) {
  const [email,setEmail]=useState(initialEmail)
  const [password,setPassword]=useState("")
  const [mode,setMode]=useState<"create"|"login">("create")
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState("")
  const [error,setError]=useState("")
  const [current,setCurrent]=useState<User|null>(user)
  const [cooldown,setCooldown]=useState(0)
  useEffect(()=>{setCurrent(user);if(user?.email)setEmail(user.email);else if(initialEmail)setEmail(initialEmail)},[user?.uid,user?.email,initialEmail])
  useEffect(()=>{if(!cooldown)return;const t=setTimeout(()=>setCooldown(v=>Math.max(0,v-1)),1000);return()=>clearTimeout(t)},[cooldown])

  async function verifyCurrent() {
    const account=auth?.currentUser
    if(!account || account.isAnonymous)return
    setBusy(true);setError("")
    try {
      await account.reload()
      if(auth?.currentUser?.uid!==account.uid)throw new Error("Sessão alterada.")
      await account.getIdToken(true)
      setCurrent(account)
      if(account.emailVerified&&account.email)onVerified(account.uid,account.email)
      else setNotice("Ainda não encontramos a confirmação. Confira sua caixa de entrada e o spam.")
    } catch {setError("Não foi possível verificar o e-mail. Tente novamente.")}
    finally {setBusy(false)}
  }
  async function sendVerification(account:User) {
    await sendFitGoalVerification(account)
    setCooldown(60)
    setNotice("Enviamos um link de confirmação. Abra-o no seu e-mail e volte para continuar.")
  }
  async function submit(e:React.FormEvent) {
    e.preventDefault()
    if(!auth||busy)return
    setBusy(true);setNotice("");setError("")
    try {
      const address=email.trim().toLowerCase()
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)||password.length<(mode==="create"?8:1)) {
        setError("Informe um e-mail válido e sua senha (nova senha: pelo menos 8 caracteres).");return
      }
      const before=auth.currentUser
      const result=mode==="login"?await signInWithEmailAndPassword(auth,address,password):
        before?.isAnonymous?await linkWithCredential(before,EmailAuthProvider.credential(address,password)):
        await createUserWithEmailAndPassword(auth,address,password)
      setPassword("")
      const account=result.user
      setCurrent(account)
      if(account.emailVerified&&account.email){await account.getIdToken(true);onVerified(account.uid,account.email)}
      else {
        try{await sendVerification(account)}catch{setError("Conta conectada. Não foi possível enviar o link agora; tente reenviar.")}
      }
    }catch(err:any){
      if(err?.code==="auth/email-already-in-use"||err?.code==="auth/credential-already-in-use"){
        setMode("login");setError("Esse e-mail já tem uma conta. Entre com sua senha. As respostas de outro perfil não serão transferidas automaticamente.")
      }else if(err?.code==="auth/too-many-requests")setError("Muitas tentativas. Aguarde alguns minutos.")
      else if(mode==="login")setError("Não foi possível entrar. Confira e-mail e senha.")
      else setError("Não foi possível conectar sua conta. Confira os dados e tente novamente.")
    }finally{setBusy(false)}
  }
  if(current&&!current.isAnonymous&&current.email){
    return <section className={styles.form} aria-live="polite">
      <div className={styles.row}><Mail size={22}/><h2 className={styles.sectionTitle}>Confirme seu e-mail</h2></div>
      <p className={styles.muted}>O acesso será vinculado à sua conta: <strong className="text-white break-all">{current.email}</strong>.</p>
      {notice&&<div className={styles.notice}>{notice}</div>}
      {error&&<div role="alert" className={styles.notice}>{error}</div>}
      <button className={styles.primary} type="button" onClick={verifyCurrent} disabled={busy} aria-label={busy ? "Verificando e-mail…" : undefined}>{busy?<HalLoader size={18} tone="current" />:"Já confirmei meu e-mail"}</button>
      {!current.emailVerified&&<button className={styles.secondary} type="button" disabled={busy||cooldown>0} onClick={async()=>{const account=auth?.currentUser;if(!account||account.isAnonymous)return;setBusy(true);setError("");try{await sendVerification(account)}catch{setError("Não foi possível enviar. Tente novamente mais tarde.")}finally{setBusy(false)}}}>{cooldown>0?"Reenviar em "+cooldown+"s":"Enviar novo link de confirmação"}</button>}
    </section>
  }
  return <section className={styles.form}>
    <div className={styles.row}><ShieldCheck size={22}/><h2 className={styles.sectionTitle}>{mode==="create"?"Proteja seu acesso":"Entre na sua conta"}</h2></div>
    <p className={styles.muted}>{mode==="create"?"Crie sua senha para acessar seus planos. Se você já respondeu ao quiz nesta sessão, suas respostas ficam no mesmo perfil.":"Use a conta em que deseja receber o acesso. Não vamos transferir dados entre contas."}</p>
    <form onSubmit={submit} className="space-y-3">
      <label htmlFor="purchase-account-email" className="text-sm text-slate-300">E-mail</label>
      <Input id="purchase-account-email" className={styles.input} type="email" autoComplete="email" required value={email} disabled={busy} onChange={e=>setEmail(e.target.value)}/>
      <label htmlFor="purchase-account-password" className="text-sm text-slate-300">Senha</label>
      <Input id="purchase-account-password" className={styles.input} type="password" autoComplete={mode==="create"?"new-password":"current-password"} required minLength={mode==="create"?8:1} value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/>
      {error&&<p role="alert" className={styles.notice}>{error}</p>}
      <button type="submit" disabled={busy} className={styles.primary}>{busy?"Conectando...":mode==="create"?"Criar meu acesso":"Entrar"}</button>
    </form>
    <button type="button" className={styles.secondary} disabled={busy} onClick={()=>{setMode(mode==="create"?"login":"create");setError("");setPassword("")}}>{mode==="create"?"Já tenho uma conta":"Criar conta"}</button>
  </section>
}
