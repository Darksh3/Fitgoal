import { NextRequest, NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { leadRegistrationDate, leadFunnelFlags, limitParam, METRIC_SCAN_LIMIT } from "@/lib/admin-metrics"

export async function GET(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  if (!adminDb) return NextResponse.json({ error: "Banco de dados indisponível" }, { status: 503 })
  try {
    const { searchParams } = new URL(request.url)
    const campaign = searchParams.get("campaign")
    const allTime=searchParams.get("daysAgo")==="all"
    const daysAgo = limitParam(searchParams.get("daysAgo"), 30, 365)
    const snapshot = await adminDb.collection("leads").select("controlledLiveTest","createdAt","createdAtSource","completedAt","quizCompletedAt","quizCompleted","visitedResultsAt","visitedCheckoutAt","trialActivatedAt","hasTrialActivated","stage","status","hasPaid","visitedCheckout","visitedResults","utm_campaign","test","isTest","plan","planType","planName","livemode").limit(METRIC_SCAN_LIMIT+1).get()
    if (snapshot.size > METRIC_SCAN_LIMIT) return NextResponse.json({ error: "Limite de consolidação atingido." }, { status: 409 })
    const now = Date.now()
    const all = snapshot.docs.filter(d=>d.data().controlledLiveTest!==true).map(d => ({...d.data(),documentCreatedAt:d.createTime}))
    const missingDates = all.filter(l => !leadRegistrationDate(l,now).date).length
    const recoveredDates=all.filter(l=>leadRegistrationDate(l,now).source==="activity").length
    const inPeriod = all.filter(l => {
      const date = leadRegistrationDate(l,now).date
      return allTime || (date && Date.parse(date) >= now - daysAgo * 86400000 && Date.parse(date) <= now)
    })
    const paid = (l:any)=>leadFunnelFlags(l).paid
    const checkout = (l:any)=>leadFunnelFlags(l).checkout
    const completed = (l:any)=>leadFunnelFlags(l).completed
    const started = (l:any)=>leadFunnelFlags(l).started
    const source = (l: any) => typeof l.utm_campaign === "string" && l.utm_campaign.trim() ? l.utm_campaign : "Sem campanha registrada"
    const selected = campaign ? inPeriod.filter(l => source(l) === campaign) : inPeriod
    const funnel = {total_leads:selected.length, quiz_started:selected.filter(started).length, quiz_completed:selected.filter(completed).length,checkout_started:selected.filter(checkout).length,payment_completed:selected.filter(paid).length,trial_activated:selected.filter(l=>leadFunnelFlags(l).trial).length}
    const rate = (a: number,b: number) => b ? (a/b*100).toFixed(1) : "—"
    const campaigns = new Map<string,{total:number,paid:number}>()
    for (const l of inPeriod) {
      const key=source(l);const row=campaigns.get(key)||{total:0,paid:0}
      row.total++; if(paid(l))row.paid++; campaigns.set(key,row)
    }
    return NextResponse.json({
      funnel,
      conversions:{quiz_start_rate:rate(funnel.quiz_started,funnel.total_leads),quiz_completion_rate:rate(funnel.quiz_completed,funnel.quiz_started),checkout_rate:rate(funnel.checkout_started,funnel.quiz_completed),payment_rate:rate(funnel.payment_completed,funnel.checkout_started)},
      campaigns:[...campaigns].map(([name,data])=>({name,...data,rate:rate(data.paid,data.total)})),
      missingDates, recoveredDates, allTime, timestamp:new Date(now).toISOString(),
    })
  } catch { return NextResponse.json({ error: "Erro ao calcular funil" }, { status: 500 }) }
}
