import { recurringConfigured } from "./recurring-core.ts"
import { checkoutModeFromEnvironment, CheckoutError } from "./checkout-catalog.ts"

/** A configuration-only diagnostic. It must never return credential values,
 * call gateways, create charges, or claim that a webhook was delivered. */
export function checkoutReadiness(env: Record<string, string | undefined>, firebaseAvailable: boolean) {
  const asaasMode = env.ASAAS_ENVIRONMENT === "sandbox" ? "sandbox" :
    env.ASAAS_ENVIRONMENT === "production" ? "production" : "not_configured"
  const keyPresent = Boolean(env.ASAAS_API_KEY?.trim())
  const webhookPresent = (env.ASAAS_WEBHOOK_TOKEN?.trim().length ?? 0) >= 16
  const deployment = env.VERCEL_ENV === "production" ? "production" :
    env.VERCEL_ENV === "preview" ? "preview" : "local"
  const liveOptIn = env.CHECKOUT_LIVE_ENABLED === "true"
  const blocked: string[] = []
  if (!keyPresent) blocked.push("ASAAS_API_KEY_MISSING")
  if (asaasMode === "not_configured") blocked.push("ASAAS_ENVIRONMENT_INVALID")
  if (!webhookPresent) blocked.push("ASAAS_WEBHOOK_TOKEN_MISSING")
  if (!firebaseAvailable) blocked.push("FIREBASE_UNAVAILABLE")
  try {
    checkoutModeFromEnvironment("asaas", env)
  } catch (error) {
    if (error instanceof CheckoutError && error.code === "LIVE_CHECKOUT_DISABLED") blocked.push("LIVE_CHECKOUT_DISABLED")
    else if (!blocked.length) blocked.push("GATEWAY_UNAVAILABLE")
  }
  const stripeServer = env.CHECKOUT_STRIPE_ENABLED === "true"
  const stripeClient = env.NEXT_PUBLIC_CHECKOUT_STRIPE_ENABLED === "true"
  return {
    deployment, asaasMode, keyPresent, webhookPresent, firebaseAvailable, liveOptIn,
    status: blocked.length ? "blocked" as const : "configuration_present" as const,
    blocked, stripeStatus: stripeServer && stripeClient ? "enabled" as const :
      stripeServer || stripeClient ? "flags_mismatch" as const : "standby" as const,
    recurringStatus: firebaseAvailable && recurringConfigured(env) ? "configured" : "standby",
    reminderConfigured: Boolean(env.RESEND_API_KEY?.trim() && (env.CRON_SECRET?.trim().length??0)>=16),
    verification: "configuration_only" as const,
    webhookPath: "/api/webhooks/asaas",
  }
}
