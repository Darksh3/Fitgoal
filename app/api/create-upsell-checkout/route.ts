import { NextResponse } from "next/server"

// Legacy route intentionally disabled: use authenticated checkout orders.
export async function POST() {
  return NextResponse.json({ error: "Fluxo antigo desativado. Use o checkout atual." }, { status: 410, headers: { "Cache-Control": "no-store" } })
}
