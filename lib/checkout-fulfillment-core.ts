// Pure payment reconciliation decisions; no gateway requests or Firestore side effects.
export type Mode = "test" | "live"
export type Gateway = "stripe" | "asaas"
export type PaymentState = "PENDING" | "CONFIRMED" | "RECEIVED" | "DECLINED" | "CANCELED" | "OVERDUE" | "REFUNDED" | "CHARGEBACK" | "REVIEW_REQUIRED"
export type OrderState = "creating" | "pending" | "fulfilled" | "failed" | "canceled" | "refunded" | "review_required"
export type OrderRecord = {
  version: 1
  orderId: string
  uid: string
  email: string
  name: string
  gateway: Gateway
  gatewayId: string
  gatewayCustomerId?: string
  mode: Mode
  paymentMethod: "card" | "pix" | "boleto"
  planType: "mensal" | "trimestral" | "semestral" | null
  days: 0 | 30 | 90 | 180
  amountCents: number
  currency: "BRL"
  orderBumps: { ebook: boolean; protocolo: boolean }
  status: OrderState
  requiresReview?: boolean
  reviewReason?: string
  controlledLiveTest?: true
}
export type GatewayObservation = {
  orderId: string | null
  gatewayId: string
  gateway: Gateway
  mode: Mode
  amountCents: number
  currency: string
  paymentMethod: string
  state: PaymentState
  providerState: string
  confirmedAtMs?: number
  gatewayCustomerId?: string
  reviewReason?: string
}
export type Receipt = {
  version: 1
  orderId: string
  gatewayId: string
  gateway: Gateway
  mode: Mode
  uid: string
  amountCents: number
  entitlementGranted: boolean
  simulatedFulfillment: boolean
  fulfilledAtMs: number
  expiresAtMs?: number
  controlledLiveTest?: true
}
type Account = { uid: string; email?: string; emailVerified?: boolean; disabled?: boolean }
type RecordData = Record<string, any>
export class ReconciliationError extends Error {
  readonly httpStatus: number
  readonly code: string
  constructor(httpStatus: number, code: string, message: string) { super(message); this.name = "ReconciliationError"; this.httpStatus = httpStatus; this.code = code }
}
export const paidState = (state: unknown) => state === "CONFIRMED" || state === "RECEIVED"
const validOrderState = (v: unknown) => ["creating","pending","fulfilled","failed","canceled","refunded","review_required"].includes(String(v))
export const isOrderId = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v)
export const isPaymentId = (v: unknown): v is string => typeof v === "string" && /^(pi|pay)_[A-Za-z0-9_-]{1,180}$/.test(v)
const safeEmail = (v: unknown) => typeof v === "string" ? v.trim().toLowerCase() : ""
export function assertOrderShape(order: OrderRecord): void {
  if (order.version !== 1 || !isOrderId(order.orderId) || !isPaymentId(order.gatewayId) ||
      (order.gateway !== "stripe" && order.gateway !== "asaas") ||
      (order.mode !== "test" && order.mode !== "live") ||
      typeof order.uid !== "string" || !order.uid || order.uid.includes("/") ||
      !safeEmail(order.email) || typeof order.name !== "string" ||
      order.currency !== "BRL" || !Number.isSafeInteger(order.amountCents) || order.amountCents <= 0 ||
      !validOrderState(order.status) ||
      (order.gateway === "stripe" && (order.paymentMethod !== "card" || !order.gatewayId.startsWith("pi_"))) ||
      (order.gateway === "asaas" && (!["pix", "boleto", "card"].includes(order.paymentMethod) || !order.gatewayId.startsWith("pay_") || typeof order.gatewayCustomerId !== "string" || !/^cus_[A-Za-z0-9_]+$/.test(order.gatewayCustomerId))) ||
      !order.orderBumps || typeof order.orderBumps.ebook !== "boolean" || typeof order.orderBumps.protocolo !== "boolean") {
    throw new ReconciliationError(409,"ORDER_INVALID","Pedido precisa de revisão.")
  }
  if (order.controlledLiveTest === true && (order.mode !== "live" || order.gateway !== "asaas" || order.paymentMethod !== "pix" ||
      order.planType !== "mensal" || order.days !== 30 || order.amountCents !== 100 ||
      order.orderBumps.ebook || order.orderBumps.protocolo))
    throw new ReconciliationError(409,"ORDER_INVALID","Pedido de teste precisa de revisão.")
  const duration = order.planType === "mensal" ? 30 : order.planType === "trimestral" ? 90 : order.planType === "semestral" ? 180 : order.planType === null ? 0 : -1
  if (order.days !== duration || (!order.planType && !order.orderBumps.ebook && !order.orderBumps.protocolo)) {
    throw new ReconciliationError(409,"ORDER_INVALID","Pedido precisa de revisão.")
  }
}
export function assertMatchingEvidence(order: OrderRecord, observation: GatewayObservation): void {
  assertOrderShape(order)
  if (observation.orderId !== order.orderId || observation.gatewayId !== order.gatewayId ||
      observation.gateway !== order.gateway || observation.mode !== order.mode ||
      observation.amountCents !== order.amountCents || observation.currency !== "BRL" ||
      observation.paymentMethod !== order.paymentMethod ||
      (order.gateway === "asaas" && observation.gatewayCustomerId !== order.gatewayCustomerId)) {
    throw new ReconciliationError(409,"PAYMENT_MISMATCH","Pagamento precisa de conciliação manual.")
  }
}
export function assertPaymentMapping(order: OrderRecord, payment: RecordData | null | undefined): void {
  if (!payment || payment.orderId !== order.orderId || payment.userId !== order.uid ||
      payment.uid !== order.uid || payment.gateway !== order.gateway ||
      (payment.controlledLiveTest === true) !== (order.controlledLiveTest === true) ||
      payment.paymentId !== order.gatewayId || payment.test !== (order.mode === "test") ||
      payment.amountCents !== order.amountCents || payment.currency !== order.currency || payment.mode !== order.mode) {
    throw new ReconciliationError(409,"PAYMENT_MAPPING_MISMATCH","Pagamento precisa de conciliação manual.")
  }
}
export function assertMatchingReceipt(order: OrderRecord, receipt: Receipt): void {
  if (receipt.version !== 1 || receipt.orderId !== order.orderId || receipt.uid !== order.uid ||
      receipt.gatewayId !== order.gatewayId || receipt.gateway !== order.gateway ||
      receipt.mode !== order.mode || receipt.amountCents !== order.amountCents ||
      (receipt.controlledLiveTest === true) !== (order.controlledLiveTest === true) ||
      receipt.entitlementGranted !== (order.mode === "live") || receipt.simulatedFulfillment !== (order.mode === "test")) {
    throw new ReconciliationError(409,"RECEIPT_MISMATCH","Pagamento precisa de conciliação manual.")
  }
}
export function ownerMatches(order: OrderRecord, account: Account | null | undefined): boolean {
  return !!account && !account.disabled && account.uid === order.uid && account.emailVerified === true &&
    !!safeEmail(account.email) && safeEmail(account.email) === safeEmail(order.email)
}
function millis(value: unknown): number | null {
  if (value == null) return null
  try {
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null
    if (typeof value === "string") {
      const parsed = Date.parse(value)
      return Number.isFinite(parsed) ? parsed : null
    }
    if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value
    if (typeof value === "object") {
      const t = value as { toMillis?: () => number; seconds?: number; _seconds?: number }
      const parsed = typeof t.toMillis === "function" ? t.toMillis() : (t.seconds ?? t._seconds ?? NaN) * 1000
      return Number.isFinite(parsed) ? parsed : null
    }
  } catch { return null }
  return null
}
export function expiryForRenewal(user: RecordData, days: number, now: number): number {
  const existing = [user.subscriptionExpiresAt, user.expirationDate, user.planExpiresAt]
    .map(millis).filter((n): n is number => n !== null)
  if (user.subscriptionStatus === "active" && !existing.length) {
    throw new ReconciliationError(409,"EXPIRY_UNKNOWN","Vencimento atual precisa de revisão.")
  }
  const next = Math.max(now, ...existing) + days * 86400000
  if (!Number.isSafeInteger(next) || next > 8.64e15) throw new ReconciliationError(409,"EXPIRY_UNKNOWN","Vencimento inválido.")
  return next
}
export type Transition = {
  orderStatus: OrderState
  paymentStatus: PaymentState
  requiresReview: boolean
  reviewReason?: string
  newReceipt?: Receipt
  userPatch?: RecordData
}
export function decideFulfillment(
  order: OrderRecord,
  observation: GatewayObservation,
  receipt: Receipt | null,
  user: RecordData | null,
  account: Account | null,
  previousPaymentState: unknown,
  now: number
): Transition {
  assertMatchingEvidence(order, observation)
  if (receipt) assertMatchingReceipt(order, receipt)
  // A verified reversal is sticky until an explicit, audited reconciliation.
  // Never remove unrelated access/add-ons or re-grant on out-of-order events.
  if (order.requiresReview || order.status === "review_required" || order.status === "refunded" ||
      observation.reviewReason || observation.state === "REFUNDED" || observation.state === "CHARGEBACK" ||
      observation.state === "REVIEW_REQUIRED") {
    const reversal = observation.state === "REFUNDED" || observation.state === "CHARGEBACK"
    const existingReversal = previousPaymentState === "REFUNDED" || previousPaymentState === "CHARGEBACK"
    const state: PaymentState = reversal ? observation.state : existingReversal ? previousPaymentState as PaymentState : "REVIEW_REQUIRED"
    return { orderStatus: state === "REFUNDED" ? "refunded" : "review_required", paymentStatus: state,
      requiresReview:true, reviewReason: observation.reviewReason || order.reviewReason || "PAYMENT_REVERSAL" }
  }
  if (receipt) {
    // Receipt creation and entitlement write are atomic. All later retries
    // may refresh payment state but cannot award another term or addon.
    return { orderStatus:"fulfilled", paymentStatus: observation.state === "RECEIVED" || previousPaymentState === "RECEIVED" ? "RECEIVED" : "CONFIRMED", requiresReview:false }
  }
  if (order.status === "fulfilled") throw new ReconciliationError(409,"RECEIPT_MISSING","Pagamento precisa de conciliação manual.")
  if (order.controlledLiveTest && !receipt && observation.state === "CONFIRMED") {
    return {orderStatus:"pending",paymentStatus:"PENDING",requiresReview:false}
  }
  if (!paidState(observation.state)) {
    return { orderStatus: observation.state === "CANCELED" ? "canceled" : "pending", paymentStatus: observation.state, requiresReview:false }
  }
  if (order.status === "canceled" || order.status === "failed") {
    return { orderStatus:"review_required", paymentStatus:"REVIEW_REQUIRED", requiresReview:true, reviewReason:"TERMINAL_ORDER_PAID" }
  }
  // Account identity is checked independently of any client supplied metadata.
  if (!ownerMatches(order, account)) {
    return { orderStatus:"review_required",paymentStatus:"REVIEW_REQUIRED",requiresReview:true,reviewReason:"OWNER_NOT_VERIFIED" }
  }
  if (order.mode === "test") {
    return { orderStatus:"fulfilled", paymentStatus:observation.state, requiresReview:false,
      newReceipt:{version:1,orderId:order.orderId,gatewayId:order.gatewayId,gateway:order.gateway,mode:order.mode,uid:order.uid,amountCents:order.amountCents,
        entitlementGranted:false,simulatedFulfillment:true,fulfilledAtMs:now} }
  }
  if (!user || user.blocked === true || user.isBlocked === true ||
      (user.uid && user.uid !== order.uid) || (safeEmail(user.email) && safeEmail(user.email) !== safeEmail(order.email))) {
    return { orderStatus:"review_required",paymentStatus:"REVIEW_REQUIRED",requiresReview:true,reviewReason:"ACCOUNT_NEEDS_REVIEW" }
  }
  // An existing paid add-on cannot be purchased again under another order.
  if ((order.orderBumps.ebook && user.orderBumps?.ebook === true) || (order.orderBumps.protocolo && user.orderBumps?.protocolo === true)) {
    return { orderStatus:"review_required",paymentStatus:"REVIEW_REQUIRED",requiresReview:true,reviewReason:"ADDON_ALREADY_GRANTED" }
  }
  const userPatch: RecordData = {
    email: safeEmail(account!.email),
    ...(order.controlledLiveTest ? {controlledLiveTest:true} : {}),
    orderBumps: { ...(user.orderBumps && typeof user.orderBumps === "object" ? user.orderBumps : {}),
      ...(order.orderBumps.ebook ? {ebook:true} : {}), ...(order.orderBumps.protocolo ? {protocolo:true} : {}) }
  }
  let expiresAtMs: number | undefined
  if (order.planType) {
    try { expiresAtMs = expiryForRenewal(user, order.days, now) }
    catch { return { orderStatus:"review_required",paymentStatus:"REVIEW_REQUIRED",requiresReview:true,reviewReason:"EXPIRY_UNKNOWN" } }
    Object.assign(userPatch, {
      subscriptionStatus:"active", subscriptionExpiresAtMs:expiresAtMs, expirationDate:new Date(expiresAtMs).toISOString(),
      planExpiresAt:new Date(expiresAtMs).toISOString(), plan:order.planType, planType:order.planType,
      planName: order.planType === "mensal" ? "Plano Mensal" : order.planType === "trimestral" ? "Plano Trimestral" : "Plano Semestral",
      planDuration:order.days, hasPaid:true, isPremium:true,
    })
  }
  return { orderStatus:"fulfilled", paymentStatus:observation.state, requiresReview:false,userPatch,
    newReceipt:{version:1,orderId:order.orderId,gatewayId:order.gatewayId,gateway:order.gateway,mode:order.mode,uid:order.uid,amountCents:order.amountCents,
      entitlementGranted:true,simulatedFulfillment:false,fulfilledAtMs:now,...(order.controlledLiveTest ? {controlledLiveTest:true as const} : {}),...(expiresAtMs ? {expiresAtMs} : {})} }
}
export function publicCheckoutState(order: OrderRecord, payment: RecordData, receipt: Receipt | null) {
  if (receipt) assertMatchingReceipt(order, receipt)
  const review = order.requiresReview === true || order.status === "review_required" || order.status === "refunded"
  const paid = paidState(payment.status)
  const fulfilled = order.status === "fulfilled" && paid && !review && !!receipt
  const entitlementGranted = fulfilled && receipt!.entitlementGranted
  return {
    orderId:order.orderId, paymentId:order.gatewayId, userUid:order.uid, status:payment.status || "PENDING",
    orderStatus:order.status, entitlementGranted, accountProcessed:entitlementGranted, success:entitlementGranted,
    received:entitlementGranted, test:order.mode === "test", controlledLiveTest:order.controlledLiveTest === true, simulatedFulfillment:fulfilled && receipt!.simulatedFulfillment,
    requiresReview:review,
    planType:order.planType, planName: order.planType === "mensal" ? "Plano Mensal" : order.planType === "trimestral" ? "Plano Trimestral" : order.planType === "semestral" ? "Plano Semestral" : "Complementos FitGoal",
    planPrice:order.amountCents/100, currency:order.currency,
  }
}

const providerText = (value: unknown) => typeof value === "string" ? value : ""
const orderReference = (value: unknown) => isOrderId(value) ? value : null
function amountInCents(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value*100-Math.round(value*100)) > 1e-6 ||
      !Number.isSafeInteger(Math.round(value*100))) throw new ReconciliationError(409,"INVALID_PROVIDER_AMOUNT","Valor confirmado precisa de revisão.")
  return Math.round(value*100)
}
/** Accept evidence only from the official PaymentIntent GET with latest_charge expanded. */
export function stripeObservation(intent: RecordData, reversalHint?: string): GatewayObservation {
  const charge = intent.latest_charge && typeof intent.latest_charge === "object" ? intent.latest_charge : null
  const state = providerText(intent.status)
  let paymentState: PaymentState = "PENDING"
  let reviewReason = reversalHint
  if (state === "requires_payment_method" && intent.last_payment_error) paymentState = "DECLINED"
  if (state === "canceled") paymentState = "CANCELED"
  if (charge?.disputed === true || reversalHint === "STRIPE_DISPUTE") { paymentState = "CHARGEBACK"; reviewReason = "STRIPE_DISPUTE" }
  else if (charge?.refunded === true || Number(charge?.amount_refunded) > 0) {
    paymentState = "REFUNDED"; reviewReason = "STRIPE_REFUND"
  } else if (reversalHint === "STRIPE_REFUND") {
    paymentState = "REVIEW_REQUIRED"; reviewReason = "STRIPE_REFUND_REVIEW"
  } else if (state === "succeeded") {
    if (!charge || charge.payment_intent !== intent.id || charge.status !== "succeeded" ||
        charge.paid !== true || charge.captured !== true || charge.disputed !== false || charge.refunded !== false ||
        charge.amount_refunded !== 0 || charge.amount !== intent.amount ||
        charge.amount_captured !== intent.amount || intent.amount_received !== intent.amount ||
        providerText(charge.currency).toUpperCase() !== providerText(intent.currency).toUpperCase()) {
      throw new ReconciliationError(409,"INCOMPLETE_STRIPE_EVIDENCE","Pagamento precisa de conciliação manual.")
    }
    paymentState = "CONFIRMED"
  }
  if (!isPaymentId(intent.id) || !intent.id.startsWith("pi_") || typeof intent.livemode !== "boolean" ||
      !Number.isSafeInteger(intent.amount) || intent.amount <= 0) throw new ReconciliationError(409,"INVALID_STRIPE_EVIDENCE","Pagamento precisa de conciliação manual.")
  const cardOnly = Array.isArray(intent.payment_method_types) && intent.payment_method_types.length === 1 && intent.payment_method_types[0] === "card"
  const chargeMethod = charge?.payment_method_details?.type
  const method = cardOnly && (paymentState === "CONFIRMED" ? chargeMethod === "card" : !chargeMethod || chargeMethod === "card") ? "card" : ""
  return { orderId:orderReference(intent.metadata?.orderId), gatewayId:intent.id, gateway:"stripe", mode:intent.livemode ? "live" : "test",
    amountCents:intent.amount, currency:providerText(intent.currency).toUpperCase(), paymentMethod:providerText(method),
    state:paymentState,providerState:state, ...(reviewReason ? {reviewReason} : {}),
    // The observed payment first-confirmed time is persisted once. Creation of
    // a charge is not guaranteed to be the actual capture time.
  }
}
/** A webhook supplies only a lookup ID; the payment object must come from Asaas GET. */
export function asaasObservation(payment: RecordData, mode: Mode, reversalHint?: string): GatewayObservation {
  if (!isPaymentId(payment.id) || !payment.id.startsWith("pay_")) throw new ReconciliationError(409,"INVALID_ASAAS_EVIDENCE","Pagamento precisa de conciliação manual.")
  const status = providerText(payment.status)
  let state: PaymentState = "PENDING"
  let reviewReason = reversalHint
  if (status.startsWith("CHARGEBACK") || status === "AWAITING_CHARGEBACK_REVERSAL" || reversalHint === "ASAAS_CHARGEBACK") {
    state = "CHARGEBACK"; reviewReason = "ASAAS_CHARGEBACK"
  } else if (status === "REFUNDED" || status.includes("PARTIALLY_REFUNDED")) {
    state = "REFUNDED"; reviewReason = "ASAAS_REFUND"
  } else if (status.startsWith("REFUND") || reversalHint === "ASAAS_REFUND" || (Array.isArray(payment.refunds) && payment.refunds.length > 0)) {
    state = "REVIEW_REQUIRED"; reviewReason = "ASAAS_REFUND_REVIEW"
  } else if (payment.deleted === true || ["EXPIRED","CANCELED","CANCELLED","DELETED"].includes(status)) state = "CANCELED"
  else if (status === "OVERDUE") state = "OVERDUE"
  else if (status === "DECLINED") state = "DECLINED"
  else if (status === "CONFIRMED" || status === "RECEIVED") state = status
  else if (status === "RECEIVED_IN_CASH") { state = "REVIEW_REQUIRED"; reviewReason = "MANUAL_PAYMENT" }
  if (payment.installment || (typeof payment.installmentNumber === "number" && payment.installmentNumber > 0)) {
    // The approved catalog does not create installment-payment records.
    state = "REVIEW_REQUIRED"; reviewReason = "UNEXPECTED_INSTALLMENT"
  }
  const providerDate = payment.confirmedDate ?? payment.paymentDate
  const observedDate = typeof providerDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(providerDate)
    ? millis(providerDate+"T00:00:00-03:00") : millis(providerDate)
  return { orderId:orderReference(payment.externalReference),gatewayId:payment.id,gateway:"asaas",mode,amountCents:amountInCents(payment.value),
    currency:payment.currency === undefined || payment.currency === null ? "BRL" : providerText(payment.currency).toUpperCase(), // Asaas charges in BRL
    paymentMethod:payment.billingType === "CREDIT_CARD" ? "card" : providerText(payment.billingType).toLowerCase(),state,providerState:status,gatewayCustomerId:providerText(payment.customer),
    ...(reviewReason ? {reviewReason} : {}), ...(observedDate ? {confirmedAtMs:observedDate} : {}) }
}
