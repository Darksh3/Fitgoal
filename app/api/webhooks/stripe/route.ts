import Stripe from "stripe"
import { configuredCheckoutMode } from "@/lib/checkout-orders"
import { reconcileWebhook, reconciliationError, reconciliationResponse } from "@/lib/checkout-fulfillment"
import { isPaymentId, ReconciliationError } from "@/lib/checkout-fulfillment-core"

export const maxDuration = 150
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const intentEvents = new Set(["payment_intent.succeeded","payment_intent.payment_failed","payment_intent.processing","payment_intent.canceled"])
const disputeEvents = new Set(["charge.dispute.created","charge.dispute.updated","charge.dispute.closed","charge.dispute.funds_withdrawn","charge.dispute.funds_reinstated"])
export async function POST(request: Request) {
  try {
    // Asaas is the supported provider. This legacy integration is dormant by
    // default and must never make a Stripe request unless explicitly enabled.
    if (process.env.CHECKOUT_STRIPE_ENABLED !== "true") return reconciliationResponse({ error:"Integração Stripe desativada." },410)
    const mode = configuredCheckoutMode("stripe")
    const sig = request.headers.get("stripe-signature")
    if (!sig) throw new ReconciliationError(400,"INVALID_SIGNATURE","Assinatura ausente.")
    if (Number(request.headers.get("content-length")) > 1_000_000) throw new ReconciliationError(413,"INVALID_EVENT","Notificação inválida.")
    const body = await request.text()
    if (body.length > 1_000_000) throw new ReconciliationError(413,"INVALID_EVENT","Notificação inválida.")
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { timeout:12000,maxNetworkRetries:0 })
    let event: Stripe.Event
    try { event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET!) }
    catch { throw new ReconciliationError(400,"INVALID_SIGNATURE","Notificação não autorizada.") }
    if (event.livemode !== (mode === "live") || event.account) throw new ReconciliationError(400,"INVALID_EVENT","Notificação inválida.")
    const object = event.data.object as any
    let paymentId: unknown
    let reversalHint: string | undefined
    if (intentEvents.has(event.type)) paymentId = object.id
    else if (event.type === "charge.refunded") { paymentId = object.payment_intent; reversalHint = "STRIPE_REFUND" }
    else if (disputeEvents.has(event.type)) {
      paymentId = object.payment_intent
      if (!paymentId && typeof object.charge === "string" && /^ch_[A-Za-z0-9_]+$/.test(object.charge)) {
        const charge = await stripe.charges.retrieve(object.charge)
        paymentId = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id
      }
      reversalHint = "STRIPE_DISPUTE"
    } else if (event.type === "refund.created" || event.type === "refund.updated") {
      paymentId = object.payment_intent
      reversalHint = "STRIPE_REFUND"
    } else return reconciliationResponse({ accepted:true,ignored:true })
    if (paymentId == null) return reconciliationResponse({ accepted:true,ignored:true })
    if (typeof paymentId === "object") paymentId = (paymentId as {id?:unknown}).id
    if (!isPaymentId(paymentId) || !paymentId.startsWith("pi_")) throw new ReconciliationError(400,"INVALID_EVENT","Notificação inválida.")
    return await reconcileWebhook("stripe", paymentId, event.id, reversalHint)
  } catch (error) { return reconciliationError(error) }
}
