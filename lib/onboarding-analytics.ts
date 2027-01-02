/** Stable question IDs; only actually rendered screens are tracked in this flow. */
export const PREMIUM_FLOW_VERSION = "premium-v1" as const
export const PREMIUM_STEP_IDS = [1,2,3,4,5,6,7,8,9,10,11,15,16,19,20,21,22,23,24,25,26,27,28,30] as const
export const PREMIUM_STEP_LABELS: Record<number, string> = {
  1:"Perfil", 2:"Tipo corporal", 3:"Objetivos", 4:"Variação de peso",
  5:"Referência corporal", 6:"Áreas de foco", 7:"Tipo de alimentação",
  8:"Doces", 9:"Álcool", 10:"Hidratação", 11:"Idade e medidas",
  15:"Experiência", 16:"Preferências de movimento", 19:"Experiências anteriores",
  20:"Objetivos adicionais", 21:"Equipamentos", 22:"Tempo disponível",
  23:"Dias de treino", 24:"Preferências alimentares", 25:"Restrições",
  26:"Detalhes das restrições", 27:"Suplementos", 28:"Contato", 30:"Revisão e conclusão",
}
const oneOf = (value: unknown, choices: readonly string[]) =>
  typeof value === "string" && choices.includes(value) ? value : undefined

/** Store a minimal, enum-validated marketing profile only after submission. No free text. */
export function premiumProfileAnswers(input: unknown): Record<string, string> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {}
  const p = input as Record<string, unknown>
  const out: Record<string, string> = {}
  const assign = (id: number, value?: string) => { if (value) out[String(id)] = value }
  assign(1, oneOf(p.gender, ["homem","mulher"]))
  assign(2, oneOf(p.bodyType, ["ectomorfo","mesomorfo","endomorfo"]))
  const allowedGoals = ["perder-peso","ganhar-massa","melhorar-saude","aumentar-resistencia"]
  const goals = Array.isArray(p.goal) ? p.goal : [p.goal]
  const validGoals = allowedGoals.filter(g => goals.includes(g))
  assign(3, validGoals.join(", "))
  assign(11, oneOf(p.ageBand, ["18–24","25–34","35–44","45–54","55+","18-24","25-34","35-44","45-54"]))
  assign(15, oneOf(p.experience, ["beginner","intermediate","advanced","iniciante","intermediario","avancado"]))
  assign(22, oneOf(p.workoutTime, ["15-30","30-45","45-60","60+"]))
  const days = typeof p.trainingDays === "number" || typeof p.trainingDays === "string" ? String(p.trainingDays) : ""
  assign(23, oneOf(days, ["1","2","3","4","5","6","7"]))
  return out
}

/** Derive aggregate categories from the persisted profile rather than trusting client values. */
export function storedQuizProfileAnswers(value: unknown): Record<string,string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const q = value as Record<string, unknown>
  const age = typeof q.age === "number" || typeof q.age === "string" ? Number(q.age) : NaN
  const ageBand = Number.isFinite(age) && age >= 18
    ? age < 25 ? "18–24" : age < 35 ? "25–34" : age < 45 ? "35–44" : age < 55 ? "45–54" : "55+"
    : undefined
  return premiumProfileAnswers({
    gender:q.gender, bodyType:q.bodyType, goal:q.goal, ageBand,
    experience:q.strengthTraining || q.experience, trainingDays:q.trainingDays || q.trainingDaysPerWeek,
    workoutTime:q.workoutTime,
  })
}

type Session = {
  flowVersion?: unknown
  completed?: unknown
  stepTimestamps?: Record<string, unknown>
  updatedAt?: unknown
  createdAt?: unknown
  lastStep?: unknown
}
export const QUIZ_IDLE_MS = 30 * 60 * 1000
const round1 = (n: number) => Math.round(n * 10) / 10

/** Cohort-specific funnel: conditional/grouped screens do not generate fictional views or drops. */
export function calculateOnboardingFunnel(allSessions: Session[], flow: "premium-v1" | "legacy", now = Date.now()) {
  const premium = flow === PREMIUM_FLOW_VERSION
  const ids: readonly number[] = premium ? PREMIUM_STEP_IDS : Array.from({length:30}, (_,i)=>i+1)
  const sessions = allSessions.filter(s => premium ? s.flowVersion === PREMIUM_FLOW_VERSION : !s.flowVersion || s.flowVersion === "legacy")
  const rows = sessions.map(s => {
    const timestamps = s.stepTimestamps || {}
    const visited = ids.filter(id => typeof timestamps[String(id)] === "number" && Number.isFinite(timestamps[String(id)]))
    const lastTime = Math.max(
      typeof s.updatedAt === "string" ? Date.parse(s.updatedAt) || 0 : 0,
      ...visited.map(id => Number(timestamps[String(id)])), 0
    )
    const furthest = visited[visited.length - 1]
    return {s, timestamps, visited, furthest, active: s.completed !== true && lastTime > now - QUIZ_IDLE_MS}
  })
  const totalStarted = sessions.length
  const totalCompleted = sessions.filter(s => s.completed === true).length
  const activeSessions = rows.filter(r => r.active).length
  const steps = ids.map(step => {
    const reached = rows.filter(r => r.visited.includes(step))
    const dropped = reached.filter(r => r.furthest === step && r.s.completed !== true && !r.active)
    const timeDiffs = reached.flatMap(r => {
      const next = r.visited.find(id => id > step)
      if (!next) return []
      const diff = Number(r.timestamps[String(next)]) - Number(r.timestamps[String(step)])
      return diff > 0 && diff < 300000 ? [diff] : []
    })
    const avgTimeMs = timeDiffs.length ? Math.round(timeDiffs.reduce((a,b)=>a+b,0)/timeDiffs.length) : 0
    return { step, label:premium ? PREMIUM_STEP_LABELS[step] : undefined, reached: reached.length, dropped:dropped.length,
      dropRate: reached.length ? round1(dropped.length / reached.length * 100) : 0, avgTimeMs, avgTimeSec:Math.round(avgTimeMs/1000) }
  })
  const observedSteps = steps.filter(s=>s.reached > 0)
  return {summary:{totalStarted,totalCompleted,activeSessions,
    completionRate:totalStarted ? round1(totalCompleted/totalStarted*100) : 0,
    avgDropRate:observedSteps.length ? round1(observedSteps.reduce((a,s)=>a+s.dropRate,0)/observedSteps.length) : 0,
    flowVersion:flow}, steps}
}

/** Separate schema for actually visible screens, preserving canonical funnel history. */
export const PREMIUM_SCREEN_VERSION = 'premium-screens-v1' as const
const screen = (id:string,canonicalStep:number,label:string)=>({id,canonicalStep,label})
export const PREMIUM_ACTUAL_SCREENS = [
  ...PREMIUM_STEP_IDS.slice(0,10).map(step=>screen(`q${step}`,step,PREMIUM_STEP_LABELS[step])),
  screen('q11-age',11,'Idade'),screen('q11-height',11,'Altura'),screen('q11-weights',11,'Pesos atual e meta'),screen('checkpoint-11',11,'Resumo do perfil'),
  ...[15,16,19,20,21,22,23].map(step=>screen(`q${step}`,step,PREMIUM_STEP_LABELS[step])),screen('checkpoint-23',23,'Resumo da rotina'),
  ...[24,25,26,27,28].map(step=>screen(`q${step}`,step,PREMIUM_STEP_LABELS[step])),screen('q30-paper',30,'Ficha visual'),screen('q30-review',30,'Revisão final'),
] as const
export const screenDefinition = (id:unknown)=>typeof id==='string'?PREMIUM_ACTUAL_SCREENS.find(s=>s.id===id):undefined
export function actualQuizScreen(step:number,measurePart:string,checkpoint:number|null,showPaper:boolean){
  const id=checkpoint===11||checkpoint===23?`checkpoint-${checkpoint}`:step===11?`q11-${measurePart}`:step===30?showPaper?'q30-paper':'q30-review':`q${step}`
  const definition=screenDefinition(id);return definition?.canonicalStep===step?definition:undefined
}
type ActualSession=Session&{screenVersion?:unknown;screenTimestamps?:Record<string,unknown>;lastScreen?:unknown;lastScreenSequence?:unknown;screenUpdatedAt?:unknown;trainingWeekdays?:unknown;answers?:Record<string,unknown>}
export function calculateActualScreenFunnel(all:ActualSession[],now=Date.now()){
  const sessions=all.filter(s=>s.flowVersion===PREMIUM_FLOW_VERSION&&s.screenVersion===PREMIUM_SCREEN_VERSION).map(s=>{
    const visited=PREMIUM_ACTUAL_SCREENS.filter(d=>typeof s.screenTimestamps?.[d.id]==='number'&&Number.isFinite(s.screenTimestamps[d.id])).map(d=>d.id)
    const time=typeof s.screenUpdatedAt==='string'?Date.parse(s.screenUpdatedAt):NaN
    const last=visited.includes(String(s.lastScreen))?String(s.lastScreen):undefined
    return {s,visited,last,time,active:s.completed!==true&&Number.isFinite(time)&&time>now-QUIZ_IDLE_MS}
  }).filter(s=>s.visited.length)
  const screens=PREMIUM_ACTUAL_SCREENS.map(d=>{
    const reached=sessions.filter(s=>s.visited.includes(d.id)).length
    const dropped=sessions.filter(s=>s.last===d.id&&s.s.completed!==true&&Number.isFinite(s.time)&&s.time<=now-QUIZ_IDLE_MS).length
    return {screenId:d.id,canonicalStep:d.canonicalStep,label:d.label,reached,dropped,dropRate:reached?round1(dropped/reached*100):0}
  })
  return {trackedSessions:sessions.length,totalCompleted:sessions.filter(s=>s.s.completed===true).length,activeSessions:sessions.filter(s=>s.active).length,screens}
}
const weekLabels=['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo']
export function quizWeekdayBreakdown(all:ActualSession[]){
  const completed=all.filter(s=>s.flowVersion===PREMIUM_FLOW_VERSION&&s.completed===true)
  const eligible=completed.filter(s=>Array.isArray(s.trainingWeekdays)&&s.trainingWeekdays.length>=1&&s.trainingWeekdays.length<=7&&new Set(s.trainingWeekdays).size===s.trainingWeekdays.length&&s.trainingWeekdays.every(d=>typeof d==='number'&&Number.isInteger(d)&&d>=0&&d<=6)&&String(s.answers?.['23'])===String(s.trainingWeekdays.length))
  return {answeredSessions:eligible.length,totalCompleted:completed.length,days:weekLabels.map((label,day)=>{const count=eligible.filter(s=>(s.trainingWeekdays as number[]).includes(day)).length;return {day,label,count,percentage:eligible.length?round1(count/eligible.length*100):0}})}
}

/** Attribution already observed by the site's pixel tracker. Never retain URLs,
 * raw click IDs, contact information, arbitrary query strings or free text. */
export function safeQuizAttribution(input:unknown):Record<string,string>{
  if(!input||typeof input!=='object'||Array.isArray(input))return {}
  const out:Record<string,string>={}
  for(const key of ['utm_source','utm_medium','utm_campaign']){
    const raw=(input as Record<string,unknown>)[key]
    if(typeof raw!=='string')continue
    const value=raw.trim()
    if(/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,79}$/.test(value)&&!/(?:\d[ ._-]?){10,}/.test(value)&&!/^www\.|https?/i.test(value))out[key]=value
  }
  return out
}

/** Even historical aggregate rows are restricted to the exact approved enums. */
export function sanitizedStoredPremiumAnswers(input:unknown):Record<string,string>{
  if(!input||typeof input!=='object'||Array.isArray(input))return {}
  const a=input as Record<string,unknown>
  const goal=typeof a['3']==='string'?a['3'].split(',').map(s=>s.trim()):[]
  return premiumProfileAnswers({gender:a['1'],bodyType:a['2'],goal,ageBand:a['11'],experience:a['15'],workoutTime:a['22'],trainingDays:a['23']})
}
