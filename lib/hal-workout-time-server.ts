import { randomBytes, createHash } from "node:crypto"
import { hasIzaAccess } from "@/lib/iza-chat-context"
import { isWorkoutTimeOption, type WorkoutTimeOption } from "@/lib/workout-time-change"

const TTL = 5 * 60_000
const COOLDOWN = 120_000
const MAX_PER_HOUR = 4
const WINDOW = 60 * 60_000
const hash = (value: string) => createHash("sha256").update(value).digest("hex")
const canonical = (value: any): string => value === null || typeof value !== "object"
  ? JSON.stringify(value) : Array.isArray(value)
  ? "[" + value.map(canonical).join(",") + "]"
  : "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}"
const snapshot = (data: any, key: "quiz" | "plan") => hash(canonical(JSON.parse(JSON.stringify(key === "quiz" ? data?.quizData ?? null : [data?.workoutPlan ?? null, data?.plans?.workoutPlan ?? null]))))
export class HalWorkoutTimeError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code }
}
function assertEligible(data: any, option: WorkoutTimeOption, now: number) {
  if (!hasIzaAccess(data, now)) throw new HalWorkoutTimeError(403, "NO_ACCESS", "O recurso exige um período de acesso ativo.")
  if (!data?.quizData || typeof data.quizData !== "object" || Array.isArray(data.quizData) || !Object.keys(data.quizData).length ||
    ![data.workoutPlan, data.plans?.workoutPlan].some(p => Array.isArray(p?.days) && p.days.length)) {
    throw new HalWorkoutTimeError(409, "NO_WORKOUT", "Não encontrei um plano de treino e respostas do quiz salvos. Confira seu plano antes de ajustar o tempo.")
  }
  const days = [data.quizData.trainingDays, data.quizData.trainingDaysPerWeek].filter(v => v !== undefined && v !== null && v !== "")
  if (!days.length || days.some(v => (typeof v !== "number" && typeof v !== "string") || !/^[1-7]$/.test(String(v))) ||
      days.some(v => Number(v) !== Number(days[0]))) {
    throw new HalWorkoutTimeError(409, "INVALID_FREQUENCY", "A frequência semanal do quiz está incompleta ou inconsistente. Revise seus dados antes de gerar outro treino.")
  }
  if (!isWorkoutTimeOption(option)) throw new HalWorkoutTimeError(400, "INVALID_TIME", "Escolha uma das durações disponíveis.")
  const legacy: Record<string, WorkoutTimeOption> = { "30min":"15-30", "30-45min":"30-45", "45min":"30-45", "45-60min":"45-60", "1h":"45-60", "mais-1h":"60+" }
  const current = data.quizData.workoutTime
  if (current === option || (typeof current === "string" && legacy[current.trim().toLowerCase()] === option)) {
    throw new HalWorkoutTimeError(409, "SAME_TIME", "Esse já é o tempo disponível registrado. Nenhuma mudança foi feita.")
  }
}
function attempts(record: any, now: number): number[] {
  return Array.isArray(record?.attempts) ? record.attempts.filter((x: unknown) => typeof x === "number" && Number.isFinite(x) && x > now - WINDOW && x <= now) : []
}
function assertAllowed(record: any, now: number) {
  const recent = attempts(record, now)
  if (recent.length >= MAX_PER_HOUR || recent.some(x => now - x < COOLDOWN)) {
    throw new HalWorkoutTimeError(429, "TIME_CHANGE_COOLDOWN", "Aguarde um pouco antes de solicitar outra geração de treino.")
  }
}
export const halTimeErrorResponse = (error: HalWorkoutTimeError) => Response.json({ success: false, error: error.message, code: error.code }, { status: error.status, headers: { "Cache-Control": "private, no-store" } })

/** Server-only records; bound to UID, requested option, quiz and workout version.
 * Issuing a challenge never changes the profile or calls a model. */
export async function prepareHalWorkoutTime(db: any, uid: string, option: WorkoutTimeOption, clock = Date.now) {
  const userRef = db.collection("users").doc(uid), ref = db.collection("halWorkoutTimeChanges").doc(uid)
  const confirmation = randomBytes(16).toString("hex")
  return db.runTransaction(async (tx: any) => {
    const now = clock()
    const current = await tx.get(userRef)
    const old = (await tx.get(ref)).data()
    if (typeof old?.issuedAt === "number" && now - old.issuedAt < 2000) throw new HalWorkoutTimeError(429, "PREPARE_COOLDOWN", "Aguarde um instante e escolha novamente.")
    const data = current.data()
    assertEligible(data, option, now)
    assertAllowed(old, now)
    tx.set(ref, { option, confirmationHash: hash(confirmation), quizHash: snapshot(data,"quiz"), planHash: snapshot(data,"plan"), expiresAt: now + TTL, issuedAt: now, attempts: attempts(old,now) })
    return { confirmation, option, expiresAt: now + TTL }
  })
}
/** Consume once, only after acquiring the common plan-generation lease.
 * Re-read and bind the quiz/plan snapshot before paying for generation.
 * Returning the canonical source avoids races between consumption and read. */
export async function consumeHalWorkoutTime(db: any, uid: string, request: { option: WorkoutTimeOption; confirmation: string }, clock = Date.now) {
  const userRef = db.collection("users").doc(uid), ref = db.collection("halWorkoutTimeChanges").doc(uid)
  return db.runTransaction(async (tx: any) => {
    const now = clock()
    const current = await tx.get(userRef), old = (await tx.get(ref)).data()
    const data = current.data()
    assertEligible(data, request.option, now)
    if (old?.option !== request.option || old?.confirmationHash !== hash(request.confirmation) ||
        !(old?.expiresAt > now) || old.quizHash !== snapshot(data,"quiz") || old.planHash !== snapshot(data,"plan")) {
      throw new HalWorkoutTimeError(409, "CONFIRMATION_EXPIRED", "A confirmação expirou ou seu perfil mudou. Escolha o tempo e confirme novamente.")
    }
    assertAllowed(old, now)
    tx.set(ref, { attempts: [...attempts(old, now), now], expiresAt: 0 })
    return current
  })
}

/** Revocation is idempotent and cannot cancel a newer challenge. */
export async function cancelHalWorkoutTime(db: any, uid: string, confirmation: string) {
  const ref = db.collection("halWorkoutTimeChanges").doc(uid)
  await db.runTransaction(async (tx: any) => {
    const old = (await tx.get(ref)).data()
    if (old?.confirmationHash !== hash(confirmation)) return
    tx.set(ref, { attempts: Array.isArray(old.attempts) ? old.attempts : [], expiresAt: 0 })
  })
}
