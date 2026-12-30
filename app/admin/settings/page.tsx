"use client"

import Link from "next/link"
import { ArrowUpRight, CreditCard, Database, Lock, MessageSquare, Zap } from "lucide-react"
import { AdminPage, adminPanel } from "@/components/admin/admin-ui"

const sections=[
  {title:"Sessão administrativa",icon:Lock,description:"Acesso por credenciais administrativas e sessão protegida. A troca de credenciais é feita pela configuração segura do projeto.",links:[{label:"Visão geral",href:"/admin"}]},
  {title:"Pagamentos e acessos",icon:CreditCard,description:"Consulte os registros de pagamentos e gerencie os períodos de acesso. Registros não substituem a conciliação do gateway.",links:[{label:"Pagamentos",href:"/admin/payments"},{label:"Trial gratuito",href:"/admin/trial"}]},
  {title:"Dados e aquisição",icon:Database,description:"Acesse os contatos, exportações e a análise de segmentos. Não há configuração de campanhas de anúncios disponível nesta tela.",links:[{label:"Leads",href:"/admin/leads"},{label:"Segmentos",href:"/admin/segments"}]},
  {title:"Conteúdo e automação",icon:Zap,description:"Consulte a jornada ativa e gerencie registros de prompts no estúdio.",links:[{label:"Prompt Studio",href:"/admin/prompt-studio"},{label:"Jornada do quiz",href:"/admin/quiz-builder"}]},
  {title:"Suporte",icon:MessageSquare,description:"Acompanhe os feedbacks enviados pelos clientes.",links:[{label:"Feedback",href:"/admin/feedback"}]},
]
export default function SettingsPage(){
  return <AdminPage title="Configurações" description="Central de acesso às ferramentas e configurações operacionais.">
    <div className="grid gap-4 xl:grid-cols-2">
      {sections.map(section=><section key={section.title} className={adminPanel+" p-5 sm:p-6"}>
        <div className="flex items-start gap-3"><div className="rounded-xl bg-indigo-400/10 p-3 text-indigo-300"><section.icon className="h-5 w-5"/></div><div><h2 className="font-semibold text-white">{section.title}</h2><p className="mt-2 text-sm leading-relaxed text-slate-400">{section.description}</p></div></div>
        <div className="mt-5 flex flex-wrap gap-2">{section.links.map(link=><Link key={link.href} href={link.href} className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-sm text-slate-200 hover:bg-white/[0.06]">{link.label}<ArrowUpRight className="h-4 w-4"/></Link>)}</div>
      </section>)}
    </div>
  </AdminPage>
}
