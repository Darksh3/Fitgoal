import { NextResponse } from "next/server"
import { adminDb, auth, admin } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { Resend } from "resend"
import { createHash, randomBytes } from "node:crypto"
import { generatePlansForAuthorizedUser } from "@/lib/server-plan-generation"
import { accessStatus, expirationDate as accountExpiry } from "@/lib/admin-metrics"
import { hasSavedQuiz } from "@/lib/trial-journey"

export const maxDuration = 120
type RecordData = Record<string, any>
class TrialConflict extends Error {}
const clean = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase() : ""
const cleanUid = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 128 && !value.includes("/")
const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] ?? char),
)
const freePlanNames = new Set(["trial", "trial gratuito", "trial-gratuito", "trial_gratuito", "free trial", "free_trial", "free-trial", "teste gratuito", "free", "gratis", "gratuito", "teste", "none", "sem plano"])
const trialPlanNames = new Set(["trial", "trial gratuito", "trial-gratuito", "trial_gratuito", "free trial", "free_trial", "free-trial", "teste gratuito"])
const paidHint = (record: RecordData) => record.hasPaid === true || record.isPremium === true ||
  record.status === "customer" || record.stage === "cliente" ||
  Boolean(record.stripeCustomerId || record.asaasPaymentId ||
    [record.planType, record.plan, record.planName].some(value =>
      typeof value === "string" && value.trim() && !freePlanNames.has(clean(value))))
const trialHint = (record: RecordData) => record.hasTrialActivated === true ||
  Boolean(record.trialActivatedAt) || [record.plan,record.planType,record.planName].some(value=>trialPlanNames.has(clean(value)))
const currentExpiry = (record: RecordData) => accountExpiry(record)
const blocked = (record: RecordData) => record.blocked === true || record.isBlocked === true
const priorEntitlement = (record: RecordData) => paidHint(record) || trialHint(record) ||
  Boolean(currentExpiry(record)) || clean(record.subscriptionStatus) === "active"
const eligibleExtension = (record: RecordData) => !blocked(record) &&
  ["active", "expired"].includes(clean(record.subscriptionStatus)) &&
  Boolean(currentExpiry(record)) && (paidHint(record) || trialHint(record))
const hasPlans = (record: RecordData) =>
  [record.dietPlan, record.plans?.dietPlan].some(plan => Array.isArray(plan?.meals) && plan.meals.length > 0) &&
  [record.workoutPlan, record.plans?.workoutPlan].some(plan => Array.isArray(plan?.days) && plan.days.length > 0)
const quizKeys = ["goal", "weight", "height", "age", "gender", "activityLevel", "workoutTime", "workoutDays", "workoutLocation", "dietaryRestrictions", "targetWeight", "fitnessLevel"]

async function getAuthByEmail(email: string) {
  try { return await auth.getUserByEmail(email) }
  catch (error: any) {
    if (error?.code === "auth/user-not-found") return null
    throw error
  }
}

export async function POST(request: Request) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  if (!adminDb || !auth) return NextResponse.json({ error: "Serviço indisponível" }, { status: 503 })
  try {
    const body = await request.json()
    const { action, userId: requestedUid, days } = body || {}
    const email = clean(body?.email)
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Email inválido" }, { status: 400 })
    }
    if (requestedUid != null && !cleanUid(requestedUid)) {
      return NextResponse.json({ error: "Identificador inválido" }, { status: 400 })
    }
    if (!["lookup", "send-email", "activate", "extend"].includes(action)) {
      return NextResponse.json({ error: "Ação inválida" }, { status: 400 })
    }
    const trialDays = days === undefined ? 15 : typeof days === "number" ? days : typeof days === "string" && /^\d+$/.test(days) ? Number(days) : NaN
    if (["activate", "extend"].includes(action) && (!Number.isInteger(trialDays) || trialDays < 1 || trialDays > 90)) {
      return NextResponse.json({ error: "Informe de 1 a 90 dias." }, { status: 400 })
    }
    const users = adminDb.collection("users")
    const leads = adminDb.collection("leads")
    const userQuery = users.where("email", "==", email).limit(2)
    const leadQuery = leads.where("email", "==", email).limit(51)
    const claimId = createHash("sha256").update("fitgoal-trial-v1:" + email).digest("hex")
    const claimRef = adminDb.collection("trialClaims").doc(claimId)
    const [authUser, userMatches, leadMatches, claim] = await Promise.all([
      getAuthByEmail(email), userQuery.get(), leadQuery.get(), claimRef.get(),
    ])
    if (userMatches.size > 1 || leadMatches.size > 50) throw new TrialConflict("Há registros duplicados ou indeterminados para o email; revise a vinculação.")
    const matchedUserId = userMatches.docs[0]?.id || null
    if (matchedUserId && authUser && matchedUserId !== authUser.uid) throw new TrialConflict("UID divergente; revise a vinculação antes de alterar o acesso.")
    const userId = authUser?.uid || matchedUserId || null
    if (requestedUid && requestedUid !== userId) throw new TrialConflict("O UID informado não pertence ao email consultado.")
    const userDoc = userId ? await users.doc(userId).get() : null
    const current = userDoc?.data() || {}
    if ((current.uid && current.uid !== userId) || (current.email && clean(current.email) !== email)) {
      throw new TrialConflict("Dados da conta divergentes; revise a vinculação.")
    }
    const leadDoc = leadMatches.docs[0]
    const lead = leadDoc?.data() || {}
    const paid = paidHint(current) || leadMatches.docs.some(doc => paidHint(doc.data()))
    const previouslyTrial = claim.exists || trialHint(current) || leadMatches.docs.some(doc => trialHint(doc.data()))
    const name = current.name || lead.name || lead.firstName || authUser?.displayName || null
    const quiz = current.quizData || lead.quizData || lead.quizAnswers || Object.fromEntries(quizKeys.filter(key => lead[key] != null).map(key => [key, lead[key]]))

    if (action === "lookup") {
      return NextResponse.json({
        found: Boolean(leadDoc || userId), leadId: leadDoc?.id || null, userId,
        email, name, quizData: quiz, hasPaid: paid,
        hasTrialActivated: previouslyTrial || (!paid && priorEntitlement(current)),
        expirationDate: currentExpiry(current),
        accessStatus: accessStatus(current, Date.now()),
        authState: !authUser ? "unlinked" : authUser.disabled ? "blocked" : authUser.emailVerified ? "verified" : "unverified",
        quizComplete: hasSavedQuiz({quizData:quiz}),
      })
    }

    if (action === "send-email") {
      if (!requestedUid || !authUser || authUser.uid !== requestedUid ||
          !userDoc?.exists || clean(current.email) !== email || authUser.disabled ||
          !eligibleExtension(current) || Date.parse(currentExpiry(current)!) <= Date.now()) {
        throw new TrialConflict("Envio permitido apenas ao titular de uma conta com acesso ativo e vínculo confirmado.")
      }
      const appUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "https://fitgoal.com.br"
      const loginUrl = new URL("/auth", appUrl)
      if (loginUrl.protocol !== "https:") throw new TrialConflict("URL de login inválida.")
      const expiryLabel = new Date(currentExpiry(current)!).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
      const emailHtml = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#fff;padding:32px;border-radius:12px">
          <img src="https://fitgoal.com.br/brand/logo-primary.png" alt="FitGoal" width="150" style="display:block;max-width:100%;height:auto;margin-bottom:20px">
          <h2>Olá${name ? ", " + escapeHtml(name) : ""}!</h2>
          <p>Seu acesso ao FitGoal está ativo até <strong style="color:#84cc16">${escapeHtml(expiryLabel)}</strong>.</p>
          <p>Email: ${escapeHtml(email)}</p>
          <p>Use sua senha pessoal. Se não tiver uma, utilize “Esqueceu a senha?” na tela de login. Não enviamos senhas por email.</p>
          <p><a href="${escapeHtml(loginUrl.toString())}" style="display:inline-block;padding:14px 32px;background:#84cc16;color:#111827;font-weight:bold;border-radius:8px">Acessar Minha Conta</a></p>
          <p style="color:#94a3b8">Equipe FitGoal · suporte@fitgoal.com.br</p>
        </div>`
      const emailRes = await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: "FitGoal <noreply@fitgoal.com.br>", replyTo: "suporte@fitgoal.com.br",
        to: email, subject: "Seu acesso ao FitGoal está ativo!", html: emailHtml,
      })
      if (emailRes.error) return NextResponse.json({ error: "Não foi possível enviar o email." }, { status: 502 })
      return NextResponse.json({ success: true, emailId: emailRes.data?.id })
    }

    if (authUser?.disabled || blocked(current)) throw new TrialConflict("Conta bloqueada; revise o acesso antes de continuar.")
    if (action === "activate" && (paid || previouslyTrial || priorEntitlement(current))) {
      throw new TrialConflict("Já existe histórico de assinatura ou trial. Utilize a extensão quando elegível.")
    }
    if (action === "extend" && (!authUser || !userDoc?.exists || !eligibleExtension(current))) {
      throw new TrialConflict("A conta não tem um plano elegível para extensão; revise os registros.")
    }
    // Never adopt an anonymous or unrelated UID or recreate an orphan user by email.
    if (!authUser && matchedUserId) throw new TrialConflict("A conta não possui um vínculo válido no Firebase Auth; revise com o suporte.")
    if (leadMatches.docs.some(doc => doc.data().linkedUserId && doc.data().linkedUserId !== authUser?.uid)) {
      throw new TrialConflict("O lead está vinculado a outro usuário; revise o cadastro.")
    }

    const firebaseUser = authUser || await auth.createUser({
      email, password: randomBytes(32).toString("base64url"), emailVerified: false,
      displayName: typeof name === "string" ? name.slice(0, 120) : email.split("@")[0],
    })
    const uid = firebaseUser.uid
    const ref = users.doc(uid)
    // All eligibility checks and entitlement writes repeat inside the transaction,
    // so an intervening checkout on the same user cannot be overwritten with trial.
    const activation = await adminDb.runTransaction(async tx => {
      const snap = await tx.get(ref)
      const matches = await tx.get(userQuery)
      const latestLeads = await tx.get(leadQuery)
      const latestClaim = await tx.get(claimRef)
      const latest = snap.data() || {}
      const actualLead = latestLeads.docs.find(doc => doc.id === leadDoc?.id)
      const leadRecord = actualLead?.data() || {}
      if ((latest.uid && latest.uid !== uid) || (latest.email && clean(latest.email) !== email) ||
          matches.docs.some(doc => doc.id !== uid) || latestLeads.size > 50 ||
          latestLeads.docs.some(doc => doc.data().linkedUserId && doc.data().linkedUserId !== uid) ||
          blocked(latest)) throw new TrialConflict("O cadastro foi alterado ou está bloqueado; revise antes de continuar.")

      const now = Date.now()
      if (action === "extend") {
        if (!snap.exists || !eligibleExtension(latest)) throw new TrialConflict("Plano não elegível para extensão.")
        const expiry = new Date(Math.max(now, Date.parse(currentExpiry(latest)!)) + trialDays * 86400000)
        // Do not change plan, payment evidence, or other entitlement fields.
        tx.update(ref, { expirationDate: expiry.toISOString(), subscriptionExpiresAt: admin.firestore.Timestamp.fromDate(expiry), planExpiresAt: expiry.toISOString(), subscriptionStatus: "active" })
        return { expiry: expiry.toISOString(), plansReady: hasPlans(latest), completeQuiz: false, name: latest.name || name }
      }

      if (priorEntitlement(latest) || latestClaim.exists ||
          latestLeads.docs.some(doc => paidHint(doc.data()) || trialHint(doc.data()))) {
        throw new TrialConflict("Já existe histórico de assinatura ou trial; nenhuma alteração foi efetuada.")
      }
      const expiry = new Date(now + trialDays * 86400000)
      const activatedAt = new Date(now).toISOString()
      const profile = Object.fromEntries(quizKeys.filter(key => leadRecord[key] != null && latest[key] == null).map(key => [key, leadRecord[key]]))
      const savedQuiz = [latest.quizData, leadRecord.quizData, leadRecord.quizAnswers].find(value =>
        value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length > 0
      )
      const currentQuiz = savedQuiz || Object.fromEntries(quizKeys.filter(key => leadRecord[key] != null).map(key => [key, leadRecord[key]]))
      tx.set(ref, {
        ...profile, uid, email, ...(latest.name ? {} : { name }),
        ...(Object.keys(currentQuiz || {}).length ? { quizData: currentQuiz } : {}),
        subscriptionStatus: "active", plan: "trial", planType: "trial", planName: "Trial gratuito", hasPaid: false,
        expirationDate: expiry.toISOString(), subscriptionExpiresAt: admin.firestore.Timestamp.fromDate(expiry),
        planExpiresAt: expiry.toISOString(), trialActivatedBy: "admin", trialActivatedAt: activatedAt,
        leadId: actualLead?.id || latest.leadId || null,
      }, { merge: true })
      tx.create(claimRef, { activatedAt })
      if (actualLead) tx.update(actualLead.ref, { hasTrialActivated: true, trialActivatedAt: activatedAt, linkedUserId: uid })
      return { expiry: expiry.toISOString(), plansReady: hasPlans(latest), completeQuiz: Boolean(savedQuiz), name: latest.name || name }
    })

    let plansGenerated = activation.plansReady
    let plansError: string | null = plansGenerated ? null : "Acesso ativo; os planos ainda não estão completos."
    if (!plansGenerated && action === "activate" && !activation.completeQuiz) {
      plansError = "Acesso ativo; o cliente precisa concluir ou revisar o quiz antes de gerar os planos."
    }
    if (!plansGenerated && action === "activate" && activation.completeQuiz) {
      const controller = new AbortController()
      const abort = () => controller.abort()
      request.signal.addEventListener("abort", abort, { once: true })
      const timer = setTimeout(abort, 90_000)
      try {
        if (request.signal.aborted) abort()
        const res = await generatePlansForAuthorizedUser(uid, controller.signal)
        const payload = await res.json().catch(() => null)
        plansGenerated = payload?.plansReady === true
        plansError = plansGenerated ? null : "Acesso ativo; geração dos planos ainda não concluída."
      } catch { plansError = "Não foi possível concluir a geração dos planos." }
      finally {
        clearTimeout(timer)
        request.signal.removeEventListener("abort", abort)
      }
    }

    return NextResponse.json({
      success: true, userId: uid, email, name: activation.name, isNewUser: !authUser,
      tempPassword: null, expirationDate: activation.expiry, plansGenerated, plansError,
    })
  } catch (error) {
    if (error instanceof TrialConflict) return NextResponse.json({ error: error.message }, { status: 409 })
    return NextResponse.json({ error: "Erro interno ao ativar ou estender acesso." }, { status: 500 })
  }
}
