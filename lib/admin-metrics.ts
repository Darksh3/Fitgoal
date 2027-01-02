// Pure normalization and aggregation shared by admin routes. No model/AI,
// no imputation of missing transaction values or invented comparisons.
export type AdminRecord = Record<string, any>
export const METRIC_SCAN_LIMIT = 2000

export function limitParam(raw: string | null, fallback: number, max = 500) {
  const n = raw === null ? fallback : Number(raw)
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : fallback
}
export function isoDate(value: unknown): string | null {
  if (value == null) return null
  let date: Date
  try {
    if (value instanceof Date) date = value
    else if (typeof value === "number" && Number.isFinite(value) && value > 0) date = new Date(value < 1e11 ? value * 1000 : value)
    else if (typeof value === "string" && value.trim()) {
      // Asaas dates without a time refer to a calendar date in Brazil.
      const input = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value + "T00:00:00-03:00" : value
      date = new Date(input)
    } else if (typeof value === "object") {
      const v = value as { toDate?: () => Date; seconds?: number; _seconds?: number; nanoseconds?: number; _nanoseconds?: number }
      if (typeof v.toDate === "function") date = v.toDate()
      else if (Number.isFinite(v.seconds ?? v._seconds)) date = new Date(Number(v.seconds ?? v._seconds) * 1000 + Math.floor(Number(v.nanoseconds ?? v._nanoseconds ?? 0) / 1e6))
      else return null
    } else return null
    return Number.isFinite(date.getTime()) ? date.toISOString() : null
  } catch { return null }
}
// A verified historical milestone can recover an undated legacy lead; it
// is never substituted with today's date in a read-only report.
export function leadRegistrationDate(data: AdminRecord, now = Date.now()) {
  const valid = (v: unknown) => { const date=isoDate(v); return date && Date.parse(date)<=now ? date : null }
  const created=valid(data.createdAt)
  if(created) return { date:created, source:data.createdAtSource==="activity"?"activity":"created" }
  const evidence=[data.completedAt,data.quizCompletedAt,data.visitedResultsAt,data.visitedCheckoutAt,data.trialActivatedAt,data.documentCreatedAt].map(valid).filter((d):d is string=>!!d).sort()
  return { date:evidence[0]??null, source:evidence.length?"activity":"unknown" }
}
export function quizRegistrationFields(data: AdminRecord, now: string) {
  const existing=leadRegistrationDate(data,Date.parse(now))
  return {
    ...(!isoDate(data.createdAt) ? {createdAt:existing.date??now, ...(existing.date?{createdAtSource:"activity"}:{createdAtSource:"quiz"})}:{}),
    completedAt:isoDate(data.completedAt)??now,
    quizCompletedAt:now, quizCompleted:true, updatedAt:now, lastActivity:now,
    ...(!data.status||data.status==="quiz_started"?{status:"quiz_completed"}:{}),
  }
}
export function leadFunnelFlags(data: AdminRecord) {
  const paid=registeredPaidLead(data)
  const trial=data.hasTrialActivated===true||!!isoDate(data.trialActivatedAt)
  const checkout=paid||data.visitedCheckout===true||data.stage==="proposta"
  const completed=checkout||trial||data.quizCompleted===true||!!isoDate(data.completedAt)||!!isoDate(data.quizCompletedAt)||data.visitedResults===true||data.status==="quiz_completed"||data.stage==="qualified"
  const started=completed||data.status==="quiz_started"
  return {paid,trial,checkout,completed,started}
}
export function adminPhone(...values: unknown[]): {display:string;whatsapp:string}|null {
  for(const v of values){
    if(typeof v!=="string"||!/^\+?[\d().\s-]{10,25}$/.test(v.trim()))continue
    const raw=v.replace(/\D/g,""), digits=raw.length===10||raw.length===11?"55"+raw:raw
    if(!/^55[1-9][0-9][2-9][0-9]{7,8}$/.test(digits))continue
    const local=digits.slice(4)
    return {display:"+55 ("+digits.slice(2,4)+") "+local.slice(0,-4)+"-"+local.slice(-4),whatsapp:"https://wa.me/"+digits}
  }
  return null
}
export function expirationDate(data: AdminRecord): string | null {
  return isoDate(data.subscriptionExpiresAt) ?? isoDate(data.expirationDate) ?? isoDate(data.planExpiresAt) ?? isoDate(data.trialExpiresAt)
}
const paidPlans = new Set(["mensal", "trimestral", "semestral", "anual", "monthly", "quarterly", "semiannual", "annual", "yearly", "6months", "3months"])
function planKey(value: unknown): string { return typeof value === "string" ? value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"") : "" }
export function isTestRecord(data: AdminRecord): boolean {
  return data.test === true || data.isTest === true || data.livemode === false || [data.plan, data.planType, data.planName].some(value => /(?:^|[-_ ])(?:test|teste|sandbox|diagnostic)(?:$|[-_ ])/i.test(planKey(value)))
}
export function registeredPaidLead(data: AdminRecord): boolean {
  return !isTestRecord(data) && data.controlledLiveTest !== true && (data.hasPaid === true || data.status === "customer" || data.stage === "cliente")
}
const trialPlans = new Set(["trial", "trial gratuito", "trial-gratuito", "trial_gratuito", "free trial", "free_trial", "free-trial", "teste gratuito"])
export function accessStatus(data: AdminRecord, now: number) {
  if (data.blocked === true || data.isBlocked === true) return "blocked"
  const status = planKey(data.subscriptionStatus)
  const plans = [data.plan, data.planType, data.planName, data.subscription].map(planKey).filter(Boolean)
  const explicitTrial = plans.some(p => trialPlans.has(p))
  const paidPlan = plans.some(p => paidPlans.has(p))
  const trialEvidence = !!isoDate(data.trialActivatedAt) || data.hasTrialActivated === true
  const canonicalTrial = trialPlans.has(planKey(data.plan)) && data.hasPaid !== true
  const trial = canonicalTrial || (explicitTrial && (!paidPlan || data.hasPaid === false)) ||
    (trialEvidence && data.hasPaid !== true && (!paidPlan || data.hasPaid === false))
  if (status !== "active" && !(trial && ["trialing", "trial", "trial_active"].includes(status))) return "inactive"
  const expiry = expirationDate(data)
  if (!expiry) return "unknown"
  if (Date.parse(expiry) <= now) return "expired"
  // Trials represent real access, not gateway revenue. Even a test account
  // with an explicitly granted, valid trial contributes to the access count.
  if (trial) return "trial"
  if (isTestRecord(data)) return "unknown"
  const plan = planKey(data.planType) || planKey(data.plan) || planKey(data.planName) || planKey(data.subscription)
  if (paidPlans.has(plan) && data.hasPaid !== false) return "paid"
  if (!plan && data.hasPaid === true) return "paid"
  return "unknown"
}
export function paymentStatus(raw: unknown) {
  const status = typeof raw === "string" ? raw.toUpperCase() : "UNKNOWN"
  if (["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH", "SUCCEEDED"].includes(status)) return "CONFIRMED"
  if (["DECLINED", "FAILED", "PAYMENT_FAILED", "CANCELED", "CANCELLED"].includes(status)) return "FAILED"
  if (["REFUNDED", "CHARGEBACK", "CHARGEBACK_REQUESTED", "CHARGEBACK_DISPUTE", "AWAITING_CHARGEBACK_REVERSAL", "REFUND_REQUESTED", "REFUND_IN_PROGRESS"].includes(status)) return "REFUNDED"
  if (["PENDING", "AWAITING_RISK_ANALYSIS", "PROCESSING", "REQUIRES_PAYMENT_METHOD"].includes(status)) return "PENDING"
  return status === "OVERDUE" ? status : "UNKNOWN"
}
export function normalizePayment(id: string, data: AdminRecord) {
  const amount = data.value ?? data.amount
  const gateway = data.gateway || (data.asaasPaymentId || id.startsWith("pay_") ? "asaas" : id.startsWith("pi_") ? "stripe" : null)
  const currency = typeof data.currency === "string" ? data.currency.toUpperCase() : gateway === "stripe" || gateway === "asaas" ? "BRL" : null
  const cents = typeof amount === "number" && Number.isFinite(amount) && amount >= 0 && Number.isSafeInteger(Math.round(amount * 100)) ? Math.round(amount * 100) : null
  const confirmedDate = isoDate(data.confirmedAt) ?? isoDate(data.confirmedDate) ?? isoDate(data.paymentDate)
  return {
    id, gateway, currency, cents, value: cents === null ? null : cents / 100,
    status: paymentStatus(data.status), originalStatus: typeof data.status === "string" ? data.status : null,
    confirmedDate, updatedAt: isoDate(data.updatedAt), createdAt: isoDate(data.createdAt),
    activityDate: isoDate(data.updatedAt) ?? confirmedDate ?? isoDate(data.createdAt),
    billingType: data.billingType || gateway, customerEmail: data.customerEmail ?? null,
    customerName: data.customerName ?? null, asaasPaymentId: data.asaasPaymentId ?? null,
    leadId: data.leadId ?? null, userId: data.userId ?? null,
    test: isTestRecord(data), controlledLiveTest: data.controlledLiveTest === true,
  }
}
export type NormalizedPayment = ReturnType<typeof normalizePayment>
export function paymentStats(payments: NormalizedPayment[]) {
  const confirmed = payments.filter(p => p.status === "CONFIRMED")
  const missing = confirmed.filter(p => p.currency !== "BRL" || p.cents === null).length
  return {
    total: payments.length, confirmed: confirmed.length,
    pending: payments.filter(p => p.status === "PENDING").length,
    failed: payments.filter(p => p.status === "FAILED" || p.status === "OVERDUE").length,
    totalValue: missing ? null : confirmed.reduce((sum, p) => sum + (p.cents ?? 0), 0) / 100,
    incompleteValues: missing,
  }
}
const localDay = (time:number) => new Intl.DateTimeFormat("en-CA", {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(time))
export function overviewPeriod(params:URLSearchParams,now:number){
  const today=localDay(now), kind=params.get("period")||"7"
  const midnight=(day:string)=>Date.parse(day+"T00:00:00-03:00")
  const date=(v:string|null)=>v&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(midnight(v))&&localDay(midnight(v))===v?v:null
  let from:string,to=today,label:string
  if(kind==="today"){from=today;label="Hoje"}
  else if(kind==="yesterday"){from=to=localDay(midnight(today)-86400000);label="Ontem"}
  else if(kind==="custom"){
    const a=date(params.get("from")),b=date(params.get("to"))
    if(!a||!b||b>today||a>b||midnight(b)-midnight(a)>365*86400000)throw Error("Selecione um intervalo válido de até 366 dias, sem datas futuras.")
    from=a;to=b;label="Período personalizado"
  }else{
    if(!["5","7","15","30","90"].includes(kind))throw Error("Período inválido.")
    from=localDay(midnight(today)-(Number(kind)-1)*86400000);label="Últimos "+kind+" dias"
  }
  return {from,to,label,start:midnight(from),end:Math.min(now,midnight(to)+86400000-1)}
}
export function summarizeOverview(leads: AdminRecord[], users: AdminRecord[], payments: NormalizedPayment[], now: number, period=overviewPeriod(new URLSearchParams(),now)) {
  const {start,end}=period
  leads=leads.filter(l=>l.controlledLiveTest!==true)
  const inRange=(date:string|null)=>!!date&&Date.parse(date)>=start&&Date.parse(date)<=end
  const cleanPayments = payments.filter(p => !p.test)
  const confirmed = cleanPayments.filter(p => p.status === "CONFIRMED")
  const undated = confirmed.filter(p => !p.confirmedDate).length
  const inPeriod = confirmed.filter(p => inRange(p.confirmedDate))
  const stats = paymentStats(inPeriod)
  const paidLeads = leads.filter(registeredPaidLead).length
  const length=Math.round((Date.parse(period.to+"T00:00:00-03:00")-start)/86400000)+1
  const bucket=length>31?Math.ceil(length/31):1
  const leadDays=Array.from({length:Math.ceil(length/bucket)},(_,i)=>({day:localDay(start+i*bucket*86400000),endDay:localDay(start+Math.min(length-1,(i+1)*bucket-1)*86400000),count:0}))
  let undatedLeads=0,periodPaidLeads=0,periodLeads=0
  for(const lead of leads){
    const date=leadRegistrationDate(lead,now).date
    if(!date){undatedLeads++;continue}
    if(!inRange(date))continue
    const i=Math.floor((Date.parse(date)-start)/86400000/bucket)
    if(leadDays[i])leadDays[i].count++
    periodLeads++;if(registeredPaidLead(lead))periodPaidLeads++
  }
  const statuses=users.filter(u=>u.controlledLiveTest!==true).map(u=>accessStatus(u,now))
  return {
    period:{from:period.from,to:period.to,label:period.label},periodLeads,periodPaidLeads,periodConversionRate:periodLeads?periodPaidLeads/periodLeads*100:null,
    totalLeads:leads.length,paidLeads,leadDays,undatedLeads,conversionRate:leads.length?paidLeads/leads.length*100:null,
    totalUsers:users.length,activePaid:statuses.filter(s=>s==="paid").length,
    activeTrials:statuses.filter(s=>s==="trial").length,accessUnknown:statuses.filter(s=>s==="unknown").length,
    revenue7d:undated?null:stats.totalValue,paymentDataIssues:undated+stats.incompleteValues,
    excludedTestPayments:payments.filter(p=>p.test).length,
    failedPayments7d:cleanPayments.filter(p=>["FAILED","OVERDUE"].includes(p.status)&&inRange(p.activityDate)).length,
    undatedFailed:cleanPayments.filter(p=>["FAILED","OVERDUE"].includes(p.status)&&!p.activityDate).length,
  }
}
