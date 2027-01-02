import { controlledLiveOffer, isControlledLiveOrder, CONTROLLED_TEST_CENTS } from "@/lib/controlled-live-checkout"
import { createHash } from "node:crypto"
import { adminDb, admin, auth } from "@/lib/firebaseAdmin"
import { requireUser } from "@/lib/require-user"
import {
  CheckoutError, checkoutModeFromEnvironment, checkoutRequestId, parseCheckoutSelection,
  requireBuyerEmail, requireDisplayedAmount, requireMatchingOrder, priorReservationCanRelease, isGatewayId,
  type CheckoutGateway, type CheckoutMode, type ImmutableCheckoutOrder, type PaymentMethod,
} from "@/lib/checkout-catalog"

type Body = Record<string, unknown>
type OrderRecord = ImmutableCheckoutOrder & {
  status: string
  gatewayId?: string
  gatewayCustomerId?: string
  createdAt?: unknown
  requiresReview?: boolean
}
type Identity = { uid: string; email: string }
type AsaasConfig = { key: string; baseUrl: string; mode: CheckoutMode }
const ADDONS = ["ebook", "protocolo"] as const
const TERMINAL = new Set(["failed", "canceled", "refunded"])
export const ORDER_PENDING_MESSAGE = "Já existe um pedido em processamento. Não gere outra cobrança; tente consultar novamente com o mesmo identificador."

export function checkoutResponse(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } })
}
export function checkoutError(error: unknown) {
  if (error instanceof CheckoutError) return checkoutResponse({ error: error.message, code: error.code, ...error.details }, error.status)
  // Never log raw gateway replies, auth errors, payment secrets, names or CPF.
  return checkoutResponse({ error: "Não foi possível verificar o pedido. Se já iniciou o pagamento, não gere outra cobrança. Tente consultar novamente.", code: "CHECKOUT_UNAVAILABLE" }, 503)
}
export async function readCheckoutBody(request: Request): Promise<Body> {
  // The data is small and containing no card details. Fail closed on malformed requests.
  if (Number(request.headers.get("content-length")) > 16_384) throw new CheckoutError(413, "BODY_TOO_LARGE", "Pedido inválido.")
  if (!request.body) throw new CheckoutError(400, "INVALID_REQUEST", "Pedido inválido.")
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let raw = ""
  let bytes = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > 16_384) {
      await reader.cancel().catch(() => undefined)
      throw new CheckoutError(413, "BODY_TOO_LARGE", "Pedido inválido.")
    }
    raw += decoder.decode(value, { stream: true })
  }
  raw += decoder.decode()
  let value: unknown
  try { value = JSON.parse(raw) } catch { throw new CheckoutError(400, "INVALID_REQUEST", "Pedido inválido.") }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new CheckoutError(400, "INVALID_REQUEST", "Pedido inválido.")
  // Accept billing and selection only; this is not a card collection endpoint.
  const body = value as Body
  if (["creditCard", "creditCardHolderInfo", "creditCardToken", "card", "cardNumber", "cardToken", "pan", "cvv", "cvc", "ccv", "expiryMonth", "expiryYear"].some(key => Object.prototype.hasOwnProperty.call(body, key))) {
    throw new CheckoutError(400, "DIRECT_CARD_FORBIDDEN", "Dados do cartão devem ser enviados pelo formulário seguro.")
  }
  return body
}
export async function checkoutIdentity(request: Request, claimedUid?: unknown): Promise<Identity | Response> {
  if (claimedUid !== undefined && (typeof claimedUid !== "string" || !claimedUid || claimedUid.length > 128)) {
    return checkoutResponse({ error: "Conta inválida.", code: "INVALID_ACCOUNT" }, 400)
  }
  const actor = await requireUser(request, claimedUid as string | undefined)
  if (actor instanceof Response) return actor
  if (!auth || !adminDb) return checkoutResponse({ error: "Autenticação indisponível." }, 503)
  // Verify the current Auth record too: a cached token may predate an email
  // change. Never derive identity from supplied contact data or user profiles.
  const account = await auth.getUser(actor.uid)
  const email = requireBuyerEmail(account.email, actor.email, actor.emailVerified)
  requireBuyerEmail(email, account.email, account.emailVerified)
  if (account.disabled || !actor.uid || actor.uid.includes("/")) throw new CheckoutError(403, "INVALID_ACCOUNT", "Conta indisponível.")
  return { uid: actor.uid, email }
}

function buyerName(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 120 || /[\x00-\x1f\x7f]/.test(value)) {
    throw new CheckoutError(400, "INVALID_NAME", "Informe um nome válido.")
  }
  return value.trim()
}
function maskedDigits(value: unknown, min: number, max: number, label: string, optional = false) {
  if (optional && (value === undefined || value === "" || value === null)) return undefined
  if (typeof value !== "string" || value.length > 40 || /[^0-9.() +\-]/.test(value)) {
    throw new CheckoutError(400, "INVALID_CONTACT", label)
  }
  const result = value.replace(/\D/g, "")
  if (result.length < min || result.length > max) throw new CheckoutError(400, "INVALID_CONTACT", label)
  return result
}
export function parseOrderBody(body: Body, actor: Identity, gateway: CheckoutGateway, mode: CheckoutMode) {
  const orderId = checkoutRequestId(body.clientRequestId)
  const selection = parseCheckoutSelection(body)
  const controlled = gateway === "asaas" && mode === "live" && controlledLiveOffer(process.env, actor.email)
  if (controlled) {
    if (selection.planType !== "mensal" || selection.orderBumps.ebook || selection.orderBumps.protocolo || body.paymentMethod !== "pix")
      throw new CheckoutError(400, "CONTROLLED_TEST_SELECTION", "O teste controlado aceita somente Pix de R$ 1 por 30 dias, sem complementos.")
    selection.amountCents = CONTROLLED_TEST_CENTS
    // Both prices are optional for normal checkout; this limited offer must be
    // displayed and reviewed before the server accepts the payment order.
    if (body.totalPrice === undefined && body.amount === undefined)
      throw new CheckoutError(400, "PRICE_REQUIRED", "Revise o valor de R$ 1 antes de gerar o Pix.")
  }
  requireDisplayedAmount(body.amount, selection.amountCents)
  requireDisplayedAmount(body.totalPrice, selection.amountCents)
  if (body.clientUid !== undefined && body.clientUid !== actor.uid) throw new CheckoutError(403, "INVALID_ACCOUNT", "Acesso negado.")
  const buyerEmail = requireBuyerEmail(body.customerEmail ?? body.email, actor.email, true)
  // Reject contradictory aliases instead of accepting the first.
  if (body.customerEmail !== undefined && body.email !== undefined) requireBuyerEmail(body.email, actor.email, true)
  const name = buyerName(body.customerName ?? body.name)
  let paymentMethod: PaymentMethod
  let contact: { cpf?: string; phone?: string; postalCode?: string; addressNumber?: string } = {}
  if (gateway === "stripe") {
    if (body.paymentMethod !== undefined && body.paymentMethod !== "card") throw new CheckoutError(400, "INVALID_METHOD", "Método inválido.")
    paymentMethod = "card"
  } else {
    if (body.paymentMethod !== "pix" && body.paymentMethod !== "boleto" && body.paymentMethod !== "card") {
      throw new CheckoutError(400, "INVALID_METHOD", "Use Pix, boleto ou cartão na página segura Asaas.")
    }
    paymentMethod = body.paymentMethod
    const cpf = maskedDigits(body.cpf, 11, 11, "Informe os 11 dígitos do CPF.")
    const phone = maskedDigits(body.phone, 10, 11, "Informe um telefone com DDD.")
    const postalCode = maskedDigits(body.postalCode, 8, 8, "Informe um CEP válido.", true)
    const addressNumber = body.addressNumber == null || body.addressNumber === "" ? undefined :
      typeof body.addressNumber === "string" && body.addressNumber.trim().length <= 30 && !/[\x00-\x1f\x7f]/.test(body.addressNumber) ? body.addressNumber.trim() : null
    if (addressNumber === null) throw new CheckoutError(400, "INVALID_ADDRESS", "Informe um número válido.")
    contact = { cpf, phone, postalCode, addressNumber }
  }
  // Fingerprint includes billing identity fields, no raw CPF/phone is retained
  // in the checkout order, and the hash is for request equality, not identity.
  const fingerprint = createHash("sha256").update(JSON.stringify({
    orderId, uid: actor.uid, email: buyerEmail, name, gateway, paymentMethod, mode,
    ...selection, ...(controlled ? { controlledLiveTest: true } : {}), ...contact,
  })).digest("hex")
  const order: ImmutableCheckoutOrder = {
    version: 1, uid: actor.uid, email: buyerEmail, name, gateway, paymentMethod, mode,
    ...selection, ...(controlled ? { controlledLiveTest: true as const } : {}), fingerprint,
  }
  return { orderId, order, contact }
}
function checkProfile(data: Body | undefined, actor: Identity, mustExist: boolean) {
  if (!data && mustExist) throw new CheckoutError(409, "PROFILE_REQUIRED", "Conclua o cadastro do seu perfil antes de pagar.")
  if (data?.blocked === true || data?.isBlocked === true || (data?.uid && data.uid !== actor.uid)) {
    throw new CheckoutError(403, "INVALID_ACCOUNT", "Conta indisponível.")
  }
  if (data && (typeof data.email !== "string" || data.email.trim().toLowerCase() !== actor.email)) {
    throw new CheckoutError(409, "PROFILE_EMAIL_MISMATCH", "O perfil e o e-mail verificado não conferem. Revise seu cadastro antes de pagar.")
  }
}
export async function reserveCheckoutOrder(orderId: string, expected: ImmutableCheckoutOrder) {
  if (!adminDb) throw new CheckoutError(503, "DATABASE_UNAVAILABLE", "Pagamento temporariamente indisponível.")
  const db = adminDb
  const orderRef = db.collection("checkoutOrders").doc(orderId)
  const profileRef = db.collection("users").doc(expected.uid)
  // Serialize overlapping add-on AND plan requests. A pending/uncertain
  // payment cannot be duplicated by another tab, device, or payment method.
  const reserveRef = db.collection("checkoutAddonReservations").doc(createHash("sha256").update(expected.mode + ":" + expected.uid).digest("hex"))
  return await db.runTransaction(async tx => {
    const existing = await tx.get(orderRef)
    const profile = await tx.get(profileRef)
    checkProfile(profile.data(), expected, true)
    if (existing.exists) {
      requireMatchingOrder(existing.data(), expected)
      return { isNew: false, record: existing.data() as OrderRecord }
    }
    // A controlled offer may create at most one payable order for this email,
    // even if its Firebase UID was later deleted/recreated. A pre-payment
    // canceled order without gateway ID is the only safe replacement.
    const claimRef = expected.controlledLiveTest ? db.collection("controlledLiveCheckoutClaims").doc(
      createHash("sha256").update(expected.email.trim().toLowerCase()).digest("hex")) : null
    if (claimRef) {
      const claim = (await tx.get(claimRef)).data()
      if (claim) {
        const priorId = checkoutRequestId(claim.orderId)
        const prior = (await tx.get(db.collection("checkoutOrders").doc(priorId))).data()
        if (!prior || prior.controlledLiveTest !== true || prior.status !== "canceled" || prior.gatewayId || prior.requiresReview)
          throw new CheckoutError(409,"CONTROLLED_TEST_ALREADY_RESERVED","O teste já possui um pedido. Consulte o pedido anterior; não gere outra cobrança.",
            prior?.uid === expected.uid ? {existingOrderId:priorId} : undefined)
      }
    }
    if (expected.planType) {
      const recurring = (await tx.get(db.collection("asaasRecurringLocks").doc(reserveRef.id))).data()
      if (recurring && recurring.status !== "canceled" && recurring.status !== "expired") {
        throw new CheckoutError(409, "RECURRING_EXISTS", "Existe uma renovação ou pedido de assinatura em andamento. Consulte Assinaturas antes de comprar outro plano.")
      }
    }
    const selectedAddons = ADDONS.filter(key => expected.orderBumps[key])
    const requestedSlots: string[] = [...selectedAddons, ...(expected.planType ? ["plan"] : [])]
    const reservation = (await tx.get(reserveRef)).data() ?? {}
    const purchased = profile.data()?.orderBumps
    for (const key of selectedAddons) {
      if (purchased?.[key] === true) throw new CheckoutError(409, "ADDON_PURCHASED", "Este complemento já pertence à sua conta. Revise o pedido.")
    }
    const priorIds = new Set(requestedSlots.map(key => reservation[key]).filter(id => id !== undefined))
    for (const rawId of priorIds) {
      const priorId = checkoutRequestId(rawId)
      const prior = (await tx.get(db.collection("checkoutOrders").doc(priorId))).data()
      if (!priorReservationCanRelease(prior, expected.uid, expected.mode)) {
        // Return only an owner- and mode-verified previous reference.
        const ownPrior = prior?.uid === expected.uid && prior?.mode === expected.mode
        throw new CheckoutError(409, "ORDER_PENDING", "Já existe um pedido para este plano ou complemento. Consulte a compra anterior antes de gerar outra cobrança.", ownPrior ? {
          existingOrderId: priorId,
          ...(isGatewayId(prior.gateway, prior.gatewayId) ? { existingPaymentId: prior.gatewayId } : {}),
        } : undefined)
      }
    }
    const ts = admin.firestore.FieldValue.serverTimestamp()
    tx.create(orderRef, { ...expected, orderId, status: "creating", createdAt: ts, updatedAt: ts })
    if (claimRef) tx.set(claimRef, {orderId, uid:expected.uid, updatedAt:ts})
    tx.set(reserveRef, Object.fromEntries(requestedSlots.map(key => [key, orderId])), { merge: true })
    return { isNew: true, record: { ...expected, status: "creating", createdAt: new Date() } satisfies OrderRecord }
  })
}
export const gatewayIdFor = isGatewayId
export function pendingOrder() {
  return new CheckoutError(409, "ORDER_PENDING", ORDER_PENDING_MESSAGE)
}
export function requireUsableOrder(order: OrderRecord) {
  if (TERMINAL.has(order.status) || order.status === "review_required" || order.requiresReview === true) {
    throw new CheckoutError(409, "ORDER_TERMINAL", "Este pedido não pode receber outra cobrança. Confira o status da compra anterior.",
      order.status === "canceled" && !order.requiresReview ? { retryNewOrder: true } : undefined)
  }
  if (!["creating", "pending", "fulfilled"].includes(order.status)) throw pendingOrder()
  if (order.gatewayId !== undefined && !gatewayIdFor(order.gateway, order.gatewayId)) throw pendingOrder()
}
// Only used when we can prove no payment-create request was sent (e.g. failed
// to create the Asaas customer). Never mark a possibly submitted payment dead.
export async function cancelBeforePayment(orderId: string, expected: ImmutableCheckoutOrder) {
  if (!adminDb) return false
  const ref = adminDb.collection("checkoutOrders").doc(orderId)
  return await adminDb.runTransaction(async tx => {
    const snap = await tx.get(ref)
    requireMatchingOrder(snap.data(), expected)
    // Asaas payment POST is sent by the initial transaction creator only,
    // and it has not been sent from this path (customer create/attach failed).
    if (snap.data()?.status === "creating" && !snap.data()?.gatewayId) {
      tx.update(ref, { status: "canceled", updatedAt: admin.firestore.FieldValue.serverTimestamp() })
      return true
    }
    return snap.data()?.status === "canceled" && snap.data()?.requiresReview !== true
  })
}
export async function attachAsaasCustomer(orderId: string, expected: ImmutableCheckoutOrder, customerId: string) {
  if (!adminDb || !/^cus_[a-zA-Z0-9_]+$/.test(customerId)) throw pendingOrder()
  const ref = adminDb.collection("checkoutOrders").doc(orderId)
  await adminDb.runTransaction(async tx => {
    const snap = await tx.get(ref)
    requireMatchingOrder(snap.data(), expected)
    if (snap.data()?.status !== "creating" || snap.data()?.gatewayId || (snap.data()?.gatewayCustomerId && snap.data()?.gatewayCustomerId !== customerId)) throw pendingOrder()
    tx.update(ref, { gatewayCustomerId: customerId, updatedAt: admin.firestore.FieldValue.serverTimestamp() })
  })
}
// Atomically set the mapping only once. Never overwrite a webhook-set payment
// state or fulfillment receipt on retries.
export async function attachGatewayPayment(orderId: string, expected: ImmutableCheckoutOrder, gatewayId: string) {
  if (!adminDb || !gatewayIdFor(expected.gateway, gatewayId)) throw pendingOrder()
  const db = adminDb
  await db.runTransaction(async tx => {
    const orderRef = db.collection("checkoutOrders").doc(orderId)
    const paymentRef = db.collection("payments").doc(gatewayId)
    const saved = await tx.get(orderRef)
    const payment = await tx.get(paymentRef)
    const record = saved.data()
    requireMatchingOrder(record, expected)
    if (record?.gatewayId && record.gatewayId !== gatewayId) throw pendingOrder()
    if (record?.status !== "creating" && record?.gatewayId !== gatewayId) throw pendingOrder()
    if (payment.exists && (payment.data()?.orderId !== orderId || payment.data()?.userId !== expected.uid || payment.data()?.gateway !== expected.gateway || (payment.data()?.controlledLiveTest === true) !== (expected.controlledLiveTest === true))) throw pendingOrder()
    const timestamp = admin.firestore.FieldValue.serverTimestamp()
    if (!payment.exists) {
      tx.create(paymentRef, {
        version: 1, orderId, userId: expected.uid, uid: expected.uid, leadId: expected.uid,
        paymentId: gatewayId, gateway: expected.gateway,
        ...(expected.gateway === "stripe" ? { stripePaymentIntentId: gatewayId } : { asaasPaymentId: gatewayId }),
        planType: expected.planType, orderBumps: expected.orderBumps, days: expected.days,
        billingType: expected.paymentMethod === "card" ? "CREDIT_CARD" : expected.paymentMethod === "pix" ? "PIX" : "BOLETO",
        amountCents: expected.amountCents, amount: expected.amountCents / 100, value: expected.amountCents / 100,
        currency: expected.currency, test: expected.mode === "test", mode: expected.mode, ...(expected.controlledLiveTest ? { controlledLiveTest: true } : {}),
        customerEmail: expected.email, customerName: expected.name,
        status: "PENDING", source: "checkout", createdAt: timestamp, updatedAt: timestamp,
      })
    }
    if (!record?.gatewayId) {
      tx.update(orderRef, { gatewayId, status: "pending", updatedAt: timestamp })
    }
  })
}
export async function ownedCheckoutOrder(gateway: CheckoutGateway, gatewayId: unknown, actor: Identity) {
  if (!gatewayIdFor(gateway, gatewayId)) throw new CheckoutError(400, "INVALID_PAYMENT_ID", "Identificador de pagamento inválido.")
  if (!adminDb) throw new CheckoutError(503, "DATABASE_UNAVAILABLE", "Pagamento temporariamente indisponível.")
  const payment = (await adminDb.collection("payments").doc(gatewayId).get()).data()
  if (!payment || payment.userId !== actor.uid || payment.gateway !== gateway || typeof payment.orderId !== "string") {
    throw new CheckoutError(404, "ORDER_NOT_FOUND", "Pedido não encontrado.")
  }
  const orderId = checkoutRequestId(payment.orderId)
  const order = (await adminDb.collection("checkoutOrders").doc(orderId).get()).data() as OrderRecord | undefined
  if (!order || order.version !== 1 || order.uid !== actor.uid || order.email !== actor.email || order.gateway !== gateway || order.gatewayId !== gatewayId) {
    throw new CheckoutError(404, "ORDER_NOT_FOUND", "Pedido não encontrado.")
  }
  return { orderId, order, gatewayId }
}

type TrustedCheckoutAccess = { email?: string; order?: Record<string, unknown> }
export function configuredCheckoutMode(gateway: CheckoutGateway, access?: TrustedCheckoutAccess) {
  const controlled = gateway === "asaas" && process.env.VERCEL_ENV === "production" &&
    process.env.ASAAS_ENVIRONMENT === "production" && Boolean(process.env.ASAAS_API_KEY?.trim()) &&
    (controlledLiveOffer(process.env, access?.email) || isControlledLiveOrder(access?.order))
  const mode = controlled ? "live" : checkoutModeFromEnvironment(gateway, process.env)
  const webhookConfigured = gateway === "stripe" ? process.env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_") :
    (process.env.ASAAS_WEBHOOK_TOKEN?.trim().length ?? 0) >= 16
  if (!webhookConfigured) throw new CheckoutError(503, "GATEWAY_UNAVAILABLE", "Pagamento temporariamente indisponível.")
  return mode
}
export function asaasConfig(access?: TrustedCheckoutAccess): AsaasConfig {
  const mode = configuredCheckoutMode("asaas", access)
  return { mode, key: process.env.ASAAS_API_KEY!, baseUrl: mode === "test" ? "https://api-sandbox.asaas.com/v3" : "https://api.asaas.com/v3" }
}
export async function asaasCall(config: AsaasConfig, path: string, body?: Body) {
  let response: Response
  try {
    response = await fetch(config.baseUrl + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "FitGoal-Checkout/1", access_token: config.key },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
    })
  } catch {
    throw pendingOrder()
  }
  if (!response.ok) throw pendingOrder()
  const data = await response.json().catch(() => null)
  if (!data || typeof data !== "object" || Array.isArray(data)) throw pendingOrder()
  return data as Record<string, any>
}
export function validateAsaasPayment(data: Record<string, any>, orderId: string, expected: ImmutableCheckoutOrder, customerId: string | undefined) {
  if (!gatewayIdFor("asaas", data.id) || data.externalReference !== orderId || !customerId || data.customer !== customerId ||
    data.billingType !== (expected.paymentMethod === "pix" ? "PIX" : expected.paymentMethod === "boleto" ? "BOLETO" : "CREDIT_CARD") ||
    typeof data.value !== "number" || !Number.isFinite(data.value) || Math.abs(data.value * 100 - expected.amountCents) > 1e-6 ||
    (data.currency !== undefined && data.currency !== "BRL")) {
    throw pendingOrder()
  }
}
export async function readAsaasPix(config: AsaasConfig, gatewayId: string) {
  if (!gatewayIdFor("asaas", gatewayId)) throw pendingOrder()
  const data = await asaasCall(config, "/payments/" + encodeURIComponent(gatewayId) + "/pixQrCode")
  if (typeof data.encodedImage !== "string" || !data.encodedImage || data.encodedImage.length > 1_000_000 ||
      typeof data.payload !== "string" || !data.payload || data.payload.length > 2048) throw pendingOrder()
  return { encodedImage: data.encodedImage, payload: data.payload }
}
