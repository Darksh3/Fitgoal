"use client"

import { useId, useState } from "react"
import { CalendarDays, CheckCircle, ChevronRight, Dumbbell, Camera, Target, Utensils } from "lucide-react"
import { weightGoalChart, planningReviewDate, goalDirection, trainingEquipmentLabel, workoutTimeLabel } from "@/lib/onboarding-journey"
import styles from "./onboarding-journey.module.css"

export function FitGoalOrb({ compact = false }: { compact?: boolean }) {
  // Original liquid-orb concept, reworked in FitGoal's palette with unique IDs.
  const id = useId().replace(/:/g, "")
  return <div className={compact ? styles.orbCompact : styles.orb} aria-hidden="true">
    <svg viewBox="0 0 220 220" className={styles.orbSvg} focusable="false">
      <defs>
        <radialGradient id={id + "core"} cx="34%" cy="26%" r="76%">
          <stop offset="0%" stopColor="#f0ffbf"/><stop offset="31%" stopColor="#c5fa54"/><stop offset="67%" stopColor="#507e37"/><stop offset="100%" stopColor="#12272a"/>
        </radialGradient>
        <radialGradient id={id + "glow"}><stop offset="0%" stopColor="#b5f23d" stopOpacity=".32"/><stop offset="100%" stopColor="#b5f23d" stopOpacity="0"/></radialGradient>
        <clipPath id={id + "clip"}><circle cx="110" cy="110" r="67"/></clipPath>
      </defs>
      <circle cx="110" cy="110" r="110" fill={`url(#${id}glow)`}/>
      <circle cx="110" cy="110" r="80" stroke="#b5f23d" strokeOpacity=".19" fill="none"/>
      <circle cx="110" cy="110" r="92" stroke="#b5f23d" strokeOpacity=".09" fill="none"/>
      <g clipPath={`url(#${id}clip)`}>
        <circle cx="110" cy="110" r="67" fill={`url(#${id}core)`}/>
        <g className={styles.orbLiquid}><path d="M30 130C65 22 133 190 194 63L205 201 21 202Z" fill="#b5f23d" opacity=".16"/><path d="M35 65C89 130 136 26 187 113L197 186 39 188Z" fill="#dfff9f" opacity=".15"/></g>
      </g>
      <g className={styles.orbit}><ellipse cx="110" cy="110" rx="88" ry="29" transform="rotate(-34 110 110)" fill="none" stroke="#ddff81" strokeOpacity=".5"/><circle cx="182" cy="62" r="3.5" fill="#e4ff93"/></g>
      <ellipse cx="110" cy="110" rx="88" ry="29" transform="rotate(34 110 110)" fill="none" stroke="#b5f23d" strokeOpacity=".25"/>
    </svg>
  </div>
}

function kg(value: number) { return value.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " kg" }

export function GoalJourney({ current, target, direction }: { current: unknown; target: unknown; direction: string }) {
  const chart = weightGoalChart(current, target)
  const [review] = useState(() => planningReviewDate())
  const id = useId().replace(/:/g, "")
  return <div className={styles.journeyCard}>
    <div className={styles.journeyHeading}><div><span className={styles.kicker}>Seu ponto de partida</span><h3>{direction}</h3></div><Target size={23} aria-hidden="true"/></div>
    {chart && <>
      <div className={styles.chartMetrics}><div><span>Peso informado</span><strong>{kg(chart.start)}</strong></div><ChevronRight aria-hidden="true" size={20}/><div><span>Meta informada</span><strong>{kg(chart.goal)}</strong></div></div>
      <svg className={styles.chart} viewBox="0 0 320 144" role="img" aria-labelledby={id + "title " + id + "desc"}>
        <title id={id + "title"}>Peso informado e meta</title>
        <desc id={id + "desc"}>{kg(chart.start)} registrado no quiz; {kg(chart.goal)} como objetivo. A linha tracejada indica a meta, não uma previsão de evolução.</desc>
        {[16,41,66,91,116].map(y=><line key={y} x1="12" x2="308" y1={y} y2={y} stroke="#2c394b" strokeWidth="1"/>)}
        <line x1="12" x2="308" y1={chart.goalY} y2={chart.goalY} stroke="#b5f23d" strokeDasharray="5 5" opacity=".75"/>
        <circle cx="28" cy={chart.startY} r="10" fill="#b5f23d" opacity=".17"/><circle cx="28" cy={chart.startY} r="5.5" fill="#f3f6fa" stroke="#0b1019" strokeWidth="2"/>
        <circle cx="292" cy={chart.goalY} r="7" fill="#b5f23d" stroke="#1b2f1a" strokeWidth="3"/>
        <text x="12" y="139" fill="#aab7c8" fontSize="10">Hoje</text>
        <text x="308" y="139" textAnchor="end" fill="#aab7c8" fontSize="10">Meta (sem prazo previsto)</text>
      </svg>
      <div className={styles.chartLegend}><span><i/> Ponto informado</span><span><i/> Meta de peso</span></div>
    </>}
    <div className={styles.reviewDate}><CalendarDays size={21} aria-hidden="true"/><div><span>Primeira revisão sugerida, se começar hoje</span><strong>{review || "Em 4 semanas"}</strong></div></div>
    <p className={styles.note}>{direction === "Recomposição corporal" || chart?.equal ? "A evolução também será acompanhada por desempenho, medidas e registros de progresso, não só pelo peso. " : ""}O gráfico apresenta a meta, não uma previsão. A data é um marco para reavaliar seu plano, não uma garantia de resultado.</p>
  </div>
}

export function ProfileCheckpoint({ goals, current, target }: { goals: string[]; current: unknown; target: unknown }) {
  return <div className={styles.checkpoint}>
    <FitGoalOrb compact/>
    <div className={styles.center}><h2>Seu perfil está ganhando forma.</h2><p>Suas respostas nos dão o ponto de partida. Vamos adaptar o plano aos seus objetivos, sem tratar sua meta como uma promessa de resultado.</p></div>
    <GoalJourney current={current} target={target} direction={goalDirection(goals)}/>
  </div>
}

export function RoutineCheckpoint({ trainingDays, workoutTime, equipment, previousProblems }: { trainingDays: string; workoutTime: string; equipment: string[]; previousProblems: string[] }) {
  const days = Number(trainingDays)
  const duration = workoutTimeLabel(workoutTime)
  const equipmentLabel = trainingEquipmentLabel(equipment)
  const hasObstacles = previousProblems.some(problem => problem !== "no-problems")
  return <div className={styles.checkpoint}>
    <FitGoalOrb compact/>
    <div className={styles.center}><h2>Um treino que cabe na sua vida.</h2><p>{hasObstacles ? "Levaremos em conta os obstáculos que você relatou, além do seu nível e da disponibilidade." : "Seu nível, seu tempo e os recursos à sua disposição orientarão seu treino."}</p></div>
    <div className={styles.chartMetrics}>
      {Number.isInteger(days) && days >= 1 && days <= 7 && <div><span>Frequência escolhida</span><strong>{days} {days === 1 ? "dia" : "dias"}</strong><small>por semana</small></div>}
      {duration && <div><span>Disponibilidade</span><strong>{duration}</strong><small>por treino principal</small></div>}
    </div>
    <div className={styles.equipment}><Dumbbell size={21} aria-hidden="true"/><div><strong>Equipamentos</strong><span>{equipmentLabel || "Suas preferências registradas"}</span></div></div>
    <p className={styles.note}>Agora vamos conhecer suas preferências alimentares para que os dois planos façam sentido juntos.</p>
  </div>
}

export function JourneyTimeline() {
  const stages = [
    { title: "Comece com seu perfil", body: "Objetivos, rotina e preferências que você acabou de informar.", Icon: Target },
    { title: "Receba sua estratégia", body: "Treino e alimentação após ativação do acesso.", Icon: Dumbbell },
    { title: "Acompanhe seu progresso", body: "Registre a evolução e envie fotos para receber feedback.", Icon: Camera },
    { title: "Adapte o plano", body: "Reavalie treino e alimentação de acordo com seus registros.", Icon: Utensils },
  ]
  return <div className={styles.timeline}>{stages.map(({ title, body, Icon }, index)=><div className={styles.stage} key={title}><div className={styles.stageIcon}><Icon size={21} aria-hidden="true"/></div><div><h3>{title}</h3><p>{body}</p>{index === 0 && <span><CheckCircle size={13} aria-hidden="true"/> Perfil registrado</span>}</div></div>)}</div>
}
