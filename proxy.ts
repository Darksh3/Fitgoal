import { NextRequest, NextResponse } from "next/server"
import { ADMIN_SESSION_COOKIE, isSameOriginAdminRequest, verifyAdminSession } from "@/lib/admin-session"

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname.replace(/\/$/, "")
  const isApi = path === "/api/admin" || path.startsWith("/api/admin/")
  const publicRoute = path === "/admin/login" || path === "/api/admin/login" || path === "/api/admin/logout"
  const noStore = { "Cache-Control": "private, no-store, max-age=0" }
  if (isApi && !["GET", "HEAD", "OPTIONS"].includes(request.method) && !isSameOriginAdminRequest(request)) {
    return NextResponse.json({ error: "Origem não autorizada" }, { status: 403, headers: noStore })
  }
  if (!publicRoute && !verifyAdminSession(request.cookies.get(ADMIN_SESSION_COOKIE)?.value)) {
    if (isApi) return NextResponse.json({ error: "Não autorizado" }, { status: 401, headers: noStore })
    const response = NextResponse.redirect(new URL("/admin/login", request.url))
    response.headers.set("Cache-Control", noStore["Cache-Control"])
    return response
  }
  const response = NextResponse.next()
  response.headers.set("Cache-Control", noStore["Cache-Control"])
  return response
}
export const config = { matcher: ["/admin/:path*", "/api/admin/:path*"] }
