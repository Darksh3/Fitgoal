// Shared integer-cent catalog. Browser totals are informational; the server
// derives all amounts and entitlements exclusively from this catalog.
export const PLAN_CATALOG = {
  mensal: { amountCents: 2990, previousAmountCents: 5990, days: 30, name: "Plano Mensal" },
  trimestral: { amountCents: 7990, previousAmountCents: 17990, days: 90, name: "Plano Trimestral" },
  semestral: { amountCents: 14990, previousAmountCents: 23990, days: 180, name: "Plano Semestral" },
} as const
export const ADDON_PRICE_CENTS = 1490
export type PlanType = keyof typeof PLAN_CATALOG
export type PaymentMethod = "card" | "pix" | "boleto"
export type CheckoutGateway = "stripe" | "asaas"
export type CheckoutMode = "test" | "live"
export type OrderBumps = { ebook: boolean; protocolo: boolean }
export type Selection = {
  planType: PlanType | null
  days: 0 | 30 | 90 | 180
  orderBumps: OrderBumps
  amountCents: number
  currency: "BRL"
}
export class CheckoutError extends Error {
  status: number
  code: string
  details?: { existingOrderId?: string; existingPaymentId?: string; retryNewOrder?: boolean }
  constructor(status: number, code: string, message: string, details?: CheckoutError["details"]) {
    super(message)
    this.name = "CheckoutError"
    this.status = status
    this.code = code
    this.details = details
  }
}
export function parseCheckoutSelection(input: unknown): Selection {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new CheckoutError(400, "INVALID_ORDER", "Pedido inválido.")
  const body = input as Record<string, unknown>
  const plan = body.planType ?? null
  if (plan !== null && (typeof plan !== "string" || !Object.prototype.hasOwnProperty.call(PLAN_CATALOG, plan))) {
    throw new CheckoutError(400, "INVALID_PLAN", "Plano inválido.")
  }
  const raw = body.orderBumps ?? {}
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new CheckoutError(400, "INVALID_ADDONS", "Complementos inválidos.")
  const bumps = raw as Record<string, unknown>
  for (const [key, value] of Object.entries(bumps)) {
    if (!["ebook", "protocolo"].includes(key) || typeof value !== "boolean") {
      throw new CheckoutError(400, "INVALID_ADDONS", "Complementos inválidos.")
    }
  }
  const orderBumps = { ebook: bumps.ebook === true, protocolo: bumps.protocolo === true }
  const planType = plan as PlanType | null
  if (!planType && !orderBumps.ebook && !orderBumps.protocolo) {
    throw new CheckoutError(400, "EMPTY_ORDER", "Selecione um plano ou complemento.")
  }
  const amountCents = (planType ? PLAN_CATALOG[planType].amountCents : 0)
    + ADDON_PRICE_CENTS * (Number(orderBumps.ebook) + Number(orderBumps.protocolo))
  const days = planType ? PLAN_CATALOG[planType].days : 0
  return { planType, days, orderBumps, amountCents, currency: "BRL" }
}
// Reject mismatched display values instead of silently charging an amount
// that differs from what the customer reviewed. No supplied value is used to
// create gateway amounts.
export function requireDisplayedAmount(value: unknown, expectedCents: number): void {
  if (value === undefined || value === null) return
  if ((typeof value !== "number" && typeof value !== "string") ||
      (typeof value === "string" && !/^\d+(?:\.\d{1,2})?$/.test(value)) ||
      !Number.isFinite(Number(value)) || Number(value) <= 0 ||
      Math.abs(Number(value) * 100 - expectedCents) > 1e-6) {
    throw new CheckoutError(409, "PRICE_CHANGED", "O preço deste pedido não confere. Atualize a página e revise o valor antes de concluir.")
  }
}
export function checkoutRequestId(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new CheckoutError(400, "INVALID_REQUEST_ID", "Identificador do pedido inválido.")
  }
  return value.toLowerCase()
}
export function checkoutEmail(value: unknown): string {
  if (typeof value !== "string" || value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    throw new CheckoutError(400, "INVALID_EMAIL", "E-mail inválido.")
  }
  return value.trim().toLowerCase()
}
export function requireBuyerEmail(buyer: unknown, verifiedEmail: unknown, verified: unknown): string {
  if (verified !== true || typeof verifiedEmail !== "string" || !verifiedEmail) {
    throw new CheckoutError(403, "EMAIL_VERIFICATION_REQUIRED", "Confirme o e-mail da sua conta para concluir o pedido.")
  }
  const email = checkoutEmail(buyer)
  if (email !== verifiedEmail.trim().toLowerCase()) {
    throw new CheckoutError(403, "EMAIL_MISMATCH", "Use o e-mail verificado da sua própria conta.")
  }
  return email
}
export function checkoutModeFromEnvironment(gateway: CheckoutGateway, env: Record<string, string | undefined>): CheckoutMode {
  let mode: CheckoutMode
  if (gateway === "stripe") {
    const key = env.STRIPE_SECRET_KEY
    if (key?.startsWith("sk_test_")) mode = "test"
    else if (key?.startsWith("sk_live_")) mode = "live"
    else throw new CheckoutError(503, "GATEWAY_UNAVAILABLE", "Cartão temporariamente indisponível.")
  } else {
    if (!env.ASAAS_API_KEY?.trim() || !["sandbox", "production"].includes(env.ASAAS_ENVIRONMENT || "")) {
      throw new CheckoutError(503, "GATEWAY_UNAVAILABLE", "Pix e boleto temporariamente indisponíveis.")
    }
    mode = env.ASAAS_ENVIRONMENT === "sandbox" ? "test" : "live"
  }
  if (mode === "live" && (env.VERCEL_ENV !== "production" || env.CHECKOUT_LIVE_ENABLED !== "true")) {
    throw new CheckoutError(503, "LIVE_CHECKOUT_DISABLED", "Pagamentos reais não estão habilitados neste ambiente.")
  }
  return mode
}
export type ImmutableCheckoutOrder = Selection & {
  version: 1
  uid: string
  email: string
  name: string
  gateway: CheckoutGateway
  paymentMethod: PaymentMethod
  mode: CheckoutMode
  fingerprint: string
  controlledLiveTest?: true
}
export function requireMatchingOrder(stored: unknown, expected: ImmutableCheckoutOrder): void {
  if (!stored || typeof stored !== "object") throw new CheckoutError(409, "ORDER_CONFLICT", "Pedido não disponível. Revise a compra.")
  const order = stored as Record<string, unknown>
  if (order.uid !== expected.uid) throw new CheckoutError(404, "ORDER_NOT_FOUND", "Pedido não encontrado.")
  const selected = parseCheckoutSelection(order)
  if ((order.controlledLiveTest === true) !== (expected.controlledLiveTest === true))
    throw new CheckoutError(409, "ORDER_CONFLICT", "A condição deste pedido não confere. Consulte o pedido anterior.")
  if (expected.controlledLiveTest) {
    if (selected.planType !== "mensal" || selected.days !== 30 || selected.orderBumps.ebook || selected.orderBumps.protocolo ||
        expected.gateway !== "asaas" || expected.mode !== "live" || expected.paymentMethod !== "pix" || expected.amountCents !== 100)
      throw new CheckoutError(409, "ORDER_CONFLICT", "Pedido de teste inválido.")
    selected.amountCents = 100
  }
  if (order.version !== 1 || order.email !== expected.email || order.name !== expected.name ||
    order.gateway !== expected.gateway || order.paymentMethod !== expected.paymentMethod || order.mode !== expected.mode ||
    order.fingerprint !== expected.fingerprint ||
    selected.planType !== expected.planType || selected.days !== expected.days ||
    selected.orderBumps.ebook !== expected.orderBumps.ebook || selected.orderBumps.protocolo !== expected.orderBumps.protocolo ||
    order.days !== expected.days || order.amountCents !== expected.amountCents || order.currency !== expected.currency) {
    throw new CheckoutError(409, "ORDER_CONFLICT", "Este identificador já pertence a um pedido diferente. Não gere outra cobrança sem confirmar a compra anterior.")
  }
}

// A refunded/disputed record can remain review-required: do not release the
// reservation until the owner has reconciled it. "failed" is not by itself
// proof that no money was collected.
export function priorReservationCanRelease(prior: unknown, uid: string, mode: CheckoutMode): boolean {
  if (!prior || typeof prior !== "object") return false
  const item = prior as Record<string, unknown>
  return item.version === 1 && item.uid === uid && item.mode === mode &&
    item.requiresReview !== true && (item.status === "canceled" || item.status === "fulfilled")
}

export function isGatewayId(gateway: CheckoutGateway, value: unknown): value is string {
  return typeof value === "string" && (gateway === "stripe" ? /^pi_[a-zA-Z0-9_-]{1,180}$/.test(value) : /^pay_[a-zA-Z0-9_-]{1,180}$/.test(value))
}

