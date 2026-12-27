// Server-only proof of a validated feedback optimization. A client-writable
// Firestore flag must never independently unlock the wider tolerance.
import { createHash, createHmac, timingSafeEqual } from "node:crypto"
import { DIET_FEEDBACK_TOLERANCE, type NutritionTotals } from "@/lib/plan-optimization-rules"

const keys = ["calories","protein","carbs","fats"] as const
function canonical(value: any): string {
  if (value === undefined) return "null"
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null"
  if (typeof value.toMillis === "function") return JSON.stringify(value.toMillis())
  if (value instanceof Date) return JSON.stringify(value.getTime())
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]"
  return "{" + Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+canonical(value[k])).join(",") + "}"
}
export const dietPlanDigest = (plan: unknown) => createHash("sha256").update(canonical(plan)).digest("hex")
const totalValid = (v:any): v is NutritionTotals => !!v && keys.every(k=>typeof v[k]==="number" && Number.isFinite(v[k]) && v[k]>=0)
const secret = () => {
  const s=process.env.FITGOAL_OPTIMIZATION_SECRET
  return s && s.length>=32 ? s : null
}
type Receipt = {version:1; tolerance:number; planHash:string; signature:string}
function signature(uid:string, planHash:string, target:NutritionTotals, actual:NutritionTotals, key:string) {
  return createHmac("sha256",key).update("diet-feedback-receipt-v1:"+canonical({uid,planHash,target,actual,tolerance:DIET_FEEDBACK_TOLERANCE})).digest()
}
export function makeDietFeedbackReceipt(uid:string,plan:unknown,target:NutritionTotals,actual:NutritionTotals):Receipt {
  const key=secret()
  if(!key||!uid||!totalValid(target)||!totalValid(actual))throw Error("Invalid diet feedback receipt")
  const planHash=dietPlanDigest(plan)
  return {version:1,tolerance:DIET_FEEDBACK_TOLERANCE,planHash,signature:signature(uid,planHash,target,actual,key).toString("hex")}
}
export function verifiedDietFeedbackReceipt(uid:unknown, receipt:any, target:unknown, actual:unknown):Receipt|null {
  const key=secret()
  if(!key||typeof uid!=="string"||!uid||!receipt||receipt.version!==1||receipt.tolerance!==DIET_FEEDBACK_TOLERANCE||
     typeof receipt.planHash!=="string"||!/^[a-f0-9]{64}$/.test(receipt.planHash)||typeof receipt.signature!=="string"||
     !/^[a-f0-9]{64}$/.test(receipt.signature)||!totalValid(target)||!totalValid(actual))return null
  const supplied=Buffer.from(receipt.signature,"hex"), expected=signature(uid,receipt.planHash,target,actual,key)
  return timingSafeEqual(supplied,expected)?receipt:null
}
