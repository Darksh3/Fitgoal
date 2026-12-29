import { NextResponse } from "next/server"
import { createHmac } from "node:crypto"
import { serialize } from "cookie"
import { adminDb } from "@/lib/firebaseAdmin"
import { ADMIN_SESSION_COOKIE, ADMIN_SESSION_SECONDS, createAdminSession, safeCredentialEqual, isSameOriginAdminRequest } from "@/lib/admin-session"

const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 10
const headers = { "Cache-Control": "private, no-store" }

export async function POST(req: Request) {
  try {
    if (!isSameOriginAdminRequest(req)) return NextResponse.json({ error: "Origem não autorizada" }, { status: 403, headers })
    const expectedEmail = process.env.ADMIN_EMAIL
    const expectedPassword = process.env.ADMIN_PASSWORD
    const secret = process.env.ADMIN_JWT_SECRET
    if (!expectedEmail || !expectedPassword || !secret || !adminDb)
      return NextResponse.json({ error: "Autenticação administrativa temporariamente indisponível" }, { status: 503, headers })

    // Vercel supplies the forwarded client address. Do not store raw IPs.
    const ip = (req.headers.get("x-vercel-forwarded-for") || req.headers.get("x-real-ip") || "unknown").split(",")[0].trim()
    const key = createHmac("sha256", secret).update(ip).digest("hex")
    const ref = adminDb.collection("adminLoginRateLimits").doc(key)
    const now = Date.now()
    const allowed = await adminDb.runTransaction(async tx => {
      const data = (await tx.get(ref)).data()
      const windowEnd = typeof data?.windowEnd === "number" ? data.windowEnd : 0
      const count = windowEnd > now && Number.isInteger(data?.count) ? data!.count : 0
      if (count >= MAX_ATTEMPTS) return false
      tx.set(ref, { count: count + 1, windowEnd: windowEnd > now ? windowEnd : now + WINDOW_MS })
      return true
    })
    if (!allowed) return NextResponse.json({ error: "Muitas tentativas. Aguarde alguns minutos." }, { status: 429, headers: { ...headers, "Retry-After": "900" } })

    const body = await req.json().catch(() => null)
    const email = typeof body?.email === "string" ? body.email.trim() : ""
    const validEmail = safeCredentialEqual(email, expectedEmail)
    const validPassword = safeCredentialEqual(body?.password, expectedPassword)
    if (!validEmail || !validPassword) return NextResponse.json({ error: "Email ou senha incorretos" }, { status: 401, headers })
    const token = createAdminSession(expectedEmail)
    const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" }
    const response = NextResponse.json({ success: true }, { headers })
    response.headers.append("Set-Cookie", serialize(ADMIN_SESSION_COOKIE, token, { ...options, maxAge: ADMIN_SESSION_SECONDS }))
    response.headers.append("Set-Cookie", serialize("admin_token", "", { ...options, maxAge: 0 }))
    return response
  } catch {
    return NextResponse.json({ error: "Não foi possível autenticar. Tente novamente." }, { status: 503, headers })
  }
}
