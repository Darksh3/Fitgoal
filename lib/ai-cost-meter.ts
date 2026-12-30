import "server-only"
import { after } from "next/server"
import { createHash } from "node:crypto"
import { FieldValue } from "firebase-admin/firestore"
import { adminDb } from "@/lib/firebaseAdmin"
import { accessStatus, isTestRecord } from "@/lib/admin-metrics"
import { measureAIResponse, PRICE_VERSION, saoPauloDay, type AIFeature, type AICohort } from "@/lib/ai-cost-metrics"

// Separate preview/test traffic from production. The database's default
// deny rules protect these top-level collections; only the server SDK writes.
export function usageCollection() {
  return process.env.VERCEL_ENV === "production" ? "aiUsageDailyV1" : "aiUsageDailyPreviewV1"
}
function cohort(user: Record<string,any> | undefined, now: number): AICohort {
  if(!user) return "other"
  if(isTestRecord(user)) return "test"
  const status=accessStatus(user,now)
  return status==="paid"||status==="trial"?status:"other"
}
async function record(uid:string, feature:AIFeature, group:AICohort, timestamp:number, measured:ReturnType<typeof measureAIResponse>) {
  if (!adminDb) throw new Error("Usage storage unavailable")
  const day=saoPauloDay(timestamp), {model,...counters}=measured
  const id=createHash("sha256").update(JSON.stringify([uid,day,feature,model,group,PRICE_VERSION])).digest("hex")
  const increments=Object.fromEntries(Object.entries(counters).map(([k,v])=>[k,FieldValue.increment(v)]))
  await adminDb.collection(usageCollection()).doc(id).set({
    uid,day,feature,model,cohort:group,priceVersion:PRICE_VERSION,
    lastObservedAt:FieldValue.serverTimestamp(),...increments,
  },{merge:true})
}
// The UID must come from a verified server identity, never a client-selected
// attribution. Snapshot comes from the server's existing user document read.
// Capture usage before JSON validation, so rejected proposals and retries count.
export async function meterAI<T>(uid:string, feature:AIFeature, model:string, user:Record<string,any>|undefined, invoke:()=>PromiseLike<T>):Promise<T> {
  const timestamp=Date.now()
  const group=cohort(user,timestamp)
  async function collect(result:unknown,failed:boolean) {
    try {
      const measured=measureAIResponse(model,result,failed)
      const task=async()=>{try{await record(uid,feature,group,timestamp,measured)}catch{console.error("[ai-cost-meter] usage write failed")}}
      // Next keeps post-response work alive. Local/unit calls outside a request
      // await the write instead. No customer prompt, response or photo is saved.
      try { after(task) } catch { await task() }
    } catch { console.error("[ai-cost-meter] usage capture failed") }
  }
  try {
    const result=await invoke()
    await collect(result,false)
    return result
  } catch (error) {
    await collect(null,true)
    throw error
  }
}
