"use client"

import Link from "next/link"
import { useFitGoalInstall } from "@/components/fitgoal-install-provider"
import { ArrowLeft, Check, Download, Smartphone, Share, MoreVertical } from "lucide-react"
import styles from "./install.module.css"

export default function InstallPage() {
  const { installed, canPrompt, install } = useFitGoalInstall()
  return (
    <main className={styles.page}>
      <div className={styles.frame}>
        <Link href="/dashboard" className={styles.back}><ArrowLeft size={18} /> Voltar ao FitGoal</Link>
        <div className={styles.hero}>
          <img src="/brand/app-icon-192.png" width={92} height={92} alt="FitGoal" className={styles.icon}/>
          <h1>FitGoal no seu celular.</h1>
          <p>Abra seu treino, sua alimentação e sua evolução direto da tela inicial.</p>
          {installed ? <div className={styles.installed}><Check size={20} /> Aplicativo instalado neste navegador</div> :
            canPrompt ? <button onClick={() => void install()} className={styles.action}><Download size={19}/> Instalar FitGoal</button> :
              <div className={styles.notice}><Smartphone size={19}/> Siga os passos abaixo para instalar.</div>}
        </div>
        {!installed && <section className={styles.instructions} aria-label="Instruções de instalação">
          <article><div className={styles.stepIcon}><MoreVertical size={23}/></div><div><h2>Android · Chrome</h2><p>Abra o menu do navegador, selecione “Instalar aplicativo” ou “Adicionar à tela inicial” e confirme.</p></div></article>
          <article><div className={styles.stepIcon}><Share size={21}/></div><div><h2>iPhone · Safari</h2><p>Toque em Compartilhar, escolha “Adicionar à Tela de Início” e confirme.</p></div></article>
          <p className={styles.hint}>Se estiver em um navegador interno de outro aplicativo, abra o FitGoal no Chrome ou Safari.</p>
        </section>}
        <p className={styles.footer}>Sem precisar das lojas de aplicativos. É necessário estar conectado à internet para utilizar os recursos do FitGoal.</p>
      </div>
    </main>
  )
}
