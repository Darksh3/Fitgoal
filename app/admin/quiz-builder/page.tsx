"use client"

import Link from "next/link"
import { ArrowUpRight, ChartNoAxesCombined, Layers, ListChecks, Route } from "lucide-react"
import { QUIZ_FLOW_VERSION, QUIZ_VISIBLE_STEPS, getQuizPhase } from "@/app/quiz/quiz-flow"
import { PREMIUM_ACTUAL_SCREENS, PREMIUM_STEP_LABELS } from "@/lib/onboarding-analytics"
import { AdminPage, AdminMetric, AdminNotice, adminPanel, adminPrimary, adminSecondary } from "@/components/admin/admin-ui"

const phases=Array.from(new Set(QUIZ_VISIBLE_STEPS.map(getQuizPhase)))
export default function QuizBuilderPage(){
  return <AdminPage title="Jornada do quiz" description="Consulte a estrutura que realmente está em uso no aplicativo." actions={<Link href="/admin/quiz-analytics" className={adminPrimary+" flex items-center gap-2"}><ChartNoAxesCombined className="h-4 w-4"/>Ver análise do quiz</Link>}>
    <AdminNotice tone="warning">A jornada Premium é definida no código. O editor experimental de versões ainda não está ligado ao quiz dos clientes; a edição e publicação ficam indisponíveis até que essa integração seja concluída.</AdminNotice>
    <div className="grid gap-4 sm:grid-cols-3"><AdminMetric label="Versão da jornada" value={QUIZ_FLOW_VERSION} icon={Layers}/><AdminMetric label="Telas efetivas previstas" value={PREMIUM_ACTUAL_SCREENS.length} icon={ListChecks} detail="28 se a tela de restrições for omitida; inclui resumos"/><AdminMetric label="Fases" value={phases.length} icon={Route}/></div>
    <div className={adminPanel+" p-5 sm:p-6 space-y-5"}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-white">Estrutura por fase (grupos canônicos)</h2><p className="mt-1 text-sm text-slate-400">Os identificadores são preservados para manter a continuidade da análise de conversão.</p></div><Link href="/quiz" target="_blank" rel="noopener noreferrer" className={adminSecondary+" flex gap-2 items-center"}>Abrir quiz <ArrowUpRight className="h-4 w-4"/></Link></div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {phases.map(phase=>{const steps=QUIZ_VISIBLE_STEPS.filter(id=>getQuizPhase(id)===phase);return <section key={phase} className="min-w-0 rounded-xl border border-white/[0.08] bg-white/[0.025] p-4">
          <h3 className="font-semibold text-white mb-3">{phase}</h3>
          <ol className="space-y-2">{steps.map(id=><li key={id} className="flex gap-2 items-start text-sm text-slate-300"><span className="shrink-0 mt-0.5 w-7 text-center rounded-md bg-indigo-400/10 text-indigo-200 px-1 py-0.5 text-xs font-medium tabular-nums">{id}</span><span>{PREMIUM_STEP_LABELS[id]||"Etapa "+id}{id===26&&<span className="block text-xs text-slate-400 mt-0.5">Aparece quando existem restrições alimentares.</span>}</span></li>)}</ol>
        </section>})}
      </div>
    </div>
    <div className={adminPanel+" p-5 sm:p-6 space-y-3"}><h2 className="font-semibold text-white">Telas efetivamente rastreadas</h2><p className="text-sm text-slate-400">Inclui os subpassos de medidas, checkpoints e a ficha visual; não altera a ordem das perguntas.</p><ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{PREMIUM_ACTUAL_SCREENS.map((s,i)=><li className="rounded-lg bg-white/[0.03] p-3 text-sm text-slate-300" key={s.id}><span className="text-xs text-slate-400 mr-2">{i+1}.</span>{s.label}{s.canonicalStep===26?" (condicional)":""}</li>)}</ol></div>
  </AdminPage>
}
