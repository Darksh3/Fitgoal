import { isAdminRequest } from "@/lib/adminServerVerify"
import { isSameOriginAdminRequest } from "@/lib/admin-session"
import { adminDb } from "@/lib/firebaseAdmin"
import { handleAsaasConnectionProbe, reserveAsaasConnectionProbe } from "@/lib/asaas-connection-diagnostic"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 15

export async function POST(request: Request) {
  return handleAsaasConnectionProbe(request, {
    env: process.env,
    authorized: isAdminRequest,
    sameOrigin: isSameOriginAdminRequest,
    reserve: async () => {
      if (!adminDb) throw new Error("Diagnostic unavailable")
      return reserveAsaasConnectionProbe(adminDb)
    },
  })
}
