import "server-only"
import { randomUUID } from "node:crypto"
import { put, del } from "@vercel/blob"
import { adminDb } from "@/lib/firebaseAdmin"
import { MAX_PROGRESS_PHOTO_BYTES, parsePhotoKey, progressPhotoType, sealPhoto, openPhoto } from "@/lib/progress-photo-crypto"

const PREFIX = "/api/progress-photo/"
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export function progressPhotoId(ref: unknown): string | null {
  if (typeof ref !== "string" || !ref.startsWith(PREFIX)) return null
  const id = ref.slice(PREFIX.length)
  return uuid.test(id) ? id : null
}
const context = (uid: string, id: string, type: string) => JSON.stringify([uid, id, type])
export async function saveProgressPhoto(uid: string, bytes: Uint8Array) {
  if (!adminDb) throw new Error("Photo metadata unavailable")
  const type = progressPhotoType(bytes)
  if (!type) throw new Error("Invalid photo format")
  const key = parsePhotoKey(process.env.PROGRESS_PHOTO_KEY)
  const id = randomUUID()
  // Legacy Blob SDK supports public storage only. Only authenticated encryption
  // ciphertext is uploaded into it, never readable images or original filenames.
  const encrypted = sealPhoto(bytes, key, context(uid, id, type))
  const blob = await put("progress-encrypted/" + id + ".bin", encrypted, { access: "public", contentType: "application/octet-stream", addRandomSuffix: true })
  try {
    await adminDb.collection("progressPhotoUploads").doc(id).create({ uid, contentType: type, blobUrl: blob.url, createdAt: new Date() })
  } catch (err) { await del(blob.url).catch(() => {}); throw err }
  return PREFIX + id
}
async function ownedMetadata(uid: string, reference: unknown) {
  const id = progressPhotoId(reference)
  if (!id || !adminDb) return null
  const doc = await adminDb.collection("progressPhotoUploads").doc(id).get()
  const data = doc.data()
  if (!doc.exists || data?.uid !== uid || !["image/jpeg","image/png","image/webp"].includes(data.contentType)) return null
  let url: URL
  try { url = new URL(data.blobUrl) } catch { return null }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".public.blob.vercel-storage.com") ||
      !url.pathname.startsWith("/progress-encrypted/") || url.username || url.password) return null
  return { id, doc, type: data.contentType as string, url: url.href }
}
export async function readProgressPhoto(uid: string, reference: unknown) {
  const meta = await ownedMetadata(uid, reference)
  if (!meta) return null
  const key = parsePhotoKey(process.env.PROGRESS_PHOTO_KEY)
  const response = await fetch(meta.url, { cache: "no-store", redirect: "error" })
  if (!response.ok) throw new Error("Photo unavailable")
  const announced = Number(response.headers.get("content-length") || 0)
  if (announced > MAX_PROGRESS_PHOTO_BYTES + 32) throw new Error("Photo exceeds limit")
  const encrypted = new Uint8Array(await response.arrayBuffer())
  const bytes = openPhoto(encrypted, key, context(uid, meta.id, meta.type))
  if (progressPhotoType(bytes) !== meta.type) throw new Error("Invalid photo")
  return { bytes, contentType: meta.type }
}
export async function removeProgressPhoto(uid: string, reference: unknown) {
  const meta = await ownedMetadata(uid, reference)
  if (!meta) return false
  await del(meta.url)
  await meta.doc.ref.delete()
  return true
}
