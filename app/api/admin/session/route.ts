import { NextResponse } from "next/server"
import { isAdminRequest } from "@/lib/adminServerVerify"

export const dynamic = "force-dynamic"
export async function GET() {
  const authenticated = await isAdminRequest()
  return NextResponse.json({ authenticated }, { status: authenticated ? 200 : 401, headers: { "Cache-Control": "private, no-store" } })
}
