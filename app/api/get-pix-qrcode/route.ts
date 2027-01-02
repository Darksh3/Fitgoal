import {
  asaasCall, asaasConfig, checkoutError, checkoutIdentity, checkoutResponse,
  ownedCheckoutOrder, pendingOrder, readAsaasPix, validateAsaasPayment,
} from "@/lib/checkout-orders"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  try {
    const actor = await checkoutIdentity(request)
    if (actor instanceof Response) return actor
    const { orderId, order, gatewayId } = await ownedCheckoutOrder("asaas", new URL(request.url).searchParams.get("paymentId"), actor)
    const config = asaasConfig({ order })
    if (order.mode !== config.mode || order.paymentMethod !== "pix") throw pendingOrder()
    const payment = await asaasCall(config, "/payments/" + encodeURIComponent(gatewayId))
    validateAsaasPayment(payment, orderId, order, order.gatewayCustomerId)
    if (payment.id !== gatewayId) throw pendingOrder()
    const pix = await readAsaasPix(config, gatewayId)
    return checkoutResponse(pix)
  } catch (error) {
    return checkoutError(error)
  }
}
