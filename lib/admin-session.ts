import jwt from "jsonwebtoken"
import { createHash, timingSafeEqual } from "node:crypto"

export const ADMIN_SESSION_COOKIE = "fitgoal_admin_session"
export const ADMIN_SESSION_SECONDS = 8 * 60 * 60
const issuer = "fitgoal-admin"
const audience = "fitgoal-admin-panel"

export function safeCredentialEqual(value: unknown, expected: string): boolean {
  if (typeof value !== "string" || value.length > 1024 || !expected) return false
  const digest = (s: string) => createHash("sha256").update(s).digest()
  return timingSafeEqual(digest(value), digest(expected))
}

export function createAdminSession(email: string): string {
  const secret = process.env.ADMIN_JWT_SECRET
  if (!secret || !process.env.ADMIN_EMAIL) throw new Error("Admin configuration missing")
  return jwt.sign({ role: "admin", email, v: 2 }, secret, {
    algorithm: "HS256", issuer, audience, expiresIn: ADMIN_SESSION_SECONDS,
  })
}

export function verifyAdminSession(token: string | undefined): boolean {
  const secret = process.env.ADMIN_JWT_SECRET
  const email = process.env.ADMIN_EMAIL
  if (!token || !secret || !email) return false
  try {
    const p = jwt.verify(token, secret, { algorithms: ["HS256"], issuer, audience, maxAge: ADMIN_SESSION_SECONDS })
    return typeof p === "object" && p.role === "admin" && p.v === 2 &&
      typeof p.exp === "number" && typeof p.iat === "number" && safeCredentialEqual(p.email, email)
  } catch { return false }
}

// Cookie sessions are same-origin only for mutations. Non-browser requests
// without an Origin still need the verified session; browser requests from
// other origins (including sibling subdomains) are denied.
export function isSameOriginAdminRequest(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site")
  if (site && site !== "same-origin" && site !== "none") return false
  const origin = request.headers.get("origin")
  if (origin === null) return true
  try { return new URL(origin).origin === new URL(request.url).origin } catch { return false }
}
