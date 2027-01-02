import { canReconcileLiveOrder, isControlledLiveOrder } from "@/lib/controlled-live-checkout"
import { createHash, timingSafeEqual } from "node:crypto"
import Stripe from "stripe"
import { admin, adminDb, auth } from "@/lib/firebaseAdmin"
import { checkoutIdentity, configuredCheckoutMode, asaasConfig, asaasCall } from "@/lib/checkout-orders"
import { CheckoutError } from "@/lib/checkout-catalog"
import { scheduleActivationPreparation } from "@/lib/activation-preparation"
import { planState } from "@/lib/activation-preparation-core"
import {
  ReconciliationError, assertOrderShape, assertPaymentMapping, assertMatchingReceipt, decideFulfillment,
  isOrderId, isPaymentId, publicCheckoutState, paidState, stripeObservation, asaasObservation,
  type OrderRecord, type GatewayObservation, type Receipt, type Gateway, type Transition,
} from "@/lib/checkout-fulfillment-core"

type RecordData = Record<string, any>
type Lookup = { orderId?: unknown; paymentId?: unknown }
type Actor = { uid: string; email: string }
type LoadedOrder = { order: OrderRecord; payment: RecordData; receipt: Receipt | null }
const unavailable = () => new ReconciliationError(503, "CHECKOUT_UNAVAILABLE", "Não foi possível consultar o pagamento. Tente novamente sem criar outra cobrança.")
const notFound = () => new ReconciliationError(404, "ORDER_NOT_FOUND", "Pedido não encontrado.")
const awaitingMapping = () => new ReconciliationError(503, "AWAITING_MAPPING", "Pedido em processamento. Tente consultar novamente.")
const docData = (s: admin.firestore.DocumentSnapshot) => s.data() ?? null

export function reconciliationResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } })
}
export function reconciliationError(error: unknown) {
  if (error instanceof ReconciliationError) return reconciliationResponse({ error: error.message, code: error.code }, error.httpStatus)
  if (error instanceof CheckoutError) return reconciliationResponse({ error: error.message, code: error.code }, error.status)
  return reconciliationResponse({ error: "Não foi possível consultar o pagamento. Tente novamente sem criar outra cobrança.", code:"CHECKOUT_UNAVAILABLE" }, 503)
}
function requireDb() {
  if (!adminDb || !auth) throw unavailable()
  return { db:adminDb, firebaseAuth:auth }
}
function parseOrder(orderId: string, data: RecordData | null): OrderRecord {
  if (!data || (data.orderId != null && data.orderId !== orderId)) throw notFound()
  if (!data.gatewayId && data.status === "creating") throw awaitingMapping()
  const order = { ...data, orderId } as OrderRecord
  assertOrderShape(order)
  return order
}
function assertActor(order: OrderRecord, actor: Actor) {
  if (order.uid !== actor.uid || order.email.trim().toLowerCase() !== actor.email.trim().toLowerCase()) throw notFound()
}
function validateReceipt(order: OrderRecord, data: RecordData | null): Receipt | null {
  if (!data) return null
  const receipt = data as Receipt
  assertMatchingReceipt(order, receipt)
  return receipt
}
function validEventId(v: unknown): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= 250 && !/[\x00-\x20\x7f/]/.test(v)
}
function eventDoc(gateway: Gateway, mode: string, eventId: string) {
  return createHash("sha256").update(gateway + ":" + mode + ":" + eventId).digest("hex")
}
export async function readReconcileBody(request: Request, maxBytes = 16384): Promise<RecordData> {
  if (Number(request.headers.get("content-length")) > maxBytes) throw new ReconciliationError(413,"INVALID_REQUEST","Pedido inválido.")
  const raw = await request.text()
  if (Buffer.byteLength(raw) > maxBytes) throw new ReconciliationError(413,"INVALID_REQUEST","Pedido inválido.")
  let value: any
  try { value = JSON.parse(raw) } catch { throw new ReconciliationError(400,"INVALID_REQUEST","Pedido inválido.") }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ReconciliationError(400,"INVALID_REQUEST","Pedido inválido.")
  return value
}

async function loadOwnedOrder(actor: Actor, lookup: Lookup): Promise<LoadedOrder> {
  const { db } = requireDb()
  if ((lookup.orderId != null && !isOrderId(lookup.orderId)) ||
      (lookup.paymentId != null && !isPaymentId(lookup.paymentId)) ||
      (!lookup.orderId && !lookup.paymentId)) throw new ReconciliationError(400,"INVALID_ORDER_ID","Informe um identificador de pedido válido.")
  let orderId = lookup.orderId as string | undefined
  if (!orderId) {
    const mapping = docData(await db.collection("payments").doc(lookup.paymentId as string).get())
    if (!mapping || mapping.uid !== actor.uid || mapping.userId !== actor.uid || !isOrderId(mapping.orderId)) throw notFound()
    orderId = mapping.orderId
  }
  // Check the owner before surfacing any mapping, status or integrity error.
  return db.runTransaction(async tx => {
    const rawOrder = docData(await tx.get(db.collection("checkoutOrders").doc(orderId!)))
    if (!rawOrder || rawOrder.uid !== actor.uid || typeof rawOrder.email !== "string" ||
        rawOrder.email.trim().toLowerCase() !== actor.email.trim().toLowerCase()) throw notFound()
    const order = parseOrder(orderId!, rawOrder)
    if (lookup.paymentId && lookup.paymentId !== order.gatewayId) throw notFound()
    const payment = docData(await tx.get(db.collection("payments").doc(order.gatewayId)))
    assertPaymentMapping(order, payment)
    const receipt = validateReceipt(order, docData(await tx.get(db.collection("paymentReceipts").doc(order.orderId))))
    return { order, payment:payment!, receipt }
  })
}
function hasPlans(user: RecordData | null) {
  return planState(user).ready
}
async function prepareConfirmedOrder(data: LoadedOrder) {
  if (data.order.mode !== "live" || !data.order.planType || data.order.status !== "fulfilled" || data.order.requiresReview || data.receipt?.entitlementGranted !== true) return
  // Post-payment preparation cannot cancel or duplicate a confirmed payment.
  await scheduleActivationPreparation(data.order.uid, true).catch(() => {})
}
async function ownerState(data: LoadedOrder) {
  const response = publicCheckoutState(data.order, data.payment, data.receipt)
  // A live order receipt is never presented as a completed purchase in a preview.
  if (!response.test && !canReconcileLiveOrder(process.env, data.order)) {
    throw new ReconciliationError(503,"LIVE_CHECKOUT_DISABLED","Pagamentos reais não estão habilitados neste ambiente.")
  }
  if (!response.entitlementGranted) return { ...response, plansReady:false }
  await prepareConfirmedOrder(data)
  const { db } = requireDb()
  const user = docData(await db.collection("users").doc(data.order.uid).get())
  return { ...response, plansReady:hasPlans(user) }
}

async function retrieveEvidence(gateway: Gateway, paymentId: string, reversalHint?: string, trustedOrder?: OrderRecord): Promise<GatewayObservation> {
  if (!isPaymentId(paymentId) || (gateway === "stripe" && !paymentId.startsWith("pi_")) || (gateway === "asaas" && !paymentId.startsWith("pay_"))) {
    throw new ReconciliationError(400,"INVALID_PAYMENT_ID","Identificador do pagamento inválido.")
  }
  if (gateway === "stripe") {
    if (process.env.CHECKOUT_STRIPE_ENABLED !== "true") throw new ReconciliationError(410,"STRIPE_DISABLED","Pagamento por este provedor está desativado.")
    const mode = configuredCheckoutMode("stripe")
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { timeout:12000, maxNetworkRetries:0 })
    const intent = await stripe.paymentIntents.retrieve(paymentId, { expand:["latest_charge"] })
    const observation = stripeObservation(intent, reversalHint)
    if (observation.mode !== mode || observation.gatewayId !== paymentId) throw unavailable()
    return observation
  }
  const config = asaasConfig(trustedOrder ? { order: trustedOrder } : undefined)
  const data = await asaasCall(config, "/payments/" + encodeURIComponent(paymentId))
  const observation = asaasObservation(data, config.mode, reversalHint)
  if (observation.gatewayId !== paymentId) throw unavailable()
  return observation
}

// Each authorization/grant is committed together with an immutable receipt.
// Repeated and concurrent callbacks cannot grant a second term or addon.
async function reconcileEvidence(observation: GatewayObservation, actor?: Actor, webhookId?: string) {
  const { db, firebaseAuth } = requireDb()
  // In the general path, only the existing live flag permits reconciliation.
  // A controlled live order is checked independently against its persisted
  // immutable snapshot before and again inside the transaction.
  if (observation.mode === "live" && process.env.VERCEL_ENV !== "production")
    throw new ReconciliationError(503,"LIVE_CHECKOUT_DISABLED","Pagamentos reais não estão habilitados neste ambiente.")
  const paymentRef = db.collection("payments").doc(observation.gatewayId)
  // The provider reference is verified from GET, and the payment mapping must
  // independently agree. Unknown old flows never obtain an entitlement.
  const map = docData(await paymentRef.get())
  if (!map && !observation.orderId) return null
  if (!map && observation.orderId) {
    const early = docData(await db.collection("checkoutOrders").doc(observation.orderId).get())
    if (!early) return null
    // A provider webhook can race the order creator before the mapping commits.
    throw awaitingMapping()
  }
  if (!map || !isOrderId(map.orderId)) {
    if (actor) throw notFound()
    return null
  }
  const orderId = map.orderId
  const orderRef = db.collection("checkoutOrders").doc(orderId)
  const receiptRef = db.collection("paymentReceipts").doc(orderId)
  const jobRef = db.collection("postPurchaseJobs").doc(orderId)
  const preliminary = docData(await orderRef.get())
  if (!preliminary) {
    if (actor) throw notFound()
    throw awaitingMapping()
  }
  if (typeof preliminary.uid !== "string" || !preliminary.uid || preliminary.uid.includes("/")) throw new ReconciliationError(409,"ORDER_INVALID","Pedido precisa de revisão.")
  if (observation.mode === "live" && !canReconcileLiveOrder(process.env, preliminary))
    throw new ReconciliationError(503,"LIVE_CHECKOUT_DISABLED","Pagamentos reais não estão habilitados neste ambiente.")
  const userRef = db.collection("users").doc(preliminary.uid)
  const leadRef = db.collection("leads").doc(preliminary.uid)
  const evRef = webhookId ? db.collection("checkoutWebhookEvents").doc(eventDoc(observation.gateway, observation.mode, webhookId)) : null
  let account: Awaited<ReturnType<typeof firebaseAuth.getUser>> | null = null
  // Transient Auth errors must remain retryable. A deleted account is a
  // permanent inconsistency requiring review; never create/transfer an account.
  if (paidState(observation.state)) {
    try { account = await firebaseAuth.getUser(preliminary.uid) }
    catch (err: any) { if (err?.code !== "auth/user-not-found") throw unavailable() }
  }
  return db.runTransaction(async tx => {
    const order = parseOrder(orderId, docData(await tx.get(orderRef)))
    if (actor) assertActor(order, actor)
    if (order.mode === "live" && !canReconcileLiveOrder(process.env, order)) throw new ReconciliationError(503,"LIVE_CHECKOUT_DISABLED","Pagamentos reais não estão habilitados neste ambiente.")
    if (order.uid !== preliminary.uid || order.gatewayId !== observation.gatewayId) throw new ReconciliationError(409,"ORDER_INVALID","Pedido precisa de revisão.")
    const payment = docData(await tx.get(paymentRef))
    assertPaymentMapping(order, payment)
    const receipt = validateReceipt(order, docData(await tx.get(receiptRef)))
    const existingEvent = evRef ? docData(await tx.get(evRef)) : null
    if (existingEvent) {
      if (existingEvent.orderId !== orderId || existingEvent.gatewayId !== observation.gatewayId) throw new ReconciliationError(409,"EVENT_MISMATCH","Pagamento precisa de conciliação manual.")
      return { order, payment:payment!, receipt }
    }
    let user: RecordData | null = null
    let lead: RecordData | null = null
    let job: RecordData | null = null
    if (order.mode === "live" && paidState(observation.state) && !receipt) {
      user = docData(await tx.get(userRef))
      if (order.planType) lead = docData(await tx.get(leadRef))
      job = docData(await tx.get(jobRef))
    }
    let transition: Transition
    try { transition = decideFulfillment(order, observation, receipt, user, account, payment!.status, Date.now()) }
    catch (error) {
      // Evidence from the authenticated provider can expose an inconsistency
      // in our persisted mapping. Flag it; never infer a new owner or price.
      if (error instanceof ReconciliationError && ["PAYMENT_MISMATCH","RECEIPT_MISSING"].includes(error.code)) {
        transition = { orderStatus:"review_required" as const, paymentStatus:"REVIEW_REQUIRED" as const,
          requiresReview:true, reviewReason:error.code }
      } else throw error
    }
    const ts = admin.firestore.FieldValue.serverTimestamp()
    const orderPatch = { status:transition.orderStatus, requiresReview:transition.requiresReview,
      ...(transition.reviewReason ? { reviewReason:transition.reviewReason } : {}), updatedAt:ts }
    const paymentPatch = { status:transition.paymentStatus, providerStatus:observation.providerState,
      requiresReview:transition.requiresReview, ...(transition.reviewReason ? {reviewReason:transition.reviewReason} : {}),
      ...(paidState(transition.paymentStatus) && !payment!.confirmedAt ? {confirmedAt:ts} : {}), updatedAt:ts }
    // No timestamp churn from polling an unchanged payment.
    if (transition.newReceipt || order.status !== transition.orderStatus || Boolean(order.requiresReview) !== transition.requiresReview || order.reviewReason !== transition.reviewReason) tx.update(orderRef, orderPatch)
    if (transition.newReceipt || payment!.status !== transition.paymentStatus || payment!.providerStatus !== observation.providerState || Boolean(payment!.requiresReview) !== transition.requiresReview || payment!.reviewReason !== transition.reviewReason || (paidState(transition.paymentStatus) && !payment!.confirmedAt)) tx.update(paymentRef, paymentPatch)
    if (transition.newReceipt) {
      // The job and grant are committed atomically; the client cannot generate
      // an extra renewal by retrying after a timeout.
      tx.create(receiptRef, transition.newReceipt)
      if (transition.userPatch && order.mode === "live") {
        if (job) throw new ReconciliationError(409,"JOB_CONFLICT","Pagamento precisa de conciliação manual.")
        const { subscriptionExpiresAtMs, ...patch } = transition.userPatch
        tx.update(userRef, { ...patch, updatedAt:ts,
          ...(typeof subscriptionExpiresAtMs === "number" ? {
            subscriptionExpiresAt:admin.firestore.Timestamp.fromMillis(subscriptionExpiresAtMs),
            paidAt:ts, isSetupComplete:true, hasGeneratedPlans:hasPlans(user),
          } : {}) })
        if (order.planType && lead && (!lead.uid || lead.uid === order.uid) && (!lead.email || String(lead.email).trim().toLowerCase() === order.email.trim().toLowerCase())) {
          // Only update an existing lead under the same UID; no email search
          // or profile migration and no conversion counted for add-on alone.
          tx.update(leadRef, { status:"customer",stage:"cliente",hasPaid:true,userUid:order.uid,
            ...(order.controlledLiveTest ? {controlledLiveTest:true} : {}),
            planType:order.planType,planName:patch.planName,subscriptionStatus:"active",
            subscriptionExpiresAt:admin.firestore.Timestamp.fromMillis(subscriptionExpiresAtMs),
            convertedAt:lead.convertedAt ?? ts,paymentDate:ts,updatedAt:ts })
        }
        tx.create(jobRef, { version:1,uid:order.uid,orderId,gatewayId:order.gatewayId,mode:"live",status:"pending",
          needsPlans:Boolean(order.planType && !hasPlans(user)),notificationStatus:"pending",conversionStatus:"pending",
          createdAt:ts,updatedAt:ts })
      }
    }
    if (evRef) tx.create(evRef, {version:1,gateway:observation.gateway,mode:observation.mode,
      orderId,gatewayId:observation.gatewayId,processedAt:ts})
    return { order:{...order,...orderPatch} as OrderRecord, payment:{...payment,...paymentPatch}, receipt:transition.newReceipt ?? receipt }
  })
}

export async function ownedPaymentStatus(request: Request, lookup: Lookup, refresh = false) {
  const actor = await checkoutIdentity(request)
  if (actor instanceof Response) return actor
  const loaded = await loadOwnedOrder(actor, lookup)
  if (!refresh || loaded.order.requiresReview || loaded.order.status === "refunded") return reconciliationResponse(await ownerState(loaded))
  // Do not contact the other mode's provider even when a shared database
  // contains real production records.
  if (configuredCheckoutMode(loaded.order.gateway, {order:loaded.order}) !== loaded.order.mode) throw unavailable()
  const observation = await retrieveEvidence(loaded.order.gateway, loaded.order.gatewayId, undefined, loaded.order)
  const result = await reconcileEvidence(observation, actor)
  if (!result) throw notFound()
  return reconciliationResponse(await ownerState(result))
}

export async function reconcileWebhook(gateway: Gateway, paymentId: string, eventId: string, reversalHint?: string, controlledOrderId?: string) {
  if (!validEventId(eventId)) throw new ReconciliationError(400,"INVALID_EVENT","Notificação inválida.")
  const { db } = requireDb()
  let trustedOrder: OrderRecord | undefined
  if (controlledOrderId !== undefined) {
    if (gateway !== "asaas" || !isOrderId(controlledOrderId)) throw unavailable()
    const map = docData(await db.collection("payments").doc(paymentId).get())
    if (!map) throw awaitingMapping()
    if (map.orderId !== controlledOrderId) throw unavailable()
    const order = parseOrder(controlledOrderId, docData(await db.collection("checkoutOrders").doc(controlledOrderId).get()))
    if (!isControlledLiveOrder(order) || order.gatewayId !== paymentId) throw unavailable()
    assertPaymentMapping(order, map)
    trustedOrder = order
  }
  const mode = configuredCheckoutMode(gateway, trustedOrder ? { order: trustedOrder } : undefined)
  const previous = docData(await db.collection("checkoutWebhookEvents").doc(eventDoc(gateway, mode, eventId)).get())
  if (previous) {
    if (previous.gatewayId !== paymentId) throw new ReconciliationError(409,"EVENT_MISMATCH","Notificação inválida.")
    return reconciliationResponse({ accepted:true, duplicate:true })
  }
  const observation = await retrieveEvidence(gateway, paymentId, reversalHint, trustedOrder)
  const result = await reconcileEvidence(observation, undefined, eventId)
  if (result) await prepareConfirmedOrder(result)
  return reconciliationResponse({ accepted:true, ...(result ? {} : { ignored:true }) })
}

// Stripe's official signing method checks the exact raw request body and
// timestamp tolerance. Asaas's configured webhook token is separate from API key.
export function verifyAsaasToken(request: Request) {
  const configured = process.env.ASAAS_WEBHOOK_TOKEN
  if (!configured || configured.trim().length < 16) throw unavailable()
  const supplied = request.headers.get("asaas-access-token")
  if (!supplied || supplied.length > 1024 || !timingSafeEqual(createHash("sha256").update(configured).digest(), createHash("sha256").update(supplied).digest())) {
    throw new ReconciliationError(401,"INVALID_SIGNATURE","Notificação não autorizada.")
  }
}
