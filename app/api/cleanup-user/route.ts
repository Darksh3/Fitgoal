import { type NextRequest, NextResponse } from "next/server"
import { auth, adminDb } from "@/lib/firebaseAdmin"
import { requireUser } from "@/lib/require-user"
import { createHash } from "node:crypto"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    if (!body || typeof body.userId !== "string") {
      return NextResponse.json({ error: "UID obrigatório." }, { status: 400 })
    }

    const identity = await requireUser(request, body.userId)
    if (identity instanceof Response) return identity

    // Never invoke this endpoint automatically to recover from stale cache.
    if (body.confirmDelete !== true) {
      return NextResponse.json({ error: "Confirmação explícita necessária para excluir a conta." }, { status: 400 })
    }
    const now = Math.floor(Date.now() / 1000)
    if (!identity.authTime || now - identity.authTime > 300 || identity.authTime > now + 60) {
      return NextResponse.json({ error: "Entre novamente na conta antes de excluir." }, { status: 403 })
    }
    if (!adminDb || !auth) return NextResponse.json({ error: "Serviço indisponível." }, { status: 503 })

    // No delete-by-email search: an old/incorrect email must never select
    // somebody else's document or Auth account.
    const db = adminDb
    await db.runTransaction(async (tx) => {
      const userRef = db.collection("users").doc(identity.uid)
      const leadRef = db.collection("leads").doc(identity.uid)
      const userDoc = await tx.get(userRef)
      const leadDoc = await tx.get(leadRef)
      const recurringRef=db.collection("asaasRecurringLocks").doc(createHash("sha256").update("live:"+identity.uid).digest("hex"))
      const recurring=(await tx.get(recurringRef)).data()
      if(recurring&&recurring.status!=="canceled"&&recurring.status!=="expired")throw new Error("ACTIVE_RECURRING")
      const used = userDoc.data()?.trialActivatedAt || userDoc.data()?.hasTrialActivated || leadDoc.data()?.hasTrialActivated
      if (used && identity.emailVerified && identity.email) {
        const claimId = createHash("sha256").update("fitgoal-trial-v1:" + identity.email.toLowerCase().trim()).digest("hex")
        const claimRef = db.collection("trialClaims").doc(claimId)
        const claim = await tx.get(claimRef)
        if (!claim.exists) tx.create(claimRef, { activatedAt: new Date().toISOString() })
      }
      tx.delete(userRef)
      tx.delete(leadRef)
    })
    await auth.deleteUser(identity.uid)

    return NextResponse.json({
      success: true,
      message: "Conta e registros principais do UID excluídos.",
      details: { authUserDeleted: true, usedUid: identity.uid, collectionsCleared: ["users", "leads"] },
    })
  } catch(error) {
    if(error instanceof Error&&error.message==="ACTIVE_RECURRING")return NextResponse.json({error:"Cancele a renovação na aba Assinaturas e aguarde a confirmação antes de excluir sua conta."},{status:409})
    console.error("[CLEANUP] Falha ao excluir conta.")
    return NextResponse.json({ error: "Não foi possível concluir a exclusão. Entre em contato com o suporte." }, { status: 500 })
  }
}

