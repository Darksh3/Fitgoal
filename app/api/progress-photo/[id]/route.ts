import { requireUser } from "@/lib/require-user"
import { readProgressPhoto, removeProgressPhoto } from "@/lib/progress-photo-storage"

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }
type Context = { params: Promise<{ id: string }> }
export async function GET(request: Request, { params }: Context) {
  const identity = await requireUser(request)
  if (identity instanceof Response) return identity
  try {
    const { id } = await params
    const photo = await readProgressPhoto(identity.uid, "/api/progress-photo/" + id)
    if (!photo) return Response.json({ error: "Foto não encontrada" }, { status: 404, headers })
    return new Response(new Uint8Array(photo.bytes), { headers: { ...headers, "Content-Type": photo.contentType } })
  } catch { return Response.json({ error: "Foto indisponível" }, { status: 503, headers }) }
}
export async function DELETE(request: Request, { params }: Context) {
  const identity = await requireUser(request)
  if (identity instanceof Response) return identity
  try {
    const { id } = await params
    const removed = await removeProgressPhoto(identity.uid, "/api/progress-photo/" + id)
    return removed ? Response.json({ success: true }, { headers }) : Response.json({ error: "Foto não encontrada" }, { status: 404, headers })
  } catch { return Response.json({ error: "Não foi possível remover a foto" }, { status: 503, headers }) }
}
