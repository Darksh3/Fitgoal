import { requireUser } from "@/lib/require-user"
import { exerciseMedia } from "@/lib/exercise-media"
import { readProtectedExerciseAsset } from "@/lib/protected-exercise-media"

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
  return error("Consulta à API desabilitada nesta versão de teste ZIP.", 404)
}
