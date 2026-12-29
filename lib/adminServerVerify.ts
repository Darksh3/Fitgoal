import "server-only"
import { cookies } from "next/headers"
import { ADMIN_SESSION_COOKIE, verifyAdminSession } from "@/lib/admin-session"

export async function isAdminRequest() {
  const cookieStore = await cookies()
  return verifyAdminSession(cookieStore.get(ADMIN_SESSION_COOKIE)?.value)
}
