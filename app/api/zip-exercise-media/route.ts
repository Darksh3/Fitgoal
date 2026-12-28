import { requireUser } from "@/lib/require-user"
import { isZipMediaEnabled } from "@/lib/zip-media-release"
import { hasHostedZipMedia, readHostedZipMedia } from "@/lib/zip-hosted-media"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }
function error(message: string, status: number) { return Response.json({ error: message }, { status, headers }) }
export async function GET(req: Request) {
  // Production requires its own explicitly enabled flag. Authentication remains mandatory.
  if (!isZipMediaEnabled(process.env.VERCEL_ENV, process.env.NEXT_PUBLIC_FITGOAL_ZIP_PREVIEW, process.env.NEXT_PUBLIC_FITGOAL_ZIP_ENABLED)) return error("Demonstração indisponível.", 404)
  const identity = await requireUser(req)
  if (identity instanceof Response) return identity
  const { searchParams } = new URL(req.url)
  const id = searchParams.get("id") || ""
  const kind = searchParams.get("kind")
  if (!hasHostedZipMedia(id) || (kind !== "video" && kind !== "poster")) return error("Demonstração não encontrada.", 404)
  try {
    const data = await readHostedZipMedia(id, kind)
    return new Response(new Uint8Array(data), { headers: {...headers,"Content-Type": kind === "video" ? "video/mp4" : "image/webp","Content-Length":String(data.length)} })
  } catch {
    console.warn("[ZIP MEDIA] Protected asset unavailable")
    return error("Demonstração indisponível no momento.", 503)
  }
}
