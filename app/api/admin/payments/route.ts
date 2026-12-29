import { NextRequest, NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { limitParam, METRIC_SCAN_LIMIT, normalizePayment, paymentStats } from "@/lib/admin-metrics"

export async function GET(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  if (!adminDb) return NextResponse.json({ error: "Banco de dados indisponível" }, { status: 503 })
  try {
    const { searchParams } = new URL(request.url)
    const status = searchParams.get("status")
    const limit = limitParam(searchParams.get("limit"), 100)
    const daysAgo = searchParams.get("daysAgo") === "0" ? 0 : limitParam(searchParams.get("daysAgo"), 30, 365)
    const snapshot = await adminDb.collection("payments").limit(METRIC_SCAN_LIMIT + 1).get()
    if (snapshot.size > METRIC_SCAN_LIMIT) return NextResponse.json({ error: "Limite de consolidação atingido. É necessário paginar a base." }, { status: 409 })
    const now = Date.now()
    const all = snapshot.docs.map(d => normalizePayment(d.id, d.data())).filter(p => !p.test)
    const withoutDate = all.filter(p => !p.activityDate).length
    const selected = all.filter(p => (!status || status === "all" || p.status === status) &&
      (!daysAgo || (p.activityDate && Date.parse(p.activityDate) >= now - daysAgo * 86400000 && Date.parse(p.activityDate) <= now)))
      .sort((a,b) => (b.activityDate || "").localeCompare(a.activityDate || "") || a.id.localeCompare(b.id))
    return NextResponse.json({ payments: selected.slice(0, limit), stats: paymentStats(selected), total: selected.length, partial: selected.length > limit, withoutDate, daysAgo, timestamp: new Date(now).toISOString() })
  } catch {
    return NextResponse.json({ error: "Erro ao carregar pagamentos" }, { status: 500 })
  }
}
