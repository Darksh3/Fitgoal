import { createHash, randomUUID } from "node:crypto"
import { adminDb } from "@/lib/firebaseAdmin"
import { isControlledLiveOrder } from "@/lib/controlled-live-checkout"
import { reconcileWebhook } from "@/lib/checkout-fulfillment"
import { isOrderId, ReconciliationError } from "@/lib/checkout-fulfillment-core"

const collection = "controlledAsaasWebhookJobs"
// null means no controlled-order match: the existing webhook keeps handling it.
export async function enqueueControlledAsaasWebhook(event:Record<string,any>, reversalHint?:string):Promise<{key:string|null}|null> {
  if (!adminDb) return null
  const db=adminDb, paymentId=event.payment.id
  const key=createHash("sha256").update(event.id).digest("hex")
  const ref=db.collection(collection).doc(key)
  return db.runTransaction(async tx=>{
    const mapping=(await tx.get(db.collection("payments").doc(paymentId))).data()
    const orderId=mapping?.orderId??event.payment.externalReference
    if(!isOrderId(orderId))return null
    const order=(await tx.get(db.collection("checkoutOrders").doc(orderId))).data()
    if(!order||!isControlledLiveOrder(order)||order.gatewayCustomerId!==event.payment.customer||
       (order.gatewayId&&order.gatewayId!==paymentId)||(mapping&&mapping.uid!==order.uid))return null
    if(!/^[\w:-]{1,200}$/.test(event.id)) throw new ReconciliationError(400,"INVALID_EVENT","Notificação inválida.")
    const previous=(await tx.get(ref)).data()
    if(previous) {
      if(previous.paymentId!==paymentId) throw new ReconciliationError(409,"EVENT_MISMATCH","Notificação inválida.")
      return {key:previous.status==="done"?null:key}
    }
    tx.create(ref,{eventId:event.id,paymentId,orderId,reversalHint:reversalHint??null,status:"pending",leaseUntil:0,createdAt:new Date()})
    return {key}
  })
}
export async function processControlledAsaasWebhook(key:string) {
  if(!adminDb)return false
  const db=adminDb,ref=db.collection(collection).doc(key),fence=randomUUID()
  const job=await db.runTransaction(async tx=>{
    const current=(await tx.get(ref)).data()
    if(!current||current.status!=="pending"||Number(current.leaseUntil)>Date.now())return null
    tx.update(ref,{leaseUntil:Date.now()+180_000,fence})
    return current
  })
  if(!job)return false
  let done=false
  try {
    const result=await reconcileWebhook("asaas",job.paymentId,job.eventId,job.reversalHint??undefined,job.orderId)
    done=result.ok
  }catch{/* persisted job remains pending for retry */}
  await db.runTransaction(async tx=>{
    const current=(await tx.get(ref)).data()
    if(current?.fence===fence)tx.update(ref,{status:done?"done":"pending",leaseUntil:0,updatedAt:new Date()})
  })
  return done
}
export async function drainControlledAsaasWebhooks() {
  if(!adminDb)return {processed:0,failed:0}
  const jobs=await adminDb.collection(collection).where("status","==","pending").limit(4).get()
  let processed=0,failed=0
  for(const job of jobs.docs){try{if(await processControlledAsaasWebhook(job.id))processed++;else failed++}catch{failed++}}
  return {processed,failed}
}
