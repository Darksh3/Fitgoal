import { NextResponse } from "next/server"
import { serialize } from "cookie"
import { ADMIN_SESSION_COOKIE, isSameOriginAdminRequest } from "@/lib/admin-session"

export async function POST(request: Request) {
  const headers = { "Cache-Control": "private, no-store" }
  if (!isSameOriginAdminRequest(request)) return NextResponse.json({ error: "Origem não autorizada" }, { status: 403, headers })
  const response = NextResponse.json({ success: true }, { headers })
  for (const name of [ADMIN_SESSION_COOKIE, "admin_token"]) {
    response.headers.append("Set-Cookie", serialize(name, "", {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0,
    }))
  }
  return response
}
