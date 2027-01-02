import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { randomUUID } from "node:crypto"

const source=readFileSync(new URL("../lib/checkout-fulfillment.ts",import.meta.url),"utf8")
const orderId="12345678-1234-4123-8a23-123456789abc"
const paymentId="pay_example"
const uid="buyer1"
const email="buyer@example.com"
const account={uid,email,emailVerified:true}
const day=86400000
const withEnvironment=async (mode,fn)=>{
  const env={VERCEL_ENV:mode==="live"?"production":"preview",CHECKOUT_LIVE_ENABLED:mode==="live"?"true":"false",CHECKOUT_STRIPE_ENABLED:"false",ASAAS_WEBHOOK_TOKEN:"a-test-token-not-a-secret"}
  const previous=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]))
  Object.assign(process.env,env)
  try{return await fn()}finally{
    for(const [key,value] of Object.entries(previous)) if(value===undefined)delete process.env[key];else process.env[key]=value
  }
}
const request=(who=uid)=>new Request("https://example.invalid/api/check-payment-status",{headers:{"x-test-actor":who}})

/**
 * Exercise the real application service with an in-memory transactional
 * Firestore substitute and provider fixtures. No network, credentials, or
 * real Firebase writes. A serialized commit is used to model the retryable
 * contention boundary (not a substitute for Firestore emulator E2E).
 */
async function harness(mode="live", { paymentMethod="card", status="CONFIRMED", planType="mensal", bumps={ebook:false,protocolo:false} }={}) {
  const amountCents=(planType?5990:0) + 1490*(Number(bumps.ebook)+Number(bumps.protocolo))
  const records=new Map()
  const copy=(v)=>v===undefined?undefined:structuredClone(v)
  const set=(key,value)=>records.set(key,copy(value))
  const get=(key)=>copy(records.get(key))
  const snap=(key)=>({exists:records.has(key),data:()=>get(key)})
  const existingExpiry=Date.now()+7*day
  const initialUser={uid,email,subscriptionStatus:"active",subscriptionExpiresAt:new Date(existingExpiry)}
  set("users/"+uid,initialUser)
  set("leads/"+uid,{uid,email,status:"lead"})
  set("checkoutOrders/"+orderId,{version:1,orderId,uid,email,name:"Buyer",gateway:"asaas",gatewayId:paymentId,gatewayCustomerId:"cus_example",mode,paymentMethod,planType,days:planType?30:0,amountCents,currency:"BRL",orderBumps:bumps,status:"pending"})
  set("payments/"+paymentId,{orderId,userId:uid,uid,gateway:"asaas",paymentId,amountCents,currency:"BRL",mode,test:mode==="test",status:"PENDING"})
  let payment={id:paymentId,customer:"cus_example",externalReference:orderId,status,billingType:paymentMethod==="card"?"CREDIT_CARD":paymentMethod.toUpperCase(),value:amountCents/100}
  let providerCalls=0
  const preparations=[]
  let queue=Promise.resolve()
  const db={
    collection:(name)=>({doc:(id)=>({key:name+"/"+id,get:async()=>snap(name+"/"+id)})}),
    runTransaction:async(fn)=>{
      const pending=queue.then(async()=>{
        const actions=[]
        const transaction={
          get:async(ref)=>{assert.equal(actions.length,0,"Firestore transaction reads must precede all writes");return snap(ref.key)},
          create:(ref,data)=>actions.push({op:"create",key:ref.key,data:copy(data)}),
          update:(ref,data)=>actions.push({op:"update",key:ref.key,data:copy(data)}),
        }
        const result=await fn(transaction)
        for(const {op,key} of actions){
          if(op==="create")assert.equal(records.has(key),false,"create must not overwrite any existing record")
          if(op==="update")assert.equal(records.has(key),true,"update must address an existing record")
        }
        for(const {op,key,data} of actions)set(key,op==="create"?data:{...get(key),...data})
        return result
      })
      queue=pending.catch(()=>{})
      return pending
    },
  }
  const mocks={
    scheduleActivationPreparation:async (uid,create)=>{preparations.push([uid,create])},
    admin:{firestore:{FieldValue:{serverTimestamp:()=>new Date()},Timestamp:{fromMillis:(value)=>new Date(value)}}},
    adminDb:db,
    auth:{getUser:async(v)=>v===uid?account:{uid:v,email:"other@example.com",emailVerified:true}},
    checkoutIdentity:async(req)=>{const actor=req.headers.get("x-test-actor");return actor===uid?account:actor==="other"?{uid:"other",email:"other@example.com"}:Response.json({error:"Unauthorized"},{status:401})},
    configuredCheckoutMode:()=>{if(mode==="live"&&(process.env.VERCEL_ENV!=="production"||process.env.CHECKOUT_LIVE_ENABLED!=="true"))throw new Error("live disabled");return mode},
    asaasConfig:()=>({mode}),
    asaasCall:async(_config,path)=>{providerCalls++;assert.equal(path,"/payments/"+paymentId);return copy(payment)},
    Stripe:class {constructor(){throw Error("Stripe must remain disabled in Asaas-only tests")}},
  }
  const key="__fitgoal_mock_"+randomUUID()
  globalThis[key]=mocks
  const transformed=source
    .replace('import { scheduleActivationPreparation } from "@/lib/activation-preparation"','')
    .replace('"@/lib/activation-preparation-core"',JSON.stringify(new URL("../lib/activation-preparation-core.ts",import.meta.url).href))
    .replace('import Stripe from "stripe"','')
    .replace('import { admin, adminDb, auth } from "@/lib/firebaseAdmin"','')
    .replace('import { checkoutIdentity, configuredCheckoutMode, asaasConfig, asaasCall } from "@/lib/checkout-orders"','')
    .replace('"@/lib/controlled-live-checkout"',JSON.stringify(new URL("../lib/controlled-live-checkout.ts",import.meta.url).href))
    .replace('"@/lib/checkout-catalog"',JSON.stringify(new URL("../lib/checkout-catalog.ts",import.meta.url).href))
    .replace('"@/lib/checkout-fulfillment-core"',JSON.stringify(new URL("../lib/checkout-fulfillment-core.ts",import.meta.url).href))
  assert.ok(!transformed.includes('from "@/'),"all external integrations must be injected in test")
  const bindings="const {admin,adminDb,auth,checkoutIdentity,configuredCheckoutMode,asaasConfig,asaasCall,Stripe,scheduleActivationPreparation}=globalThis["+JSON.stringify(key)+"];\n"
  let svc
  try{svc=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(bindings+transformed)).toString("base64"))}
  finally{delete globalThis[key]}
  return {svc,records,set,get,preparations,existingExpiry,initialUser,providerCalls:()=>providerCalls,
    patchPayment:(patch)=>{payment={...payment,...patch}}}
}
test("simulated concurrent Asaas webhooks and owner reconciliation grant one term, one receipt and one job",()=>withEnvironment("live",async()=>{
  const h=await harness("live")
  const event=(id)=>h.svc.reconcileWebhook("asaas",paymentId,id)
  await Promise.all([event("evt_A"),event("evt_A"),event("evt_B"),event("evt_C"),h.svc.ownedPaymentStatus(request(),{paymentId},true)])
  const profile=h.get("users/"+uid)
  assert.equal(profile.subscriptionExpiresAt.getTime(),h.existingExpiry+30*day)
  assert.equal(profile.hasPaid,true)
  assert.equal(h.get("paymentReceipts/"+orderId).entitlementGranted,true)
  assert.equal(h.get("leads/"+uid).status,"customer")
  assert.equal(h.get("postPurchaseJobs/"+orderId).status,"pending")
  assert.ok(h.preparations.length > 0)
  assert.ok(h.preparations.every(call=>call[0]===uid&&call[1]===true))
  const response=await h.svc.ownedPaymentStatus(request(),{paymentId})
  assert.equal((await response.json()).entitlementGranted,true)
  const before=h.providerCalls()
  const duplicate=await event("evt_A")
  assert.equal((await duplicate.json()).duplicate,true)
  assert.equal(h.providerCalls(),before,"already processed event must avoid additional gateway GET")
}))
test("sandbox receipt never updates users/leads/jobs even with a complete paid card fixture",()=>withEnvironment("test",async()=>{
  const h=await harness("test")
  const beforeLead=h.get("leads/"+uid)
  await h.svc.reconcileWebhook("asaas",paymentId,"evt_test")
  assert.deepEqual(h.get("users/"+uid),h.initialUser)
  assert.deepEqual(h.get("leads/"+uid),beforeLead)
  assert.equal(h.get("paymentReceipts/"+orderId).entitlementGranted,false)
  assert.equal(h.get("postPurchaseJobs/"+orderId),undefined)
  assert.equal(h.preparations.length,0)
  const state=await (await h.svc.ownedPaymentStatus(request(),{paymentId})).json()
  assert.equal(state.test,true)
  assert.equal(state.simulatedFulfillment,true)
  assert.equal(state.success,false)
}))
test("owner GET is read only and other UID cannot view or reconcile any payment",()=>withEnvironment("live",async()=>{
  const h=await harness("live")
  const snapshot=await h.svc.ownedPaymentStatus(request(),{paymentId})
  assert.equal((await snapshot.json()).status,"PENDING")
  assert.equal(h.providerCalls(),0)
  await assert.rejects(h.svc.ownedPaymentStatus(request("other"),{paymentId},true),{httpStatus:404})
  await assert.rejects(h.svc.ownedPaymentStatus(request("other"),{orderId},false),{httpStatus:404})
  assert.equal(h.providerCalls(),0)
}))
test("webhook racing a not-yet-persisted gateway mapping requests retry without user mutations",()=>withEnvironment("live",async()=>{
  const h=await harness("live")
  h.records.delete("payments/"+paymentId)
  const order=h.get("checkoutOrders/"+orderId)
  delete order.gatewayId
  h.set("checkoutOrders/"+orderId,{...order,status:"creating"})
  await assert.rejects(h.svc.reconcileWebhook("asaas",paymentId,"evt_early"),{httpStatus:503})
  assert.deepEqual(h.get("users/"+uid),h.initialUser)
  assert.equal(h.get("paymentReceipts/"+orderId),undefined)
}))
test("verified Asaas reversal blocks success while protecting unrelated paid access",()=>withEnvironment("live",async()=>{
  const h=await harness("live")
  await h.svc.reconcileWebhook("asaas",paymentId,"evt_paid")
  const old=h.get("users/"+uid)
  h.patchPayment({status:"REFUNDED"})
  await h.svc.reconcileWebhook("asaas",paymentId,"evt_refunded")
  h.patchPayment({status:"CONFIRMED"})
  await h.svc.reconcileWebhook("asaas",paymentId,"evt_late")
  assert.deepEqual(h.get("users/"+uid),old)
  const state=await (await h.svc.ownedPaymentStatus(request(),{paymentId},true)).json()
  assert.equal(state.requiresReview,true)
  assert.equal(state.entitlementGranted,false)
  assert.equal(state.status,"REFUNDED")
}))
test("Asaas token validation rejects wrong or absent secret before any provider request",()=>withEnvironment("test",async()=>{
  const h=await harness("test")
  const make=(token)=>new Request("https://example.invalid/webhook",{headers:token?{"asaas-access-token":token}:{}})
  assert.doesNotThrow(()=>h.svc.verifyAsaasToken(make("a-test-token-not-a-secret")))
  assert.throws(()=>h.svc.verifyAsaasToken(make("bad-token")),{httpStatus:401})
  assert.throws(()=>h.svc.verifyAsaasToken(make()),{httpStatus:401})
  assert.equal(h.providerCalls(),0)
}))
