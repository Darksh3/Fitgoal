import { adminDb } from "@/lib/firebaseAdmin"
import { requireUser } from "@/lib/require-user"
import { checkoutError, checkoutResponse, readCheckoutBody } from "@/lib/checkout-orders"
export const dynamic = "force-dynamic"
export async function POST(request: Request) {
  try {
    const body = await readCheckoutBody(request)
    if (body.userId !== undefined && (typeof body.userId !== "string" || !body.userId)) return checkoutResponse({ error: "Conta inválida." }, 400)
    const actor = await requireUser(request, body.userId as string | undefined)
    if (actor instanceof Response) return actor
    if (!adminDb) return checkoutResponse({ error: "Serviço indisponível." }, 503)
    const profile = (await adminDb.collection("users").doc(actor.uid).get()).data()
    return checkoutResponse({ ebook: profile?.orderBumps?.ebook === true, protocolo: profile?.orderBumps?.protocolo === true })
  } catch (error) {
    return checkoutError(error)
  }
}
