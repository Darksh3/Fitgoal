"use client"

import { useId, useState } from "react"
import { CalendarDays, CheckCircle, ChevronRight, Dumbbell, Camera, Target, Utensils } from "lucide-react"
import { weightGoalChart, goalCurveSvg, goalPlanningScenario, goalDirection, trainingEquipmentLabel, workoutTimeLabel } from "@/lib/onboarding-journey"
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

export function GoalJourney({ current, target, direction, age, height, experience, weightUnit }: { current: unknown; target: unknown; direction: string; age?: unknown; height?: unknown; experience?: unknown; weightUnit?: unknown }) {
  const chart = weightGoalChart(current, target)
  const [startDate] = useState(() => new Date())
  const estimate = goalPlanningScenario({ current, target, direction, age, height, experience, weightUnit }, startDate)
  const artwork = goalCurveSvg(current, target, estimate?.kind === "weight" ? estimate.date : undefined)
  return <div className={styles.journeyCard}>
    <div className={styles.journeyHeading}><div><span className={styles.kicker}>Seu ponto de partida</span><h3>{direction}</h3></div><Target size={23} aria-hidden="true"/></div>
    {chart && <>
      <div className={styles.chartMetrics}><div><span>Peso informado</span><strong>{kg(chart.start)}</strong></div><ChevronRight aria-hidden="true" size={20}/><div><span>Meta informada</span><strong>{kg(chart.goal)}</strong></div></div>
      {artwork && <div className={styles.curvePanel}>
        <div className={styles.curveCaption}>Direção do objetivo <span>Ilustração</span></div>
        <img className={styles.chart} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(artwork)}`} alt={`Peso informado: ${kg(chart.start)}. Meta: ${kg(chart.goal)}. Curva ilustrativa; a data, quando presente, representa um cenário de planejamento.`} />
      </div>}
      <div className={styles.chartLegend}><span><i/> Ponto de partida</span><span><i/> Meta informada</span></div>
    </>}
    <div className={styles.reviewDate}><CalendarDays size={21} aria-hidden="true"/><div><span>{estimate?.kind === "weight" ? "Estimativa inicial para se aproximar da meta" : "Horizonte inicial de evolução"}</span><strong>{estimate?.label || "A definir com sua evolução"}</strong></div></div>
    <p className={styles.note}>{estimate?.kind === "recomposition" ? "Na recomposição, a balança não revela sozinha os ganhos de músculo e mudanças de gordura. A data indica o horizonte de avaliação, não a chegada a um peso específico. " : estimate ? "Cenário de planejamento, condicionado à evolução individual e à regularidade; não representa garantia de atingir a meta. " : "O prazo será avaliado com dados de evolução suficientes. "}Acompanharemos desempenho, medidas e registros para reavaliar a estratégia.</p>
  </div>
}

export function ProfileCheckpoint({ goals, current, target, age, height, experience, weightUnit }: { goals: string[]; current: unknown; target: unknown; age?: unknown; height?: unknown; experience?: unknown; weightUnit?: unknown }) {
  return <div className={styles.checkpoint}>
    <FitGoalOrb compact/>
    <div className={styles.center}><h2>Seu perfil está ganhando forma.</h2><p>Suas respostas nos dão o ponto de partida. Vamos adaptar o plano aos seus objetivos, sem tratar sua meta como uma promessa de resultado.</p></div>
    <GoalJourney current={current} target={target} direction={goalDirection(goals)} age={age} height={height} experience={experience} weightUnit={weightUnit}/>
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
