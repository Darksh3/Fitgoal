import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft, ArrowUpRight, FileText, ShieldCheck, Wallet, ReceiptText, MessageCircle, Mail } from "lucide-react"
import { BUSINESS_LEGAL_NAME, BUSINESS_CNPJ, SUPPORT_EMAIL, SUPPORT_MAILTO, SUPPORT_PHONE, SUPPORT_CHAT } from "@/lib/fitgoal-contact"
import s from "./fitgoal-legal.module.css"

const pages=[
  {key:"privacidade",href:"/politica-privacidade",label:"Privacidade",icon:ShieldCheck},
  {key:"termos",href:"/termos-condicoes",label:"Termos e condições",icon:FileText},
  {key:"assinatura",href:"/politica-assinatura",label:"Política de assinatura",icon:Wallet},
  {key:"reembolso",href:"/politica-reembolso",label:"Reembolso",icon:ReceiptText},
] as const
type PageKey=typeof pages[number]["key"]
export type LegalSection={id:string;title:string;body:ReactNode}
export function LegalPage({active,title,description,summary,sections}:{active:PageKey;title:string;description:string;summary:ReactNode;sections:LegalSection[]}){
  return <main className={s.page}>
    <header className={s.header}><div className={s.navbar}><Link href="/" className={s.brand} aria-label="FitGoal — início"><img src="/brand/logo-primary.svg" alt="FitGoal" width={156} height={40} style={{maxWidth:"100%",height:"auto"}} /></Link><Link href="/" className={s.back}><ArrowLeft size={16}/> Voltar ao site</Link></div></header>
    <div className={s.container}>
      <div className={s.hero}><div className={s.heroCopy}><p className={s.eyebrow}>Documentos do FitGoal</p><h1>{title}</h1><p className={s.description}>{description}</p><p className={s.date}>Atualizado em 30 de dezembro de 2026</p></div><div className={s.heroIcon}><ShieldCheck size={42} strokeWidth={1.4}/></div></div>
      <div className={s.layout}>
        <aside className={s.aside}>
          <nav aria-label="Documentos legais" className={s.nav}><p>Documentos</p>{pages.map(({key,href,label,icon:Icon})=><Link href={href} key={key} aria-current={key===active?"page":undefined} className={key===active?s.active:""}><Icon size={17}/>{label}{key===active&&<span className={s.dot}/>}</Link>)}</nav>
          <nav aria-label="Nesta página" className={s.toc}><p>Nesta página</p>{sections.map(sec=><a href={"#"+sec.id} key={sec.id}>{sec.title}</a>)}</nav>
        </aside>
        <article className={s.article}><div className={s.summary}><ShieldCheck size={22} aria-hidden="true"/><div><h2>Em resumo</h2>{summary}</div></div>
          {sections.map(sec=><section key={sec.id} id={sec.id} className={s.section}><h2>{sec.title}</h2><div className={s.body}>{sec.body}</div></section>)}
          <section className={s.contact}><div><h2>Precisa de ajuda?</h2><p>Nosso suporte é o canal para dúvidas, solicitações e esclarecimentos.</p></div><div className={s.actions}><a href={SUPPORT_CHAT} target="_blank" rel="noopener noreferrer"><MessageCircle size={18}/> WhatsApp <ArrowUpRight size={15}/></a><a href={SUPPORT_MAILTO}><Mail size={18}/> E-mail <ArrowUpRight size={15}/></a></div><p className={s.supportDetails}>{SUPPORT_PHONE} · {SUPPORT_EMAIL}</p></section>
        </article>
      </div>
      <footer className={s.footer}><div><strong>FitGoal</strong><p>{BUSINESS_LEGAL_NAME} · CNPJ {BUSINESS_CNPJ}</p><p>Avenida Paulista, 1636, Conj. 04, Pavm. 015, Bela Vista, São Paulo – SP, CEP 01310-200.</p></div><Link href="/login">Acessar minha conta <ArrowUpRight size={16}/></Link></footer>
    </div>
  </main>
}
