import { after } from "next/server"
import { enqueueControlledAsaasWebhook, processControlledAsaasWebhook } from "@/lib/controlled-asaas-webhook"
import { handleRecurringCheckoutEvent, handleRecurringPaymentEvent, handleRecurringSubscriptionEvent } from "@/lib/recurring-server"
import { verifyAsaasToken, reconcileWebhook, reconciliationError, reconciliationResponse, readReconcileBody } from "@/lib/checkout-fulfillment"
import { isPaymentId, ReconciliationError } from "@/lib/checkout-fulfillment-core"

export const maxDuration = 150
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const refundEvents = new Set(["PAYMENT_REFUNDED","PAYMENT_PARTIALLY_REFUNDED","PAYMENT_REFUND_IN_PROGRESS","PAYMENT_REFUND_REQUESTED"])
const chargebackEvents = new Set(["PAYMENT_CHARGEBACK_REQUESTED","PAYMENT_CHARGEBACK_DISPUTE","PAYMENT_AWAITING_CHARGEBACK_REVERSAL"])
export async function POST(request: Request) {
  try {
    verifyAsaasToken(request)
    const event = await readReconcileBody(request, 256_000)
    if (typeof event.event !== "string") throw new ReconciliationError(400,"INVALID_EVENT","Notificação inválida.")
    if (event.event.startsWith("CHECKOUT_") || event.event.startsWith("SUBSCRIPTION_")) {
      if (await handleRecurringCheckoutEvent(event) || await handleRecurringSubscriptionEvent(event)) return reconciliationResponse({ accepted:true })
    }
    if (!event.event.startsWith("PAYMENT_")) return reconciliationResponse({ accepted:true,ignored:true })
    if (!isPaymentId(event.payment?.id) || !event.payment.id.startsWith("pay_") || typeof event.id !== "string") {
      throw new ReconciliationError(400,"INVALID_EVENT","Notificação inválida.")
    }
    // Treat a verified reversal notification as a reason to review even if the
    // provider's current GET has not reflected the reversal yet.
    const reversalHint = refundEvents.has(event.event) ? "ASAAS_REFUND" : chargebackEvents.has(event.event) ? "ASAAS_CHARGEBACK" : undefined
    if (process.env.VERCEL_ENV === "production" && process.env.ASAAS_ENVIRONMENT === "production") {
      const controlled=await enqueueControlledAsaasWebhook(event,reversalHint)
      if(controlled){
        if(controlled.key)after(async()=>{try{await processControlledAsaasWebhook(controlled.key!)}catch{/* durable retry */}})
        return reconciliationResponse({accepted:true})
      }
    }
    if (await handleRecurringPaymentEvent(event,reversalHint)) return reconciliationResponse({ accepted:true })
    return await reconcileWebhook("asaas", event.payment.id, event.id, reversalHint)
  } catch (error) { return reconciliationError(error) }
}
