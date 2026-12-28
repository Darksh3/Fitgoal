/** Pure, UI-only status interpretation. Neither function grants account access. */
export type CheckoutStatus = "loading" | "success" | "pending" | "paymentConfirmed" | "error"

export function getStripeReturnStatus(
  payment: { userId?: unknown; gateway?: unknown; status?: unknown } | null | undefined,
  currentUid: string,
): CheckoutStatus {
  if (!currentUid || !payment || payment.userId !== currentUid || payment.gateway !== "stripe") return "pending"
  if (payment.status === "CONFIRMED" || payment.status === "RECEIVED") return "paymentConfirmed"
  if (payment.status === "DECLINED" || payment.status === "FAILED") return "error"
  return "pending"
}

export function getPostCheckoutStatus(
  responseOk: boolean,
  data: { received?: unknown } | null | undefined,
  embedded: boolean,
): CheckoutStatus {
  if (responseOk && data?.received === true) return "success"
  return embedded ? "pending" : "error"
}

/** An unknown price must never become a fabricated fallback purchase event. */
export function getConfirmedPurchaseValue(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null
  const numeric = Number(value)
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null
}
