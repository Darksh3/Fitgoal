import { NextRequest, NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { PREMIUM_FLOW_VERSION, PREMIUM_STEP_IDS, storedQuizProfileAnswers } from "@/lib/onboarding-analytics"
import { requireUser } from "@/lib/require-user"

export async function POST(request: NextRequest) {
  try {
    const { sessionId, uid, step, totalSteps, answer, flowVersion, event } = await request.json()
    if (typeof sessionId !== "string" || !sessionId || sessionId.length > 160 || sessionId.includes("/") ||
        !Number.isInteger(step) || step < 1 || step > 30) {
      return NextResponse.json({ error:"Sessão ou passo inválido" }, { status:400 })
    }
    const premium = flowVersion === PREMIUM_FLOW_VERSION
    if (premium && (!PREMIUM_STEP_IDS.some(id=>id===step) || !["view","complete"].includes(event) ||
        (event === "complete" && step !== 30))) {
      return NextResponse.json({error:"Evento inválido"}, {status:400})
    }

    let profileAnswers: Record<string,string> = {}
    if (premium && event === "complete") {
      const identity = await requireUser(request)
      if (identity instanceof Response) return identity
      const [userDoc, leadDoc] = await Promise.all([
        adminDb.collection("users").doc(identity.uid).get(),
        adminDb.collection("leads").doc(identity.uid).get(),
      ])
      const user = userDoc.data(), lead = leadDoc.data()
      if (!userDoc.exists || !leadDoc.exists || !user?.quizData || !lead?.quizData) {
        return NextResponse.json({error:"Respostas ainda não confirmadas"},{status:409})
      }
      // The wizard persists both documents before sending completion. Limit stale
      // replays to a short window; no UID or raw profile is written to quiz_sessions.
      const fresh = (date: unknown) => typeof date === "string" && Number.isFinite(Date.parse(date))
        && Math.abs(Date.now()-Date.parse(date)) <= 10*60*1000
      if (!fresh(user.updatedAt) || !fresh(lead.updatedAt)) {
        return NextResponse.json({error:"Conclusão não confirmada nesta sessão"},{status:409})
      }
      profileAnswers = storedQuizProfileAnswers(user.quizData)
    }

    const sessionRef = adminDb.collection("quiz_sessions").doc(sessionId)
    const now = Date.now()
    const iso = new Date(now).toISOString()
    // Legacy clients keep their event contract; new clients must explicitly signal successful submission.
    const isCompleted = premium ? event === "complete" : step >= (typeof totalSteps==="number" ? totalSteps : 30)
    const completed = await adminDb.runTransaction(async tx=>{
      const snap = await tx.get(sessionRef)
      const old = snap.data() || {}
      // Never merge a previous quiz version into a new cohort.
      if (snap.exists && (old.flowVersion === PREMIUM_FLOW_VERSION) !== premium) return null
      const wasCompleted = old.completed === true
      const timestamps = old.stepTimestamps || {}
      const next: Record<string, unknown> = {
        sessionId, createdAt:old.createdAt || iso, updatedAt:iso, totalSteps:30,
        flowVersion:premium?PREMIUM_FLOW_VERSION:"legacy", lastStep:step,
        ...(premium ? { analyticsEnvironment: process.env.VERCEL_ENV || "development" } : {}),
        completed:wasCompleted || isCompleted,
        stepTimestamps:{ ...timestamps, [String(step)]: premium ? (timestamps[String(step)] ?? now) : now },
      }
      if (premium) {
        // No identity or free-text/health answers are written to the new funnel.
        if (event === "complete" && !wasCompleted) next.answers = profileAnswers
      } else {
        if (typeof uid==="string" && uid && uid.length < 160) next.uid = uid
        if (answer !== undefined && answer !== null && answer !== "") {
          next.answers = {...(old.answers || {}), [String(step)]:String(answer).slice(0,500)}
        }
      }
      tx.set(sessionRef,next,{merge:true})
      return next.completed
    })
    if (completed === null) return NextResponse.json({error:"Versão da sessão incompatível"}, {status:409})
    return NextResponse.json({success:true, sessionId, step, completed})
  } catch(error:any) {
    console.error("[QUIZ_TRACK]",error?.message)
    return NextResponse.json({error:"Erro ao registrar passo do quiz"},{status:500})
  }
}
