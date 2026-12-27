import { NextRequest, NextResponse } from "next/server"
import { adminDb, admin } from "@/lib/firebaseAdmin"
import { requireUser } from "@/lib/require-user"
import { generatePlansForAuthorizedUser } from "@/lib/server-plan-generation"
import { Resend } from "resend"
import { createHash } from "node:crypto"

export const maxDuration = 150
const TRIAL_DAYS = 7

class TrialConflict extends Error {}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!)
}

function expiryOf(data: any): Date | null {
  const value = data?.subscriptionExpiresAt ?? data?.expirationDate
  const date = value?.toDate?.() ?? (value ? new Date(value) : null)
  return date instanceof Date && Number.isFinite(date.getTime()) ? date : null
}

function planPresent(plan: any, kind: "diet" | "workout"): boolean {
  const items = kind === "diet" ? plan?.meals : plan?.days
  return Array.isArray(items) && items.length > 0
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    if (!body || typeof body.uid !== "string" || typeof body.email !== "string") {
      return NextResponse.json({ error: "UID e email são obrigatórios." }, { status: 400 })
    }

    const identity = await requireUser(request, body.uid)
    if (identity instanceof Response) return identity
    const cleanEmail = body.email.toLowerCase().trim()
    if (!identity.email || identity.email.toLowerCase() !== cleanEmail || !identity.emailVerified) {
      return NextResponse.json({ error: "Confirme o email da sua conta antes de ativar o teste." }, { status: 403 })
    }

    if (!adminDb) return NextResponse.json({ error: "Serviço indisponível." }, { status: 503 })
    const db = adminDb
    const uid = identity.uid
    const displayName = typeof body.name === "string" && body.name.trim()
      ? body.name.trim().slice(0, 120) : cleanEmail.split("@")[0]
    const phone = typeof body.phone === "string" ? body.phone.replace(/\D/g, "").slice(0, 20) : ""
    const userRef = db.collection("users").doc(uid)
    const leadRef = db.collection("leads").doc(uid)
    // Durable trial eligibility marker, independent of mutable user/lead records.
    // The collection is server-only under the default deny Firestore rule.
    const claimId = createHash("sha256").update("fitgoal-trial-v1:" + cleanEmail).digest("hex")
    const trialClaimRef = db.collection("trialClaims").doc(claimId)

    // All eligibility reads and the two writes are one transaction. Never create,
    // reset a password for, migrate, or overwrite a record selected only by email.
    const activation = await db.runTransaction(async (tx) => {
      const userSnap = await tx.get(userRef)
      const leadSnap = await tx.get(leadRef)
      const claimSnap = await tx.get(trialClaimRef)
      const priorLeads = await tx.get(db.collection("leads").where("email", "==", cleanEmail))
      const priorUsers = await tx.get(db.collection("users").where("email", "==", cleanEmail))
      const current = userSnap.data() || {}
      const lead = leadSnap.data() || {}
      const now = new Date()
      const currentExpiry = expiryOf(current)
      if (current.uid && current.uid !== uid) throw new TrialConflict("Os dados da conta precisam de revisão pelo suporte.")
      if (current.hasPaid === true || (current.subscriptionStatus === "active" && current.plan && current.plan !== "trial")) {
        throw new TrialConflict("Sua conta já possui um plano ativo.")
      }

      if (current.trialActivatedAt && current.plan === "trial" && currentExpiry && currentExpiry > now) {
        if (!claimSnap.exists) tx.create(trialClaimRef, { activatedAt: current.trialActivatedAt })
        return { expiry: currentExpiry, alreadyActive: true, current }
      }

      if (claimSnap.exists || current.trialActivatedAt || current.hasTrialActivated || lead.hasTrialActivated ||
          priorLeads.docs.some((doc) => doc.data().hasTrialActivated === true) ||
          priorUsers.docs.some((doc) => doc.id !== uid && (doc.data().trialActivatedAt || doc.data().hasTrialActivated))) {
        throw new TrialConflict("Você já utilizou seu trial gratuito.")
      }

      if (priorUsers.docs.some((doc) => doc.id !== uid)) {
        throw new TrialConflict("Existem dados antigos para este email. Entre em contato com o suporte para vinculação segura.")
      }
      if (lead.linkedUserId && lead.linkedUserId !== uid) {
        throw new TrialConflict("Existem dados antigos que precisam de revisão pelo suporte.")
      }

      const quiz = current.quizData || lead.quizData || lead.quizAnswers
      if (!quiz || typeof quiz !== "object" || Object.keys(quiz).length === 0) {
        throw new TrialConflict("Conclua o quiz na sua conta antes de iniciar o teste gratuito.")
      }
      const expiry = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000)
      tx.set(userRef, {
        uid, email: cleanEmail, name: displayName,
        ...(phone ? { phone } : {}),
        ...(current.quizData ? {} : { quizData: quiz }),
        subscriptionStatus: "active", plan: "trial", hasPaid: false,
        expirationDate: expiry.toISOString(),
        subscriptionExpiresAt: admin.firestore.Timestamp.fromDate(expiry),
        trialActivatedBy: "self", trialActivatedAt: now.toISOString(),
        leadId: leadRef.id,
      }, { merge: true })
      tx.create(trialClaimRef, { activatedAt: now.toISOString() })
      tx.set(leadRef, {
        email: cleanEmail,
        hasTrialActivated: true, trialActivatedAt: now.toISOString(), linkedUserId: uid,
      }, { merge: true })
      return { expiry, alreadyActive: false, current }
    })

    const current = activation.current
    const hasDiet = planPresent(current.dietPlan, "diet") || planPresent(current.plans?.dietPlan, "diet")
    const hasWorkout = planPresent(current.workoutPlan, "workout") || planPresent(current.plans?.workoutPlan, "workout")
    let plansReady = hasDiet && hasWorkout
    let plansStatus = { diet: hasDiet ? "preserved" : "unknown", workout: hasWorkout ? "preserved" : "unknown" }
    if (!plansReady && !request.signal.aborted) {
      const controller = new AbortController()
      const cancel = () => controller.abort()
      request.signal.addEventListener("abort", cancel, { once: true })
      const timeout = setTimeout(cancel, 105_000)
      try {
        if (request.signal.aborted) cancel()
        const scope = hasDiet ? "workout" : hasWorkout ? "diet" : "both"
        const result = await generatePlansForAuthorizedUser(uid, controller.signal, scope)
        const payload = await result.json().catch(() => null)
        plansReady = payload?.plansReady === true
        if (payload?.plansStatus) {
          plansStatus = {
            diet: String(payload.plansStatus.diet ?? plansStatus.diet),
            workout: String(payload.plansStatus.workout ?? plansStatus.workout),
          }
        }
      } catch {
        console.warn("[TRIAL] Assinatura ativa; geração ainda não concluída.")
      } finally {
        clearTimeout(timeout)
        request.signal.removeEventListener("abort", cancel)
      }
    }

    let welcomeEmailSent = false
    if (!activation.alreadyActive && process.env.RESEND_API_KEY && !request.signal.aborted) {
      try {
        const resend = new Resend(process.env.RESEND_API_KEY)
        const result = await resend.emails.send({
          from: "FitGoal <noreply@fitgoal.com.br>",
          replyTo: "suporte@fitgoal.com.br",
          to: cleanEmail,
          subject: "Seu trial gratuito de 7 dias foi ativado!",
          html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;background:#0f172a;color:#fff;padding:32px;border-radius:12px">
            <h1 style="color:#84cc16">FitGoal</h1>
            <h2>Olá, ${escapeHtml(displayName)}!</h2>
            <p>Seu trial gratuito de 7 dias está ativo até ${activation.expiry.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.</p>
            <p>${plansReady ? "Seus planos estão disponíveis." : "A geração dos planos ainda não foi concluída. Consulte seu painel para verificar ou gerar os planos pendentes."}</p>
            <p>Acesse o FitGoal usando o email e a senha que você cadastrou. Caso precise, use “Esqueceu a senha?” na tela de login.</p>
            <p>Equipe FitGoal</p>
          </div>`,
        })
        welcomeEmailSent = !result.error
      } catch {
        console.warn("[TRIAL] Email de boas-vindas não enviado.")
      }
    }

    return NextResponse.json({
      success: true, plansReady, plansStatus,
      message: plansReady ? "Trial ativado e planos disponíveis." : "Trial ativo. Existem planos pendentes; confira seu painel.",
      userId: uid,
      isNewUser: false, // Authentication UID already exists; no account was created here.
      alreadyActive: activation.alreadyActive,
      expirationDate: activation.expiry.toISOString(),
      welcomeEmailSent,
    })
  } catch (error) {
    if (error instanceof TrialConflict) return NextResponse.json({ error: error.message }, { status: 409 })
    console.error("[start-trial] Falha ao ativar trial.")
    return NextResponse.json({ error: "Erro interno ao ativar trial." }, { status: 500 })
  }
}
