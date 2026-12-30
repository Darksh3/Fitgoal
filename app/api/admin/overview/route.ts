import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { METRIC_SCAN_LIMIT, normalizePayment, summarizeOverview, overviewPeriod } from "@/lib/admin-metrics"

export const dynamic = "force-dynamic"
const headers = { "Cache-Control": "private, no-store" }
export async function GET(request: Request) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Não autorizado" }, { status: 401, headers })
  if (!adminDb) return NextResponse.json({ error: "Banco de dados indisponível" }, { status: 503, headers })
  const now=Date.now()
  let period: ReturnType<typeof overviewPeriod>
  try { period=overviewPeriod(new URL(request.url).searchParams,now) } catch(e) { return NextResponse.json({error:e instanceof Error?e.message:"Período inválido"},{status:400,headers}) }
  try {
    const [leads, users, payments] = await Promise.all([
      adminDb.collection("leads").select("hasPaid", "status", "stage", "createdAt", "createdAtSource", "completedAt", "quizCompletedAt", "visitedResultsAt", "visitedCheckoutAt", "trialActivatedAt", "test", "isTest", "plan", "planType","planName","livemode").limit(METRIC_SCAN_LIMIT + 1).get(),
      adminDb.collection("users").select("plan", "planType", "planName", "test", "isTest","livemode", "hasPaid", "subscriptionStatus", "subscriptionExpiresAt", "expirationDate", "planExpiresAt", "blocked", "isBlocked").limit(METRIC_SCAN_LIMIT + 1).get(),
      adminDb.collection("payments").select("status", "value", "amount", "currency", "gateway", "asaasPaymentId", "confirmedDate", "confirmedAt", "paymentDate", "updatedAt", "createdAt", "test","isTest","planType","plan","planName","livemode").limit(METRIC_SCAN_LIMIT + 1).get(),
    ])
    const limited = [leads, users, payments].some(s => s.size > METRIC_SCAN_LIMIT)
    // Do not silently treat a limited sample as business-wide totals.
    if (limited) return NextResponse.json({ error: "O volume de registros ultrapassou o limite de consolidação; é necessário ativar agregações incrementais." }, { status: 409, headers })
    return NextResponse.json({
      ...summarizeOverview(leads.docs.map(d => ({...d.data(),documentCreatedAt:d.createTime})), users.docs.map(d => d.data()), payments.docs.map(d => normalizePayment(d.id, d.data())), now, period),
      timestamp: new Date(now).toISOString(),
    }, { headers })
  } catch {
    return NextResponse.json({ error: "Não foi possível consolidar os indicadores" }, { status: 500, headers })
  }
}
