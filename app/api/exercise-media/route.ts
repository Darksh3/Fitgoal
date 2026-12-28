import { requireUser } from "@/lib/require-user"
import { adminDb } from "@/lib/firebaseAdmin"
import { exerciseMedia } from "@/lib/exercise-media"
import { readProtectedExerciseAsset } from "@/lib/protected-exercise-media"
import { canTryVitalExercise, currentPlanExercise } from "@/lib/vital-media-policy"
import { getVitalVideo, vitalApiConfigured, VitalError } from "@/lib/vital-rapidapi"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 30
const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }
const allowedIds = new Set(exerciseMedia.map(e => e.id))
function error(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: privateHeaders })
}

export async function GET(req: Request) {
  const identity = await requireUser(req)
  if (identity instanceof Response) return identity
  const { searchParams } = new URL(req.url)
  const id = searchParams.get("id") ?? ""
  const kind = searchParams.get("kind")
  if (!allowedIds.has(id) || (kind !== "video" && kind !== "poster")) return error("Demonstração não encontrada.", 404)
  try {
    const data = await readProtectedExerciseAsset(id, kind)
    return new Response(new Uint8Array(data), {
      headers: { ...privateHeaders, "Content-Type": kind === "video" ? "video/mp4" : "image/webp", "Content-Length": String(data.length) },
    })
  } catch {
    console.warn("[EXERCISE MEDIA] Protected sample unavailable")
    return error("Demonstração indisponível no momento.", 503)
  }
}

export async function POST(req: Request) {
  const identity = await requireUser(req)
  if (identity instanceof Response) return identity
  if (!vitalApiConfigured()) return error("Demonstrações adicionais ainda não estão ativas.", 503)
  if (!adminDb) return error("Demonstrações temporariamente indisponíveis.", 503)
  try {
    if (Number(req.headers.get("content-length") || 0) > 8192) return error("Solicitação inválida.", 400)
    const body = await req.json()
    const name = body?.name
    if (typeof name !== "string" || !name.trim() || name.length > 140) {
      return error("Não encontramos uma demonstração desta variação.", 404)
    }
    const profile = (await adminDb.collection("users").doc(identity.uid).get()).data()
    const description = body?.description
    if (description !== undefined && (typeof description !== "string" || description.length > 4000)) return error("Solicitação inválida.", 400)
    const exercise = currentPlanExercise(profile, name, description)
    if (!exercise) return error("Demonstração disponível apenas na sua ficha ativa.", 403)
    if (!canTryVitalExercise(exercise.name, exercise.description)) return error("Não encontramos uma demonstração desta variação.", 404)
    const bytes = await getVitalVideo(identity.uid, exercise.name, exercise.description)
    return new Response(bytes, { headers: { ...privateHeaders, "Content-Type": "video/mp4", "Content-Length": String(bytes.length) } })
  } catch (cause) {
    if (cause instanceof VitalError) return error(cause.message, cause.status)
    console.warn("[EXERCISE MEDIA] Remote demo unavailable")
    return error("Demonstração temporariamente indisponível.", 503)
  }
}
