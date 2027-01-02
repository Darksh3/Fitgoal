import { checkoutIdentity, configuredCheckoutMode, checkoutResponse } from "@/lib/checkout-orders"
import { controlledLiveOffer, CONTROLLED_TEST_CENTS } from "@/lib/controlled-live-checkout"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export async function GET(request: Request) {
  try {
    // The actual Firebase identity, not a query parameter or UI flag.
    const actor = await checkoutIdentity(request)
    if (actor instanceof Response) return actor
    try {
      configuredCheckoutMode("asaas", { email: actor.email })
      const controlled = controlledLiveOffer(process.env, actor.email)
      return checkoutResponse(controlled
        ? { available: true, controlledLiveTest: true, amountCents: CONTROLLED_TEST_CENTS, days: 30, method: "pix" }
        : { available: true, controlledLiveTest: false })
    } catch {
      if (process.env.CHECKOUT_STRIPE_ENABLED === "true") {
        try { configuredCheckoutMode("stripe"); return checkoutResponse({ available: true, controlledLiveTest: false }) } catch {}
      }
      return checkoutResponse({ available: false, controlledLiveTest: false })
    }
  } catch {
    return checkoutResponse({ available: false, controlledLiveTest: false })
  }
}
