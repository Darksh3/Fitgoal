import { NextResponse } from "next/server"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { adminDb, auth } from "@/lib/firebaseAdmin"
import { checkoutReadiness } from "@/lib/checkout-readiness"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const headers = { "Cache-Control": "private, no-store" }

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Não autorizado" }, { status: 401, headers })
  return NextResponse.json(checkoutReadiness(process.env, Boolean(adminDb && auth)), { headers })
}
