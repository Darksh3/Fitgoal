import { ownedPaymentStatus, readReconcileBody, reconciliationError } from "@/lib/checkout-fulfillment"

export const maxDuration = 150
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  try {
    const body = await readReconcileBody(request)
    // Payment/grant amounts and identity come from authenticated provider
    // evidence and the server's persisted order, never client parameters.
    return await ownedPaymentStatus(request, { orderId:body.orderId, paymentId:body.paymentId }, true)
  } catch (error) { return reconciliationError(error) }
}
