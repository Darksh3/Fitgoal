import { requireUser } from "@/lib/require-user"
import { adminDb } from "@/lib/firebase-admin"
import {
  MEASUREMENT_PAGE_SIZE, sanitizeMeasurementRecord, validMeasurementId, validateMeasurementInput,
} from "@/lib/measurement-history"
import { FieldValue, type Query } from "firebase-admin/firestore"

export const dynamic = "force-dynamic"

function respond(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } })
}
async function owner(request: Request) {
  const verified = await requireUser(request)
  if (verified instanceof Response) return verified
  if (!adminDb) return respond({ error: "Histórico indisponível." }, 503)
  return verified
}

export async function GET(request: Request) {
  const verified = await owner(request)
  if (verified instanceof Response) return verified
  if (!adminDb) return respond({ error: "Histórico indisponível." }, 503)
  try {
    const collection = adminDb.collection("users").doc(verified.uid).collection("measurements")
    const cursor = new URL(request.url).searchParams.get("cursor")
    let query: Query = collection.orderBy("date", "desc")
    if (cursor) {
      if (!validMeasurementId(cursor)) return respond({ error: "Página inválida." }, 400)
      const previous = await collection.doc(cursor).get()
      if (!previous.exists) return respond({ error: "O histórico mudou. Atualize a página." }, 409)
      query = query.startAfter(previous)
    }
    const snapshot = await query.limit(MEASUREMENT_PAGE_SIZE + 1).get()
    const docs = snapshot.docs.slice(0, MEASUREMENT_PAGE_SIZE)
    const records = docs.map(doc => sanitizeMeasurementRecord(doc.id, doc.data()))
    return respond({ records, nextCursor: snapshot.docs.length > MEASUREMENT_PAGE_SIZE ? docs.at(-1)?.id ?? null : null })
  } catch {
    return respond({ error: "Não foi possível carregar o histórico." }, 503)
  }
}

async function change(request: Request, method: "create" | "edit" | "delete") {
  const verified = await owner(request)
  if (verified instanceof Response) return verified
  if (!adminDb) return respond({ error: "Histórico indisponível." }, 503)
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object" || Array.isArray(body)) return respond({ error: "Dados inválidos." }, 400)
  const id = body.id
  if (method !== "create" && !validMeasurementId(id)) return respond({ error: "Registro inválido." }, 400)
  const values = method === "delete" ? null : validateMeasurementInput(body.measurements)
  if (values && !values.success) return respond({ error: values.error }, 400)
  try {
    const collection = adminDb.collection("users").doc(verified.uid).collection("measurements")
    if (method === "create" && values?.success) {
      const created = await collection.add({ ...values.values, timestamp: FieldValue.serverTimestamp() })
      return respond({ success: true, id: created.id }, 201)
    }
    const ref = collection.doc(id)
    // Only mutate already-existing records of the authenticated owner; a stale
    // edit must not recreate an item removed by another tab/device.
    const changed = await adminDb.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref)
      if (!snapshot.exists) return false
      if (method === "delete") transaction.delete(ref)
      else if (values?.success) transaction.update(ref, { ...values.values, updatedAt: FieldValue.serverTimestamp() })
      return true
    })
    return changed ? respond({ success: true }) : respond({ error: "Registro não encontrado." }, 404)
  } catch {
    return respond({ error: "Não foi possível atualizar o histórico de medidas." }, 503)
  }
}
export const POST = (request: Request) => change(request, "create")
export const PATCH = (request: Request) => change(request, "edit")
export const DELETE = (request: Request) => change(request, "delete")
