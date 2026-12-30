import Stripe from "stripe"
import {
  attachGatewayPayment, checkoutError, checkoutIdentity, checkoutResponse, configuredCheckoutMode,
  parseOrderBody, pendingOrder, readCheckoutBody, requireUsableOrder, reserveCheckoutOrder, gatewayIdFor,
} from "@/lib/checkout-orders"
import { CheckoutError, PLAN_CATALOG } from "@/lib/checkout-catalog"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  // FitGoal currently uses Asaas for every payment method. This endpoint is
  // dormant unless intentionally re-enabled in a future approved rollout.
  if (process.env.CHECKOUT_STRIPE_ENABLED !== "true") {
    return checkoutResponse({ error: "Use o checkout seguro Asaas.", code: "STRIPE_DISABLED" }, 410)
  }
  try {
    const body = await readCheckoutBody(request)
    const actor = await checkoutIdentity(request, body.clientUid)
    if (actor instanceof Response) return actor
    const mode = configuredCheckoutMode("stripe")
    if (!process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.startsWith(mode === "test" ? "pk_test_" : "pk_live_")) {
      throw new CheckoutError(503, "GATEWAY_UNAVAILABLE", "O cartão não está configurado neste ambiente.")
    }
    const { orderId, order } = parseOrderBody(body, actor, "stripe", mode)
    const { record } = await reserveCheckoutOrder(orderId, order)
    requireUsableOrder(record)
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { timeout: 12_000, maxNetworkRetries: 0 })
    let intent: Stripe.PaymentIntent
    if (record.gatewayId) {
      // Resume the exact existing intent; never create a second intent.
      intent = await stripe.paymentIntents.retrieve(record.gatewayId)
    } else {
      // Stripe retains idempotency keys for at least 24h. Use only the original
      // key for a short bounded retry window; an old uncertain order requires
      // reconciliation/support rather than creation of a potentially duplicate
      // charge.
      const created = record.createdAt instanceof Date ? record.createdAt.getTime() :
        record.createdAt && typeof (record.createdAt as { toMillis?: unknown }).toMillis === "function" ?
          (record.createdAt as { toMillis: () => number }).toMillis() : Number.NaN
      if (!Number.isFinite(created) || Date.now() - created > 20 * 60 * 60 * 1000 || created > Date.now() + 60_000) throw pendingOrder()
      intent = await stripe.paymentIntents.create({
        amount: order.amountCents,
        currency: "brl",
        description: order.planType ? PLAN_CATALOG[order.planType].name + " - FitGoal" : "Complementos - FitGoal",
        receipt_email: order.email,
        metadata: { orderId },
        payment_method_types: ["card"],
      }, { idempotencyKey: "fitgoal-v1:" + orderId })
    }
    if (!gatewayIdFor("stripe", intent.id) || (record.gatewayId && intent.id !== record.gatewayId) ||
      intent.metadata.orderId !== orderId || intent.amount !== order.amountCents ||
      intent.currency.toLowerCase() !== "brl" || intent.livemode !== (mode === "live") ||
      intent.payment_method_types.length !== 1 || intent.payment_method_types[0] !== "card") {
      throw pendingOrder()
    }
    await attachGatewayPayment(orderId, order, intent.id)
    if (intent.status === "canceled") throw new CheckoutError(409, "ORDER_TERMINAL", "Este pedido foi cancelado. Confira a compra antes de gerar outra cobrança.")
    if (!intent.client_secret) throw pendingOrder()
    return checkoutResponse({
      orderId, paymentId: intent.id, paymentIntentId: intent.id, clientSecret: intent.client_secret,
      mode, amountCents: order.amountCents, value: order.amountCents / 100, status: intent.status,
    })
  } catch (error) {
    return checkoutError(error)
  }
}
