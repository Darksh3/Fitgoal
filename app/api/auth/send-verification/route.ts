import { NextResponse } from "next/server"
import { createHash } from "node:crypto"
import { adminDb, auth } from "@/lib/firebaseAdmin"
import { requireUser } from "@/lib/require-user"
import { FITGOAL_ORIGIN } from "@/lib/fitgoal-contact"
import { sendTransactionalEmail } from "@/lib/fitgoal-email-server"

export async function POST(request: Request) {
  const identity = await requireUser(request)
  if (identity instanceof Response) return identity
  if (!identity.email || !auth || !adminDb) return NextResponse.json({ error: "Conta ou serviço indisponível." }, { status: 403 })
  const body = await request.json().catch(() => null)
  const continuation = body?.purpose === "trial" ? "/trial" : "/auth"
  const account = await auth.getUser(identity.uid).catch(() => null)
  if (!account || account.disabled || !account.email || account.email.toLowerCase() !== identity.email.toLowerCase()) return NextResponse.json({ error: "Sessão inválida." }, { status: 403 })
  if (account.emailVerified) return NextResponse.json({ success: true, alreadyVerified: true })
  if (!process.env.RESEND_API_KEY) return NextResponse.json({ error: "E-mail personalizado indisponível.", fallbackAllowed: true }, { status: 503 })
  const rateId = createHash("sha256").update(account.email.toLowerCase()).digest("hex")
  const limit = adminDb.collection("verificationEmailLimits").doc(rateId)
  const now = Date.now()
  const slot = Math.floor(now / 60000)
  try {
    const allowed = await adminDb.runTransaction(async tx => {
      const data = (await tx.get(limit)).data()
      const recent = Array.isArray(data?.times) ? data!.times.filter((v: unknown) => typeof v === "number" && v > now - 3600000) : []
      if (recent.length >= 5 || recent.some((v: number) => now - v < 60000)) return false
      tx.set(limit, { times: [...recent, now] }, { merge: false })
      return true
    })
    if (!allowed) return NextResponse.json({ error: "Aguarde antes de reenviar a confirmação." }, { status: 429 })
    // Let Firebase create the one-time code. The browser never supplies the
    // recipient or arbitrary continue URL. Firebase verifies the code.
    const link = await auth.generateEmailVerificationLink(account.email, { url: FITGOAL_ORIGIN + continuation })
    const result = await sendTransactionalEmail("verify", account.email, link, "verify-" + rateId + "-" + slot)
    if (result.sent) return NextResponse.json({ success: true })
    return NextResponse.json({ error: "Não foi possível confirmar o envio agora.", fallbackAllowed: result.rejected }, { status: 503 })
  } catch {
    // No link, email address or provider details in logs or responses.
    return NextResponse.json({ error: "Não foi possível preparar a confirmação agora.", fallbackAllowed: true }, { status: 503 })
  }
}
