// Server-only policy. No email, hash or offer flag is embedded in client code.
// checkoutIdentity independently verifies the Firebase token and current Auth
// account before any caller may pass an email into this policy.
import { createHash, timingSafeEqual } from "node:crypto"
type Env = Record<string, string | undefined>
export const CONTROLLED_TEST_CENTS = 100
export function controlledLiveOffer(env: Env, authenticatedEmail: string | undefined): boolean {
  if (env.VERCEL_ENV !== "production" || env.ASAAS_ENVIRONMENT !== "production" ||
      env.CHECKOUT_LIVE_ENABLED === "true" || env.CHECKOUT_LIVE_TEST_AMOUNT_CENTS !== "100" ||
      typeof authenticatedEmail !== "string" || !authenticatedEmail.trim() ||
      !/^[a-f0-9]{64}$/.test(env.CHECKOUT_LIVE_TEST_EMAIL_SHA256 ?? "")) return false
  const configured = Buffer.from(env.CHECKOUT_LIVE_TEST_EMAIL_SHA256!, "hex")
  const actual = createHash("sha256").update(authenticatedEmail.trim().toLowerCase()).digest()
  return timingSafeEqual(configured, actual)
}
// Only a previously persisted, server-owned immutable order can use this
// reconciliation exception. Never pass a client request into this predicate.
export function isControlledLiveOrder(order: Record<string, unknown> | null | undefined): boolean {
  if (!order) return false
  const bumps = order.orderBumps as Record<string, unknown> | undefined
  return order.controlledLiveTest === true && order.gateway === "asaas" && order.mode === "live" &&
    order.planType === "mensal" && order.days === 30 && order.paymentMethod === "pix" &&
    order.amountCents === CONTROLLED_TEST_CENTS && order.currency === "BRL" &&
    bumps?.ebook === false && bumps.protocolo === false
}
export function canReconcileLiveOrder(env: Env, order: Record<string, unknown>): boolean {
  return env.VERCEL_ENV === "production" &&
    (env.CHECKOUT_LIVE_ENABLED === "true" ||
      (env.ASAAS_ENVIRONMENT === "production" && isControlledLiveOrder(order)))
}
export function isRestrictedAsaasProduction(env: Env): boolean {
  return env.VERCEL_ENV === "production" && env.ASAAS_ENVIRONMENT === "production" && env.CHECKOUT_LIVE_ENABLED !== "true"
}
