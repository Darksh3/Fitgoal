import { requireUser } from "@/lib/require-user"
import { adminDb } from "@/lib/firebaseAdmin"
import { isWorkoutTimeOption } from "@/lib/workout-time-change"
import { prepareHalWorkoutTime, cancelHalWorkoutTime, HalWorkoutTimeError, halTimeErrorResponse } from "@/lib/hal-workout-time-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const output = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } })
export async function POST(req: Request) {
  const identity = await requireUser(req)
  if (identity instanceof Response) return identity
  if (identity.emailVerified !== true) return output({ error: "Confirme seu e-mail antes de ajustar o treino." }, 403)
  if (!adminDb) return output({ error: "Serviço temporariamente indisponível." }, 503)
  try {
    if (Number(req.headers.get("content-length") || 0) > 1000) return output({ error: "Solicitação inválida." }, 400)
    const raw = await req.text()
    if (raw.length > 1000) return output({ error: "Solicitação inválida." }, 400)
    let body: any
    try { body = JSON.parse(raw) } catch { return output({ error: "Solicitação inválida." }, 400) }
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 1) return output({ error: "Escolha uma duração válida." }, 400)
    if (typeof body.cancelConfirmation === "string" && /^[a-f0-9]{32}$/.test(body.cancelConfirmation)) {
      await cancelHalWorkoutTime(adminDb, identity.uid, body.cancelConfirmation)
      return output({ cancelled: true })
    }
    if (!isWorkoutTimeOption(body.option)) return output({ error: "Escolha uma duração válida." }, 400)
    return output(await prepareHalWorkoutTime(adminDb, identity.uid, body.option))
  } catch (error) {
    if (error instanceof HalWorkoutTimeError) return halTimeErrorResponse(error)
    return output({ error: "Não consegui preparar a confirmação. Tente novamente." }, 503)
  }
}
