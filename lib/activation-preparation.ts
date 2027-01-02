import "server-only"
import { after } from "next/server"
import { randomUUID } from "node:crypto"
import { adminDb, auth } from "@/lib/firebaseAdmin"
import { activePreparationAccount, canClaimPreparation, planState, preparationScope, PREPARATION_LEASE_MS, MAX_PREPARATION_ATTEMPTS } from "@/lib/activation-preparation-core"
import { generatePlansForAuthorizedUser } from "@/lib/server-plan-generation"
import { sendTransactionalEmail } from "@/lib/fitgoal-email-server"
import { FITGOAL_ORIGIN } from "@/lib/fitgoal-contact"

export async function preparationStatus(uid: string) {
  if (!adminDb) throw new Error("Preparation unavailable")
  const [user, job] = await Promise.all([
    adminDb.collection("users").doc(uid).get(),
    adminDb.collection("activationPreparationJobs").doc(uid).get(),
  ])
  const state = planState(user.data())
  const j = job.data()
  return {
    plansReady: state.ready,
    status: state.ready ? "ready" : j?.status === "running" && Number(j?.leaseUntil) > Date.now() ? "preparing" :
      j ? "pending" : "not_started",
    emailConfigured: Boolean(process.env.RESEND_API_KEY),
    emailSent: j?.status === "done" && j?.emailSent === true,
    canRetry: Boolean(j && canClaimPreparation(j, Date.now())),
  }
}

// Only trusted trial activation and confirmed live payment code can create
// a job. A client can resume an existing job, but never mint its own.
export async function scheduleActivationPreparation(uid: string, create: boolean) {
  if (!adminDb || !auth) return { plansReady:false, status:"unavailable", emailConfigured:false, emailSent:false, canRetry:false }
  const db = adminDb, jobRef = db.collection("activationPreparationJobs").doc(uid), userRef = db.collection("users").doc(uid)
  const claimId = randomUUID(), now = Date.now()
  const claimed = await db.runTransaction(async tx => {
    const user = (await tx.get(userRef)).data()
    const snapshot = await tx.get(jobRef)
    const job = snapshot.data()
    if (!activePreparationAccount(user, now) || (!snapshot.exists && !create) || !canClaimPreparation(job, now)) return false
    // Bound retries and make the job recoverable on reopening the app. The
    // lease also prevents overlapping requests from starting another job.
    tx.set(jobRef, { uid, status:"running", claimId, attempts:Number(job?.attempts || 0)+1,
      leaseUntil:now+PREPARATION_LEASE_MS, updatedAt:now, createdAt:job?.createdAt ?? now }, { merge:true })
    return true
  })
  if (claimed) {
    after(async () => {
      const finish = async (patch: Record<string,unknown>, didNotGenerate = false) => {
        await db.runTransaction(async tx => {
          const snapshot = await tx.get(jobRef)
          if (snapshot.data()?.claimId !== claimId) return
          const attempts = Math.max(0, Number(snapshot.data()?.attempts || 1) - (didNotGenerate ? 1 : 0))
          tx.set(jobRef, { ...patch, ...(didNotGenerate ? {attempts} : {}), ...(patch.status === "pending" && attempts >= MAX_PREPARATION_ATTEMPTS ? {status:"review"} : {}), leaseUntil:0, retryAfter:Date.now()+60_000, updatedAt:Date.now() }, {merge:true})
        })
      }
      try {
        let user = (await userRef.get()).data()
        const account = await auth!.getUser(uid)
        if (!account.emailVerified || !account.email || account.disabled || !activePreparationAccount(user, Date.now())) {
          await finish({status:"cancelled"}); return
        }
        const scope = preparationScope(user)
        if (scope) {
          const controller = new AbortController(), timeout = setTimeout(()=>controller.abort(), 105_000)
          let busy = false
          try {
            const response = await generatePlansForAuthorizedUser(uid, controller.signal, scope)
            if (response instanceof Response && response.status === 409) {
              const result = await response.json().catch(() => null)
              busy = result?.code === "GENERATION_IN_PROGRESS"
            }
          } finally { clearTimeout(timeout) }
          user = (await userRef.get()).data()
          if (busy && !planState(user).ready) {
            // Another valid request owns the user lease. Continue the existing
            // bounded status flow after its normal cooldown; do not count busy
            // as a generation failure or start a new model request.
            await finish({status:"pending"}, true)
            return
          }
        }
        if (!planState(user).ready) { await finish({status:"pending"}); return }
        if (!activePreparationAccount(user, Date.now())) { await finish({status:"cancelled"}); return }
        const job = (await jobRef.get()).data()
        if (job?.claimId !== claimId) return
        // Stable idempotency key within the provider's deduplication window.
        // Don't retry an ambiguous email beyond that window.
        if (job.firstEmailAttemptAt && Date.now() - Number(job.firstEmailAttemptAt) > 23 * 3600_000) {
          await finish({status:"review", emailSent:false}); return
        }
        if (!job.firstEmailAttemptAt) await jobRef.set({firstEmailAttemptAt:Date.now()}, {merge:true})
        const freshAccount = await auth!.getUser(uid)
        if (!freshAccount.emailVerified || !freshAccount.email || freshAccount.disabled) { await finish({status:"cancelled"}); return }
        const sent = await sendTransactionalEmail("ready", freshAccount.email, FITGOAL_ORIGIN + "/dashboard", "fitgoal-ready-" + uid + "-" + job.createdAt)
        await finish({ status:sent.sent ? "done" : sent.configured ? "pending" : "review", emailSent:sent.sent })
      } catch {
        await finish({status:"pending"}).catch(()=>{})
      }
    })
  }
  return preparationStatus(uid)
}
