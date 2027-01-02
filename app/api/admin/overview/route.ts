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
    const [leads, users, payments, recurring] = await Promise.all([
      adminDb.collection("leads").select("controlledLiveTest","hasPaid", "status", "stage", "createdAt", "createdAtSource", "completedAt", "quizCompletedAt", "visitedResultsAt", "visitedCheckoutAt", "trialActivatedAt", "test", "isTest", "plan", "planType","planName","livemode").limit(METRIC_SCAN_LIMIT + 1).get(),
      adminDb.collection("users").select("controlledLiveTest","plan", "planType", "planName", "test", "isTest","livemode", "hasPaid", "subscriptionStatus", "subscriptionExpiresAt", "expirationDate", "planExpiresAt", "trialExpiresAt", "trialActivatedAt", "hasTrialActivated", "subscription", "blocked", "isBlocked").limit(METRIC_SCAN_LIMIT + 1).get(),
      adminDb.collection("payments").select("controlledLiveTest","status", "value", "amount", "currency", "gateway", "asaasPaymentId", "confirmedDate", "confirmedAt", "paymentDate", "updatedAt", "createdAt", "test","isTest","planType","plan","planName","livemode").limit(METRIC_SCAN_LIMIT + 1).get(),
      adminDb.collection("asaasRecurringContracts").where("mode","==","live").select("status","amountCents","planType","lastPaidDueDate","nextDueDate","requiresReview").limit(METRIC_SCAN_LIMIT+1).get(),
    ])
    const limited = [leads, users, payments, recurring].some(s => s.size > METRIC_SCAN_LIMIT)
    // Do not silently treat a limited sample as business-wide totals.
    if (limited) return NextResponse.json({ error: "O volume de registros ultrapassou o limite de consolidação; é necessário ativar agregações incrementais." }, { status: 409, headers })
    const contracts=recurring.docs.map(d=>d.data())
    const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(now))
    const future=new Date(Date.parse(today+"T12:00:00Z")+30*86400000).toISOString().slice(0,10)
    const active=contracts.filter(c=>c.status==="active"&&c.lastPaidDueDate&&!c.requiresReview&&c.nextDueDate>=today)
    const mrr=active.reduce((sum,c)=>sum+(Number(c.amountCents)||0)/(c.planType==="semestral"?6:c.planType==="trimestral"?3:1),0)/100
    const next=active.filter(c=>typeof c.nextDueDate==="string"&&c.nextDueDate>=today&&c.nextDueDate<=future)
    return NextResponse.json({
      recurring:{active:active.length,canceled:contracts.filter(c=>c.status==="canceled"&&c.lastPaidDueDate).length,mrr,upcomingCount:next.length,upcomingValue:next.reduce((sum,c)=>sum+(Number(c.amountCents)||0),0)/100,review:contracts.filter(c=>c.requiresReview||c.status==="review"||c.status==="canceling").length},
      ...summarizeOverview(leads.docs.map(d => ({...d.data(),documentCreatedAt:d.createTime})), users.docs.map(d => d.data()), payments.docs.map(d => normalizePayment(d.id, d.data())), now, period),
      timestamp: new Date(now).toISOString(),
    }, { headers })
  } catch {
    return NextResponse.json({ error: "Não foi possível consolidar os indicadores" }, { status: 500, headers })
  }
}
