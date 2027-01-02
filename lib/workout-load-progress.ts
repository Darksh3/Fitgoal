/** Optional, self-reported training loads. Never modify the prescribed plan. */
export const LOAD_PROGRESS_DOC = 'load-progress-v1'
export const LOAD_MAX_EXERCISES = 64
export const LOAD_MAX_RECORDS = 80
export const LOAD_AI_LIMIT = 12
export const LOAD_MODES = {
  total: 'Carga total',
  dumbbell: 'Por halter',
  side: 'Por lado',
  machine: 'Carga indicada na máquina',
  extra: 'Carga adicional ao peso corporal',
} as const
export type LoadMode = keyof typeof LOAD_MODES
export type LoadRecord = { date: string; kg: number; mode: LoadMode; reps?: number }
export type ExerciseLoads = { key: string; name: string; records: LoadRecord[]; truncated?: boolean }
export type LoadProgress = { version: 1; enabled: boolean; exercises: ExerciseLoads[] }
const obj = (x: unknown): Record<string, unknown> => x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {}
export const emptyLoadProgress = (): LoadProgress => ({ version: 1, enabled: false, exercises: [] })
export function loadExerciseName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.normalize('NFC').replace(/\s+/g,' ').trim()
  // No URLs, emails, markup or arbitrary notes in the training history.
  return name.length > 0 && name.length <= 100 && /^[A-Za-zÀ-ÖØ-öø-ÿ0-9 ()/.,+&–—_-]+$/.test(name) && !/https?:|www\.|(?:\+55\s*)?\(?\d{2}\)?\s*\d{4,5}[- ]?\d{4}\b/i.test(name) ? name : null
}
export function loadExerciseKey(value: unknown): string | null {
  return loadExerciseName(value)?.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR') ?? null
}
/** A fixed reference convention keeps the compact UI to one editable field.
 * Preserve a customer's previous mode rather than silently redefining a load. */
export function loadModeForExercise(name:string, previous?:LoadRecord|null):LoadMode {
  if(previous)return previous.mode
  const normalized=(loadExerciseKey(name)??'').replace(/[-_]/g,' ')
  if(/\b(halter|halteres)\b/.test(normalized))return 'dumbbell'
  if(/\b(maquina|maquinas|polia|cabo|cabos|smith|peck deck|leg press|hack)\b/.test(normalized))return 'machine'
  if(/\b(peso corporal|flexao|flexoes|prancha|barra fixa|mergulho|abdominal|abdominais)\b/.test(normalized))return 'extra'
  return 'total'
}
/** Never choose a weight for a customer without their own saved history. */
export function loadDraftForDate(exercise:ExerciseLoads|undefined, today:string) {
  const history=describeLoadHistory(exercise,today)
  const current=history?.latest.date===today?history.latest:null
  const reference=history?.latest??null
  return {current,reference,value:reference?String(reference.kg).replace('.',','):''}
}
export function validLoadDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value
}
export function parseLoadInput(value: unknown, reps: unknown, mode: unknown, date: string): LoadRecord | null {
  const number = (x: unknown) => {
    if (typeof x === 'number') return x
    if (typeof x !== 'string' || !/^\d+(?:[.,]\d{1,2})?$/.test(x.trim())) return NaN
    return Number(x.trim().replace(',','.'))
  }
  const kg = number(value), r = reps === undefined || reps === null || reps === '' ? undefined : number(reps)
  if (!validLoadDate(date) || typeof mode !== 'string' || !Object.prototype.hasOwnProperty.call(LOAD_MODES, mode) ||
    !Number.isFinite(kg) || kg < 0 || kg > 1000 || (kg === 0 && mode !== 'extra') || Math.abs(kg * 100 - Math.round(kg * 100)) > 1e-7 ||
    (r !== undefined && (!Number.isInteger(r) || r < 1 || r > 500))) return null
  return { date, kg: Math.round(kg*100)/100, mode: mode as LoadMode, ...(r !== undefined ? { reps:r } : {}) }
}
export function sanitizeLoadProgress(value: unknown, today?: string): LoadProgress {
  const root = obj(value)
  if (root.version !== 1) return emptyLoadProgress()
  const exercises: ExerciseLoads[] = [], seen = new Set<string>()
  if (Array.isArray(root.exercises)) for (const raw of root.exercises.slice(0, LOAD_MAX_EXERCISES)) {
    const e = obj(raw), name = loadExerciseName(e.name), key = loadExerciseKey(name)
    if (!key || !name || e.key !== key || seen.has(key) || !Array.isArray(e.records)) continue
    seen.add(key)
    const dates = new Map<string,LoadRecord>()
    for (const rawRecord of e.records.slice(0, LOAD_MAX_RECORDS + 1)) {
      const x = obj(rawRecord)
      if (typeof x.date !== 'string' || (today && x.date > today) || typeof x.kg !== 'number' || (x.reps !== undefined && typeof x.reps !== 'number')) continue
      const record = parseLoadInput(x.kg,x.reps,x.mode,x.date)
      if (record && !dates.has(record.date)) dates.set(record.date,record)
    }
    const records = Array.from(dates.values()).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,LOAD_MAX_RECORDS)
    if (records.length) exercises.push({key,name,records,...(e.truncated === true || dates.size > LOAD_MAX_RECORDS ? {truncated:true} : {})})
  }
  return {version:1,enabled:root.enabled===true,exercises}
}
/** Idempotent per exercise and local calendar day; a repeat save edits that day's record. */
export function saveLoadRecord(state: LoadProgress, exerciseName: string, record: LoadRecord): LoadProgress | null {
  const name=loadExerciseName(exerciseName), key=loadExerciseKey(name)
  const cleaned=parseLoadInput(record.kg,record.reps,record.mode,record.date)
  if (!state.enabled || !name || !key || !cleaned) return null
  const existing=state.exercises.find(e=>e.key===key)
  if (!existing && state.exercises.length>=LOAD_MAX_EXERCISES) return null
  const records=[cleaned,...(existing?.records??[]).filter(r=>r.date!==cleaned.date)].sort((a,b)=>b.date.localeCompare(a.date))
  const updated:ExerciseLoads={key,name,records:records.slice(0,LOAD_MAX_RECORDS),...(existing?.truncated || records.length>LOAD_MAX_RECORDS?{truncated:true}:{})}
  return {...state,exercises:[updated,...state.exercises.filter(e=>e.key!==key)]}
}
export function removeLoadRecord(state:LoadProgress,key:string,date:string):LoadProgress {
  return {...state,exercises:state.exercises.map(e=>e.key===key?{...e,records:e.records.filter(r=>r.date!==date)}:e).filter(e=>e.records.length)}
}
function elapsedDays(from:string,to:string) {return Math.max(0,Math.round((Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000))}
export function describeLoadHistory(exercise:ExerciseLoads|undefined,today:string,fromDate?:string) {
  const records=(exercise?.records??[]).filter(r=>r.date<=today&&(!fromDate||r.date>=fromDate)).sort((a,b)=>b.date.localeCompare(a.date))
  if (!records.length) return null
  const latest=records[0],previous=records[1]??null
  const same=(r:LoadRecord)=>r.kg===latest.kg&&r.mode===latest.mode
  let count=1;while(count<records.length&&same(records[count]))count++
  const since=records[count-1].date
  const priorComparable=previous?.mode===latest.mode?previous:null
  return {latest,previous,sameLoadSince:since,sameLoadSessions:count,daysSinceFirstSameLoad:elapsedDays(since,latest.date),
    daysSinceLastRecord:elapsedDays(latest.date,today),deltaKg:priorComparable?Math.round((latest.kg-priorComparable.kg)*100)/100:null,
    limited:(!!exercise?.truncated&&count===records.length)||!!fromDate}
}
export const LOAD_ANALYSIS_GUIDANCE = `O histórico de cargas é opcional e autodeclarado: apenas registros de referência escolhidos pelo usuário, não prova de realização de todas as séries nem medição de força. Compare somente o mesmo exercício e a mesma forma de registrar a carga (total = total, dumbbell = por halter, side = por lado, machine = máquina, extra = carga adicional). Não confunda valores entre equipamentos. Datas e sessões registradas delimitam a evidência; ausência, carga mantida ou queda podem refletir registros incompletos, técnica, recuperação ou mudança de repetições, não estagnação ou perda muscular. Não recomende aumento obrigatório, cargas exatas, teste máximo, diagnóstico ou mudança automática apenas pelo tempo na mesma carga. Se houver dor, sintomas, restrição ou pouca informação, priorize segurança e avaliação profissional. Na interface compacta, somente a carga é registrada; séries, repetições e descanso exibidos na ficha são prescritos, não realizados. Se não houver repetições autodeclaradas no registro histórico, não use repetições planejadas como evidência. Considere técnica, repetições, esforço percebido e recuperação antes de sugerir revisão; nunca invente esses dados. Se desativado, vazio ou indisponível, não presuma histórico.`
export function loadProgressContext(value:unknown,today:string,fromDate?:string,query?:string) {
  const state=sanitizeLoadProgress(value,today)
  if(!state.enabled)return {status:'disabled' as const,exercises:[]}
  const terms=(query??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split(/[^a-z0-9]+/).filter(t=>t.length>3)
  const all=state.exercises.flatMap(e=>{const history=describeLoadHistory(e,today,fromDate);return history?[{name:e.name,...history,match:terms.some(t=>e.key.includes(t))}]:[]})
    .sort((a,b)=>Number(b.match)-Number(a.match)||b.latest.date.localeCompare(a.latest.date))
  return {status:all.length?'available' as const:'empty' as const,source:'Cargas de referência registradas pelo usuário; não equivalem a todas as séries.' , limited:all.length>LOAD_AI_LIMIT,exercises:all.slice(0,LOAD_AI_LIMIT).map(({match,...entry})=>entry)}
}
