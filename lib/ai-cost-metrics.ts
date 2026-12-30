// Standard OpenAI pay-as-you-go list prices (USD / 1M tokens), verified 2026-12-30.
// https://developers.openai.com/api/docs/models/gpt-4o
// https://developers.openai.com/api/docs/models/gpt-4o-mini
// https://developers.openai.com/api/docs/models/gpt-5.1
// Costs are saved at observation time. Do not reprice historical usage.
export const PRICE_VERSION = "2026-12-30-standard"
export const FEATURE_LABELS = {
  diet_generation: "Geração de dieta",
  workout_generation: "Geração de treino",
  goal_update: "Atualização de objetivo",
  iza_chat: "Chat com a Iza",
  photo_analysis: "Análise corporal",
  photo_comparison: "Comparação de evolução",
  food_addition: "Inclusão de alimento",
  food_substitution: "Substituição de alimento",
  exercise_substitution: "Substituição de exercício",
  diet_feedback: "Ajustes e auditoria de dieta",
  workout_feedback: "Ajustes de treino",
} as const
export type AIFeature = keyof typeof FEATURE_LABELS
export const COHORT_LABELS = { paid: "Plano pago ativo", trial: "Trial ativo", test: "Conta de teste", other: "Outros / não identificado" } as const
export type AICohort = keyof typeof COHORT_LABELS

type Rates = readonly [number, number, number]
// Integer nanodollars per token (one billion nanodollars = one USD).
const mini: Rates = [150, 75, 600]
const omni: Rates = [2500, 1250, 10000]
const fiveOne: Rates = [1250, 125, 10000]
const rates: Record<string, Rates> = {
  "gpt-4o-mini":mini, "gpt-4o-mini-2024-07-18":mini,
  "gpt-4o":omni, "gpt-4o-2024-08-06":omni, "gpt-4o-2024-11-20":omni,
  "gpt-4o-2024-05-13":[5000,5000,15000],
  "gpt-5.1":fiveOne, "gpt-5.1-2025-11-13":fiveOne,
}
const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null
const modelName = (v: unknown) => typeof v === "string" && /^[a-zA-Z0-9._:-]{1,100}$/.test(v) ? v : "unknown"
export const saoPauloDay = (time: number) => new Intl.DateTimeFormat("en-CA", {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(time))
export const firstMeteredDay = "2026-12-30"

export function measureAIResponse(requestedModel: string, result: any, failed = false) {
  const model = modelName(result?.model ?? result?.response?.modelId ?? requestedModel)
  const u = result?.totalUsage ?? result?.usage
  const input = count(u?.prompt_tokens ?? u?.inputTokens ?? u?.input_tokens)
  const output = count(u?.completion_tokens ?? u?.outputTokens ?? u?.output_tokens)
  const rawCached = count(u?.prompt_tokens_details?.cached_tokens ?? u?.input_tokens_details?.cached_tokens ??
    u?.cachedInputTokens ?? u?.inputTokenDetails?.cacheReadTokens ?? result?.usage?.cachedInputTokens ?? result?.providerMetadata?.openai?.cachedPromptTokens)
  const cached = input !== null && rawCached !== null && rawCached <= input ? rawCached : null
  const rate = Object.hasOwn(rates, model) ? rates[model] : undefined
  // Only standard service pricing is implemented; unknown tariffs stay unpriced.
  const tier = result?.service_tier ?? result?.providerMetadata?.openai?.serviceTier
  const standard = tier == null || tier === "default" || tier === "auto"
  const priced = !failed && input !== null && output !== null && !!rate && standard
  const nanoUsd = priced && rate ? (input! - (cached ?? 0))*rate[0] + (cached ?? 0)*rate[1] + output!*rate[2] : 0
  return {model, calls:1, failedCalls:failed?1:0, missingUsage:input===null||output===null?1:0,
    unpricedCalls:priced?0:1, unknownCacheCalls:priced&&cached===null&&input!>0?1:0,
    inputTokens:input??0, outputTokens:output??0, cachedTokens:cached??0, nanoUsd}
}

export type AITotals = {calls:number; failedCalls:number; missingUsage:number; unpricedCalls:number; unknownCacheCalls:number; inputTokens:number; outputTokens:number; cachedTokens:number; nanoUsd:number}
export const emptyTotals = (): AITotals => ({calls:0,failedCalls:0,missingUsage:0,unpricedCalls:0,unknownCacheCalls:0,inputTokens:0,outputTokens:0,cachedTokens:0,nanoUsd:0})
export type UsageRow = AITotals & {uid:string; day:string; feature:string; model:string; cohort:AICohort}
export function aggregateUsage(rows: UsageRow[]) {
  const total = emptyTotals()
  const byFeature = new Map<string,AITotals>(), byModel = new Map<string,AITotals>(), byDay = new Map<string,AITotals>()
  const byCohort = new Map<string,AITotals>(), byUser = new Map<string,AITotals>()
  const userCohorts = new Map<string,Set<AICohort>>()
  const cohortUsers = new Map<string,Set<string>>()
  const add=(into:AITotals,row:UsageRow)=>{for(const k of Object.keys(into) as (keyof AITotals)[]) into[k] += count(row[k]) ?? 0}
  const bucket=(m:Map<string,AITotals>,k:string,r:UsageRow)=>{const current=m.get(k)??emptyTotals();add(current,r);m.set(k,current)}
  for(const row of rows){
    add(total,row); bucket(byFeature,row.feature,row);bucket(byModel,row.model,row);bucket(byDay,row.day,row)
    bucket(byCohort,row.cohort,row);bucket(byUser,row.uid,row)
    const groups=userCohorts.get(row.uid)??new Set<AICohort>();groups.add(row.cohort);userCohorts.set(row.uid,groups)
    const users=cohortUsers.get(row.cohort)??new Set<string>();users.add(row.uid);cohortUsers.set(row.cohort,users)
  }
  const sorted=(m:Map<string,AITotals>)=>Array.from(m,([key,t])=>({key,...t})).sort((a,b)=>b.nanoUsd-a.nanoUsd||b.calls-a.calls||a.key.localeCompare(b.key))
  return {total, activeUsers:byUser.size, features:sorted(byFeature), models:sorted(byModel),
    days:sorted(byDay).sort((a,b)=>a.key.localeCompare(b.key)),
    cohorts:sorted(byCohort).map(c=>({...c,users:cohortUsers.get(c.key)?.size??0})),
    users:sorted(byUser).map(u=>({...u,cohorts:Array.from(userCohorts.get(u.key)??[])}))}
}
