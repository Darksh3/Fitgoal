import { NextRequest, NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { calculateOnboardingFunnel, calculateActualScreenFunnel, PREMIUM_FLOW_VERSION } from "@/lib/onboarding-analytics"

export async function GET(request: NextRequest) {
  try {
    if (!(await isAdminRequest())) return NextResponse.json({error:"Não autorizado"},{status:401})
    const {searchParams} = new URL(request.url)
    const daysAgo = Math.min(365,Math.max(1,Number.parseInt(searchParams.get("daysAgo")||"30",10)||30))
    const flow = searchParams.get("flow") === "legacy" ? "legacy" : PREMIUM_FLOW_VERSION
    const dateFilter = new Date()
    dateFilter.setDate(dateFilter.getDate()-daysAgo)
    const snapshot = await adminDb.collection("quiz_sessions").where("createdAt",">=",dateFilter.toISOString()).get()
    const environment = process.env.VERCEL_ENV || "development"
    const records = snapshot.docs.map(doc=>doc.data()).filter(s=>flow === "legacy" || s.analyticsEnvironment === environment)
    const result = calculateOnboardingFunnel(records,flow)
    return NextResponse.json({...result,...(flow===PREMIUM_FLOW_VERSION?{actualScreens:calculateActualScreenFunnel(records)}:{}),summary:{...result.summary,daysAgo},timestamp:new Date().toISOString()})
  } catch(error:any) {
    console.error("[QUIZ_ANALYTICS]",error?.message)
    return NextResponse.json({error:"Erro ao calcular analytics do quiz"},{status:500})
  }
}
