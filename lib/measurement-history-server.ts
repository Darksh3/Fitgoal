import type { Firestore } from "firebase-admin/firestore"
import {
  MEASUREMENT_CONTEXT_LIMIT, measurementContextFromRecords, sanitizeMeasurementRecord,
  measurementToday, type MeasurementContext,
} from "@/lib/measurement-history"

// Receive the already authenticated owner's UID and Firestore instance. Do not
// accept client-supplied history or perform any global measurements query.
export async function readMeasurementContext(
  db: Firestore | null | undefined,
  uid: string,
  fromDate?: string,
): Promise<MeasurementContext> {
  if (!db || !uid) return { status: "unavailable", source: "Histórico indisponível", records: [], trends: [] }
  try {
    const today = measurementToday()
    const query = db.collection("users").doc(uid).collection("measurements").orderBy("date", "desc").limit(MEASUREMENT_CONTEXT_LIMIT * 2)
    const snapshot = await query.get()
    const timestamp = (value: unknown) => {
      const data = value as { toMillis?: () => number } | undefined
      const millis = data?.toMillis?.() ?? (value instanceof Date ? value.getTime() : typeof value === "string" ? Date.parse(value) : NaN)
      return Number.isFinite(millis) ? millis : 0
    }
    const records = snapshot.docs.map(doc => {
      const data = doc.data()
      return { record: sanitizeMeasurementRecord(doc.id, data, today), savedAt: timestamp(data.updatedAt ?? data.timestamp) }
    }).sort((a, b) => b.record.date.localeCompare(a.record.date) || b.savedAt - a.savedAt || b.record.id.localeCompare(a.record.id))
    return measurementContextFromRecords(records.map(item => item.record), today, fromDate)
  } catch {
    // A missing index, absent collection or transient read issue must not
    // silently become a claim that no measurements exist (nor block photos).
    return { status: "unavailable", source: "Histórico indisponível", records: [], trends: [] }
  }
}
