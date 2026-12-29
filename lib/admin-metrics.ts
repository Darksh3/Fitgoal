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
export function expirationDate(data: AdminRecord): string | null {
  return isoDate(data.subscriptionExpiresAt) ?? isoDate(data.expirationDate) ?? isoDate(data.planExpiresAt)
}
const paidPlans = new Set(["mensal", "trimestral", "semestral", "anual", "monthly", "quarterly", "semiannual", "annual", "yearly", "6months", "3months"])
function planKey(value: unknown): string { return typeof value === "string" ? value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"") : "" }
export function isTestRecord(data: AdminRecord): boolean {
  return data.test === true || data.isTest === true || data.livemode === false || [data.plan, data.planType, data.planName].some(value => /(?:^|[-_ ])(?:test|teste|sandbox|diagnostic)(?:$|[-_ ])/i.test(planKey(value)))
}
export function registeredPaidLead(data: AdminRecord): boolean {
  return !isTestRecord(data) && (data.hasPaid === true || data.status === "customer" || data.stage === "cliente")
}
export function accessStatus(data: AdminRecord, now: number) {
  if (data.blocked === true || data.isBlocked === true) return "blocked"
  const expiry = expirationDate(data)
  if (data.subscriptionStatus !== "active") return "inactive"
  if (!expiry) return "unknown"
  if (Date.parse(expiry) <= now) return "expired"
  // These are registered entitlement states, not proof of gateway settlement.
  if (isTestRecord(data)) return "unknown"
  const plan = planKey(data.planType) || planKey(data.plan) || planKey(data.planName)
  if (plan === "trial") return "trial"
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
    test: isTestRecord(data),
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
export function summarizeOverview(leads: AdminRecord[], users: AdminRecord[], payments: NormalizedPayment[], now: number) {
  const start = now - 7 * 86400000
  const cleanPayments = payments.filter(p => !p.test)
  const confirmed = cleanPayments.filter(p => p.status === "CONFIRMED")
  const undated = confirmed.filter(p => !p.confirmedDate).length
  const inPeriod = confirmed.filter(p => p.confirmedDate && Date.parse(p.confirmedDate) >= start && Date.parse(p.confirmedDate) <= now)
  const stats = paymentStats(inPeriod)
  const paidLeads = leads.filter(registeredPaidLead).length
  const toLocalDay = (time: number) => new Intl.DateTimeFormat("en-CA", {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(time))
  const leadDays = Array.from({length:7}, (_,i)=>({day:toLocalDay(now-(6-i)*86400000), count:0}))
  const byDay = new Map(leadDays.map(d=>[d.day,d]))
  let undatedLeads = 0
  for (const lead of leads) {
    const date = isoDate(lead.createdAt)
    if (!date) { undatedLeads++; continue }
    const time = Date.parse(date)
    if (time > now) continue
    const row = byDay.get(toLocalDay(time))
    if (row) row.count++
  }
  const statuses = users.map(u => accessStatus(u, now))
  return {
    totalLeads: leads.length, paidLeads, leadDays, undatedLeads, conversionRate: leads.length ? paidLeads / leads.length * 100 : null,
    totalUsers: users.length, activePaid: statuses.filter(s => s === "paid").length,
    activeTrials: statuses.filter(s => s === "trial").length, accessUnknown: statuses.filter(s => s === "unknown").length,
    revenue7d: undated ? null : stats.totalValue, paymentDataIssues: undated + stats.incompleteValues,
    excludedTestPayments: payments.filter(p => p.test).length,
    failedPayments7d: cleanPayments.filter(p => ["FAILED", "OVERDUE"].includes(p.status) && p.activityDate && Date.parse(p.activityDate) >= start && Date.parse(p.activityDate) <= now).length,
    undatedFailed: cleanPayments.filter(p => ["FAILED", "OVERDUE"].includes(p.status) && !p.activityDate).length,
  }
}
