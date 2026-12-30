import { ownedPaymentStatus, reconciliationError } from "@/lib/checkout-fulfillment"

export const maxDuration = 150
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    return await ownedPaymentStatus(request, { orderId:searchParams.get("orderId"), paymentId:searchParams.get("paymentId") })
  } catch (error) { return reconciliationError(error) }
}
