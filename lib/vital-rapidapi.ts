import { adminDb } from "@/lib/firebaseAdmin"
import {
  matchVitalExercise, parseVitalCatalog, reserveVitalQuota,
  REMOTE_PREVIEW_LIMIT, REMOTE_PRODUCTION_LIMIT, type VitalEntry,
} from "@/lib/vital-media-policy"

const MAX_BYTES = 2 * 1024 * 1024
const CACHE_MS = 6 * 60 * 60 * 1000
export class VitalError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
export function vitalApiConfigured(): boolean {
  return process.env.NEXT_PUBLIC_VITAL_API_ENABLED === "true" &&
    Boolean(process.env.VITAL_RAPIDAPI_KEY?.trim()) &&
    /^[a-z0-9-]+\.p\.rapidapi\.com$/i.test(process.env.VITAL_RAPIDAPI_HOST ?? "")
}
async function reserve(uid: string) {
  if (!adminDb) throw new VitalError(503, "Demonstrações temporariamente indisponíveis.")
  const ref = adminDb.collection("fitgoalInternal").doc("vitalRapidApiQuota")
  const limit = process.env.VERCEL_ENV === "preview" ? REMOTE_PREVIEW_LIMIT : REMOTE_PRODUCTION_LIMIT
  const ok = await adminDb.runTransaction(async tx => {
    const doc = await tx.get(ref)
    const next = reserveVitalQuota(doc.exists ? doc.data()?.entries : [], uid, Date.now(), limit)
    if (!next) return false
    tx.set(ref, { entries: next })
    return true
  })
  if (!ok) throw new VitalError(429, "Limite temporário das demonstrações atingido. Tente em outro momento.")
}
async function readBounded(res: Response): Promise<Uint8Array> {
  if (!res.body || Number(res.headers.get("content-length") || 0) > MAX_BYTES) {
    await res.body?.cancel().catch(() => undefined)
    throw new VitalError(502, "Demonstração indisponível.")
  }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BYTES) {
        await reader.cancel()
        throw new VitalError(502, "Demonstração indisponível.")
      }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const out = new Uint8Array(size)
  let pos = 0
  for (const chunk of chunks) { out.set(chunk, pos); pos += chunk.byteLength }
  return out
}
async function callProvider(uid: string, resource: string): Promise<{ contentType: string; bytes: Uint8Array }> {
  if (!vitalApiConfigured()) throw new VitalError(503, "Demonstrações adicionais ainda não estão ativas.")
  await reserve(uid) // Atomic reservation across instances, before every upstream request, including failures.
  const host = process.env.VITAL_RAPIDAPI_HOST!
  const res = await fetch(`https://${host}${resource}`, {
    headers: { "X-RapidAPI-Key": process.env.VITAL_RAPIDAPI_KEY!, "X-RapidAPI-Host": host },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined)
    if (res.status === 429) throw new VitalError(429, "Limite temporário das demonstrações atingido.")
    if (res.status === 404) throw new VitalError(404, "Demonstração não encontrada.")
    throw new VitalError(503, "Demonstração temporariamente indisponível.")
  }
  return { contentType: res.headers.get("content-type") ?? "", bytes: await readBounded(res) }
}
async function catalog(uid: string): Promise<VitalEntry[]> {
  if (!adminDb) throw new VitalError(503, "Demonstrações temporariamente indisponíveis.")
  const ref = adminDb.collection("fitgoalInternal").doc("vitalRapidApiCatalog")
  const cached = (await ref.get()).data()
  if (cached && Number.isFinite(cached.expiresAt) && cached.expiresAt > Date.now()) {
    return parseVitalCatalog(cached.entries)
  }
  const { bytes, contentType } = await callProvider(uid, "/exercises")
  if (!contentType.includes("json")) throw new VitalError(502, "Catálogo indisponível.")
  const entries = parseVitalCatalog(JSON.parse(new TextDecoder().decode(bytes)))
  // Short-lived server-only cache of IDs and names; videos and instructions are never stored.
  await ref.set({ expiresAt: Date.now() + CACHE_MS, entries })
  return entries
}
export async function getVitalVideo(uid: string, name: string, description = ""): Promise<Uint8Array> {
  if (!vitalApiConfigured()) throw new VitalError(503, "Demonstrações adicionais ainda não estão ativas.")
  const match = matchVitalExercise(await catalog(uid), name, description)
  if (!match) throw new VitalError(404, "Não encontramos uma demonstração desta variação.")
  const { contentType, bytes } = await callProvider(uid, `/animations/${match.exerciseId}?resolution=180`)
  const mp4 = bytes.length > 12 && new TextDecoder().decode(bytes.subarray(4, 8)) === "ftyp"
  if (!mp4 || !/^(video\/mp4|application\/octet-stream)(;|$)/i.test(contentType)) throw new VitalError(502, "Formato de demonstração indisponível.")
  return bytes
}
