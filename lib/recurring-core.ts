import { createHash } from "node:crypto"
import { CheckoutError, PLAN_CATALOG, type PlanType, type CheckoutMode } from "./checkout-catalog.ts"

// A separate immutable contract. Prices never follow subsequent catalog edits.
export const RECURRENCE_TERMS = "fitgoal-recurring-v1"
export const CYCLES = { mensal: "MONTHLY", trimestral: "QUARTERLY", semestral: "SEMIANNUALLY" } as const
export const MONTHS = { mensal: 1, trimestral: 3, semestral: 6 } as const
export type Contract = {
  version: 1; orderId: string; uid: string; email: string; name: string; mode: CheckoutMode;
  planType: PlanType; amountCents: number; cycle: typeof CYCLES[PlanType]; firstDueDate: string;
  acceptedTerms: typeof RECURRENCE_TERMS; acceptedAtMs: number;
  status: "creating"|"pending"|"active"|"canceling"|"canceled"|"expired"|"review";
  customerId?: string; checkoutId?: string; subscriptionId?: string;
  lastPaidDueDate?: string; nextDueDate?: string; lastPaymentId?: string; canceledAtMs?: number; requiresReview?: boolean;
}
export const slotKey = (uid:string, mode:CheckoutMode) => createHash("sha256").update(mode+":"+uid).digest("hex")
export const mappingKey = (mode:CheckoutMode, id:string) => mode+"_"+id
export const isCustomer = (id:unknown):id is string => typeof id==="string" && /^cus_[a-zA-Z0-9_]{1,150}$/.test(id)
export const isSubscription = (id:unknown):id is string => typeof id==="string" && /^sub_[a-zA-Z0-9_-]{1,150}$/.test(id)
export const isCheckout = (id:unknown):id is string => typeof id==="string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)
export const slotBlocks = (status:unknown) => status !== "canceled" && status !== "expired"
export const recurringConfigured = (env:Record<string,string|undefined>) =>
  env.ASAAS_RECURRING_ENABLED==="true" && !!env.ASAAS_API_KEY?.trim() &&
  (env.ASAAS_WEBHOOK_TOKEN?.trim().length??0)>=16 && !!env.RESEND_API_KEY?.trim() &&
  (env.CRON_SECRET?.trim().length??0)>=16 &&
  (env.ASAAS_ENVIRONMENT==="sandbox" || (env.ASAAS_ENVIRONMENT==="production" && env.VERCEL_ENV==="production" && env.CHECKOUT_LIVE_ENABLED==="true"))
export function localDay(now=Date.now()) {
  return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(now))
}
export function validDay(value:unknown):value is string {
  if(typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))return false
  const d=new Date(value+"T12:00:00Z")
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===value
}
export function calendarNext(date:string, plan:PlanType, anchor=date) {
  if(!validDay(date)||!validDay(anchor))throw new Error("Invalid billing date")
  const [y,m]=date.split("-").map(Number)
  const month=new Date(Date.UTC(y,m-1+MONTHS[plan],1,12))
  const last=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate()
  month.setUTCDate(Math.min(last,Number(anchor.slice(8))))
  return month.toISOString().slice(0,10)
}
export function dayDistance(current:string, due:string) {
  if(!validDay(current)||!validDay(due))return NaN
  return (Date.parse(due+"T12:00:00Z")-Date.parse(current+"T12:00:00Z"))/86400000
}
export function recurringSelection(input:Record<string,unknown>) {
  const plan=input.planType
  if(typeof plan!=="string" || !Object.prototype.hasOwnProperty.call(PLAN_CATALOG,plan) ||
    input.paymentMethod!=="card" || input.recurringConsent!==true || input.termsVersion!==RECURRENCE_TERMS)
    throw new CheckoutError(400,"RECURRING_CONSENT_REQUIRED","Revise o plano e autorize expressamente a renovação automática.")
  const p=plan as PlanType
  if(input.orderBumps && (typeof input.orderBumps!=="object" || Object.values(input.orderBumps).some(x=>x!==false)))
    throw new CheckoutError(400,"RECURRING_ADDONS","Complementos são adquiridos separadamente, sem recorrência.")
  return {planType:p,amountCents:PLAN_CATALOG[p].amountCents,cycle:CYCLES[p]}
}
export function hostedCheckoutBody(contract:Contract, origin:string) {
  const back=origin+"/dashboard/assinatura"
  return {customer:contract.customerId,externalReference:contract.orderId,billingTypes:["CREDIT_CARD"],chargeTypes:["RECURRENT"],minutesToExpire:60,
    callback:{successUrl:back+"?retorno=confirmacao",cancelUrl:back+"?retorno=cancelamento",expiredUrl:back+"?retorno=expirado"},
    items:[{name:PLAN_CATALOG[contract.planType].name,description:"Assinatura FitGoal — renovação automática",quantity:1,value:contract.amountCents/100}],
    subscription:{cycle:contract.cycle,nextDueDate:contract.firstDueDate}}
}
export function hostedCheckoutUrl(id:unknown,mode:CheckoutMode) {
  if(!isCheckout(id))throw new Error("Invalid checkout ID")
  return "https://"+(mode==="test"?"sandbox.asaas.com":"asaas.com")+"/checkoutSession/show?id="+encodeURIComponent(id)
}
export function exactSubscription(contract:Contract, sub:Record<string,any>) {
  return isSubscription(sub.id) && (!contract.subscriptionId || sub.id===contract.subscriptionId) &&
    sub.customer===contract.customerId && sub.billingType==="CREDIT_CARD" && sub.cycle===contract.cycle &&
    typeof sub.value==="number" && Math.round(sub.value*100)===contract.amountCents &&
    Math.abs(sub.value*100-contract.amountCents)<1e-6 &&
    (!sub.externalReference || sub.externalReference===contract.orderId || sub.externalReference===contract.checkoutId)
}
export function exactRecurringPayment(contract:Contract, sub:Record<string,any>, payment:Record<string,any>) {
  const due=payment.originalDueDate ?? payment.dueDate
  return exactSubscription(contract,sub) && /^pay_[\w-]{1,180}$/.test(payment.id??"") &&
    payment.customer===contract.customerId && payment.subscription===sub.id && payment.billingType==="CREDIT_CARD" &&
    typeof payment.value==="number" && Math.abs(payment.value*100-contract.amountCents)<1e-6 &&
    (payment.currency==null || payment.currency==="BRL") && !payment.installment &&
    !(typeof payment.installmentNumber==="number" && payment.installmentNumber>0) &&
    validDay(due) && due>=contract.firstDueDate
}
export function cycleReceiptId(mode:CheckoutMode,paymentId:string) {
  const hex=createHash("sha256").update("fitgoal-recurring:"+mode+":"+paymentId).digest("hex")
  return hex.slice(0,8)+"-"+hex.slice(8,12)+"-4"+hex.slice(13,16)+"-8"+hex.slice(17,20)+"-"+hex.slice(20,32)
}
export const isPaid = (status:unknown) => status==="CONFIRMED" || status==="RECEIVED"
// Repeated deliveries, even after cancellation, may record already-settled
// payments; a cycle can never extend access twice. Do not shorten prepaid access.
export function paidThrough(contract:Contract,due:string,existingMs:number) {
  const next=calendarNext(due,contract.planType,contract.firstDueDate)
  return {nextDueDate:next,expiresAtMs:Math.max(existingMs,Date.parse(next+"T00:00:00-03:00"))}
}
