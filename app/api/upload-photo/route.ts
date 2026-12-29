import { type NextRequest, NextResponse } from "next/server"
import { requireUser } from "@/lib/require-user"
import { MAX_PROGRESS_PHOTO_BYTES, progressPhotoType } from "@/lib/progress-photo-crypto"
import { saveProgressPhoto } from "@/lib/progress-photo-storage"

export async function POST(request: NextRequest) {
  const identity = await requireUser(request)
  if (identity instanceof Response) return identity
  try {
    const formData = await request.formData()
    const file = formData.get("file")
    if (!(file instanceof File) || file.size < 16 || file.size > MAX_PROGRESS_PHOTO_BYTES)
      return NextResponse.json({ error: "Envie uma foto de até 4 MB." }, { status: 400 })
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!progressPhotoType(bytes)) return NextResponse.json({ error: "Use uma imagem JPEG, PNG ou WebP." }, { status: 400 })
    const photoUrl = await saveProgressPhoto(identity.uid, bytes)
    return NextResponse.json({ photoUrl }, { headers: { "Cache-Control": "private, no-store" } })
  } catch {
    return NextResponse.json({ error: "Não foi possível armazenar a foto com segurança." }, { status: 503 })
  }
}
