import test from "node:test"
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { randomUUID } from "node:crypto"
const store=new Map()
let calls=0,fail=false
const db={
  collection(name){return {doc(id){return {path:name+"/"+id}}}},
  async runTransaction(fn){return fn({
    get:async ref=>({data:()=>store.get(ref.path)}),
    create:(ref,value)=>{if(store.has(ref.path))throw Error("duplicate");store.set(ref.path,value)},
    update:(ref,value)=>store.set(ref.path,{...store.get(ref.path),...value}),
  })}
}
globalThis.mockControl={db,reconcile:async(...args)=>{calls++;if(fail)throw Error("unavailable");assert.equal(args[4],orderId);return new Response(null,{status:200})}}
const hooks=registerHooks({resolve(specifier,context,nextResolve){
  if(specifier==="@/lib/firebaseAdmin")return {url:"data:text/javascript,export const adminDb=globalThis.mockControl.db",shortCircuit:true}
  if(specifier==="@/lib/checkout-fulfillment")return {url:"data:text/javascript,export const reconcileWebhook=globalThis.mockControl.reconcile",shortCircuit:true}
  if(specifier.startsWith("@/lib/"))return {url:new URL("../lib/"+specifier.slice(6)+".ts",import.meta.url).href,shortCircuit:true}
  return nextResolve(specifier,context)
}})
const {enqueueControlledAsaasWebhook,processControlledAsaasWebhook}=await import("../lib/controlled-asaas-webhook.ts")
hooks.deregister()
const orderId=randomUUID()
const order={controlledLiveTest:true,uid:"owner",gateway:"asaas",mode:"live",planType:"mensal",days:30,paymentMethod:"pix",amountCents:100,currency:"BRL",orderBumps:{ebook:false,protocolo:false},gatewayCustomerId:"cus_test"}
const event={id:"evt_test",event:"PAYMENT_RECEIVED",payment:{id:"pay_test",customer:"cus_test",externalReference:orderId}}
test("controlled webhook only takes ownership of a matching server order; durable retry and dedup",async()=>{
  store.set("checkoutOrders/"+orderId,{...order,controlledLiveTest:false})
  assert.equal(await enqueueControlledAsaasWebhook(event),null)
  store.set("checkoutOrders/"+orderId,order)
  assert.equal(await enqueueControlledAsaasWebhook({...event,payment:{...event.payment,customer:"cus_other"}}),null)
  const queued=await enqueueControlledAsaasWebhook(event)
  assert.ok(queued.key)
  assert.equal(calls,0)
  assert.equal((await enqueueControlledAsaasWebhook(event)).key,queued.key)
  fail=true
  assert.equal(await processControlledAsaasWebhook(queued.key),false)
  assert.equal(store.get("controlledAsaasWebhookJobs/"+queued.key).status,"pending")
  fail=false
  assert.equal(await processControlledAsaasWebhook(queued.key),true)
  assert.equal(store.get("controlledAsaasWebhookJobs/"+queued.key).status,"done")
  assert.equal((await enqueueControlledAsaasWebhook(event)).key,null)
  assert.equal(await processControlledAsaasWebhook(queued.key),false)
  assert.equal(calls,2)
})
