import {
  asaasCall, asaasConfig, attachAsaasCustomer, attachGatewayPayment, cancelBeforePayment,
  checkoutError, checkoutIdentity, checkoutResponse, gatewayIdFor, parseOrderBody,
  pendingOrder, readAsaasPix, readCheckoutBody, requireUsableOrder, reserveCheckoutOrder, validateAsaasPayment,
} from "@/lib/checkout-orders"
import { CheckoutError, PLAN_CATALOG } from "@/lib/checkout-catalog"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function validatedAsaasHostedUrl(value: unknown) {
  if (typeof value !== "string") throw pendingOrder()
  let url: URL
  try { url = new URL(value) } catch { throw pendingOrder() }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") ||
    !(url.hostname === "asaas.com" || url.hostname.endsWith(".asaas.com"))) throw pendingOrder()
  return url.href
}

function asaasDueDate() {
  // São Paulo business date, plus three calendar days.
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
  const date = new Date(local + "T12:00:00Z")
  date.setUTCDate(date.getUTCDate() + 3)
  return date.toISOString().slice(0, 10)
}

export async function POST(request: Request) {
  try {
    const body = await readCheckoutBody(request)
    const actor = await checkoutIdentity(request, body.clientUid)
    if (actor instanceof Response) return actor
    const config = asaasConfig({ email: actor.email })
    const { orderId, order, contact } = parseOrderBody(body, actor, "asaas", config.mode)
    const { isNew, record } = await reserveCheckoutOrder(orderId, order)
    requireUsableOrder(record)
    let payment: Record<string, any>
    let customerId = record.gatewayCustomerId

    if (record.gatewayId) {
      payment = await asaasCall(config, "/payments/" + encodeURIComponent(record.gatewayId))
    } else if (isNew) {
      // Create a new payer for this immutable checkout. Never recover a payer
      // from a lookup of arbitrary email/CPF supplied by the browser.
      try {
        const customer = await asaasCall(config, "/customers", {
          name: order.name, email: order.email, cpfCnpj: contact.cpf,
          phone: contact.phone, postalCode: contact.postalCode, addressNumber: contact.addressNumber,
          externalReference: orderId,
        })
        if (typeof customer.id !== "string" || !/^cus_[a-zA-Z0-9_]+$/.test(customer.id)) throw pendingOrder()
        customerId = customer.id
        await attachAsaasCustomer(orderId, order, customerId)
      } catch {
        // No payment submission has happened. Allow a reviewed new request,
        // unless persistence itself is uncertain.
        if (!await cancelBeforePayment(orderId, order)) throw pendingOrder()
        throw new CheckoutError(409, "ORDER_TERMINAL", "Não foi possível cadastrar o pagador. Revise os dados antes de iniciar outro pedido.", { retryNewOrder: true })
      }
      // Only the transaction's initial creator may call this POST. A network
      // error or ambiguous response is NOT retried: use externalReference GET
      // reconciliation below on subsequent calls.
      payment = await asaasCall(config, "/payments", {
        customer: customerId,
        billingType: order.paymentMethod === "pix" ? "PIX" : order.paymentMethod === "boleto" ? "BOLETO" : "CREDIT_CARD",
        value: order.amountCents / 100,
        dueDate: asaasDueDate(),
        description: order.controlledLiveTest ? "Teste controlado FitGoal - 30 dias" : order.planType ? PLAN_CATALOG[order.planType].name + " - FitGoal" : "Complementos - FitGoal",
        ...(order.controlledLiveTest ? { daysAfterDueDateToRegistrationCancellation: 0 } : {}),
        externalReference: orderId,
      })
    } else {
      // Recover only an exact single charge by immutable order reference. A
      // negative result is not proof that a delayed POST failed to create it.
      const result = await asaasCall(config, "/payments?limit=2&externalReference=" + encodeURIComponent(orderId))
      if (!Array.isArray(result.data) || result.data.length !== 1 || result.hasMore === true) throw pendingOrder()
      payment = result.data[0]
      if (!payment || typeof payment !== "object") throw pendingOrder()
    }

    validateAsaasPayment(payment, orderId, order, customerId)
    if (record.gatewayId && payment.id !== record.gatewayId) throw pendingOrder()
    if (!gatewayIdFor("asaas", payment.id)) throw pendingOrder()
    await attachGatewayPayment(orderId, order, payment.id)

    const response: Record<string, unknown> = {
      orderId, paymentId: payment.id, status: typeof payment.status === "string" ? payment.status : "PENDING",
      mode: config.mode, ...(order.controlledLiveTest ? { controlledLiveTest: true } : {}), amountCents: order.amountCents, value: order.amountCents / 100,
    }
    // An existing paid charge must never present a new payable QR / bank slip.
    if (payment.status === "CONFIRMED" || payment.status === "RECEIVED") {
      return checkoutResponse(response)
    }
    if (order.paymentMethod === "card") {
      // Asaas collects card details on its own hosted invoice page. This API
      // never ingests PAN, expiry or CVV and never submits a card for payment.
      response.invoiceUrl = validatedAsaasHostedUrl(payment.invoiceUrl)
    } else if (order.paymentMethod === "pix") {
      const qr = await readAsaasPix(config, payment.id)
      response.pixQrCode = qr.encodedImage
      response.pixCopyPaste = qr.payload
    } else {
      // Provider-hosted bank slip + official digitable line endpoint.
      const bankSlipUrl = validatedAsaasHostedUrl(payment.bankSlipUrl)
      const boleto = await asaasCall(config, "/payments/" + encodeURIComponent(payment.id) + "/identificationField")
      if (typeof boleto.identificationField !== "string" || !boleto.identificationField || boleto.identificationField.length > 100) throw pendingOrder()
      response.boletoUrl = bankSlipUrl
      response.boletoBarCode = boleto.identificationField
    }
    return checkoutResponse(response)
  } catch (error) {
    return checkoutError(error)
  }
}
