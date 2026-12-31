import { NextRequest, NextResponse } from "next/server"
import { adminDb, admin } from "@/lib/firebaseAdmin"
import { requireUser } from "@/lib/require-user"
import { scheduleActivationPreparation } from "@/lib/activation-preparation"
import { planState } from "@/lib/activation-preparation-core"
import { createHash } from "node:crypto"

export const maxDuration = 150
const TRIAL_DAYS = 7

class TrialConflict extends Error {}

function expiryOf(data: any): Date | null {
  const value = data?.subscriptionExpiresAt ?? data?.expirationDate
  const date = value?.toDate?.() ?? (value ? new Date(value) : null)
  return date instanceof Date && Number.isFinite(date.getTime()) ? date : null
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
        subscriptionStatus: "active", plan: "trial", planType: "trial", planName: "Trial gratuito", hasPaid: false,
        expirationDate: expiry.toISOString(),
        subscriptionExpiresAt: admin.firestore.Timestamp.fromDate(expiry),
        trialActivatedBy: "self", trialActivatedAt: now.toISOString(),
        leadId: leadRef.id,
      }, { merge: true })
      tx.create(trialClaimRef, { activatedAt: now.toISOString() })
      tx.set(leadRef, {
        email: cleanEmail,
        ...(phone ? { phone } : {}),
        hasTrialActivated: true, trialActivatedAt: now.toISOString(), linkedUserId: uid,
      }, { merge: true })
      return { expiry, alreadyActive: false, current }
    })

    // The entitlement is committed before generation. The server owns the
    // initial preparation job, so closing the browser doesn't cancel it.
    const existing = planState(activation.current)
    const preparation = await scheduleActivationPreparation(uid, true).catch(() => ({
      plansReady: existing.ready, status: "unavailable", emailConfigured: false, emailSent: false, canRetry: false,
    }))
    return NextResponse.json({
      success: true, ...preparation,
      message: preparation.plansReady ? "Trial ativado e planos disponíveis." : "Trial ativo. Estamos preparando seus planos.",
      userId: uid, isNewUser: false, alreadyActive: activation.alreadyActive,
      expirationDate: activation.expiry.toISOString(),
      welcomeEmailSent: preparation.emailSent,
    })
  } catch (error) {
    if (error instanceof TrialConflict) return NextResponse.json({ error: error.message }, { status: 409 })
    console.error("[start-trial] Falha ao ativar trial.")
    return NextResponse.json({ error: "Erro interno ao ativar trial." }, { status: 500 })
  }
}
