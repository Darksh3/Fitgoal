import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  assertMatchingEvidence, assertPaymentMapping, assertMatchingReceipt, assertOrderShape,
  decideFulfillment, expiryForRenewal, publicCheckoutState, stripeObservation, asaasObservation,
  ownerMatches,
} from "../lib/checkout-fulfillment-core.ts"

const now=Date.parse("2026-12-30T12:00:00.000Z")
const day=86400000
const orderId="12345678-1234-4123-8a23-123456789abc"
const baseOrder={version:1,orderId,uid:"buyer1",email:"buyer@example.com",name:"Buyer",gateway:"stripe",gatewayId:"pi_example",mode:"live",paymentMethod:"card",planType:"mensal",days:30,amountCents:5990,currency:"BRL",orderBumps:{ebook:false,protocolo:false},status:"pending"}
const actor={uid:"buyer1",email:"buyer@example.com",emailVerified:true}
const observation={orderId,gatewayId:"pi_example",gateway:"stripe",mode:"live",amountCents:5990,currency:"BRL",paymentMethod:"card",state:"CONFIRMED",providerState:"succeeded"}
const user={uid:"buyer1",email:actor.email,subscriptionStatus:"active",subscriptionExpiresAt:new Date(now+10*day)}
const pay={orderId,userId:"buyer1",uid:"buyer1",gateway:"stripe",paymentId:"pi_example",amountCents:5990,currency:"BRL",mode:"live",test:false,status:"PENDING"}
const captured={id:"pi_example",metadata:{orderId},status:"succeeded",currency:"brl",amount:5990,amount_received:5990,livemode:true,payment_method_types:["card"],latest_charge:{id:"ch_example",payment_intent:"pi_example",status:"succeeded",paid:true,captured:true,disputed:false,refunded:false,amount_refunded:0,amount:5990,amount_captured:5990,currency:"brl",payment_method_details:{type:"card"}}}
const asaasOrder={...baseOrder,gateway:"asaas",gatewayId:"pay_example",gatewayCustomerId:"cus_example",paymentMethod:"pix"}
const asaasPayment={id:"pay_example",customer:"cus_example",externalReference:orderId,status:"RECEIVED",billingType:"PIX",value:59.9,confirmedDate:"2026-12-30"}
const finalize=(order=baseOrder,obs=observation,receipt=null,account=actor,profile=user,prior="PENDING")=>decideFulfillment(order,obs,receipt,profile,account,prior,now)

test("initial confirmed payment extends an existing valid term and emits exactly one live receipt",()=>{
  const t=finalize()
  assert.equal(t.orderStatus,"fulfilled")
  assert.equal(t.newReceipt.entitlementGranted,true)
  assert.equal(t.newReceipt.expiresAtMs,now+40*day)
  assert.equal(t.userPatch.subscriptionExpiresAtMs,now+40*day)
  assert.equal(t.userPatch.hasPaid,true)
  assert.equal(t.userPatch.planType,"mensal")
})
test("renewal starts at now when the previous term expired",()=>{
  assert.equal(expiryForRenewal({...user,subscriptionExpiresAt:new Date(now-day)},30,now),now+30*day)
})
test("renewal chooses maximum persisted expiry across date formats",()=>{
  assert.equal(expiryForRenewal({...user,expirationDate:new Date(now+15*day).toISOString(),planExpiresAt:{seconds:(now+20*day)/1000}},90,now),now+110*day)
})
test("active term with missing expiry is sent to review, not replaced",()=>{
  const t=finalize(baseOrder,observation,null,actor,{uid:actor.uid,subscriptionStatus:"active"})
  assert.equal(t.requiresReview,true)
  assert.equal(t.newReceipt,undefined)
})
test("duplicate callback cannot extend entitlement or generate a second receipt",()=>{
  const first=finalize()
  const t=finalize({...baseOrder,status:"fulfilled"},{...observation,state:"RECEIVED"},first.newReceipt)
  assert.equal(t.paymentStatus,"RECEIVED")
  assert.equal(t.newReceipt,undefined)
  assert.equal(t.userPatch,undefined)
})
test("late pending status cannot undo a real grant",()=>{
  const r=finalize().newReceipt
  const t=finalize({...baseOrder,status:"fulfilled"},{...observation,state:"PENDING"},r,actor,user,"CONFIRMED")
  assert.equal(t.paymentStatus,"CONFIRMED")
  assert.equal(t.orderStatus,"fulfilled")
})
test("test checkout simulates a receipt, never grants or modifies a user",()=>{
  const t=finalize({...baseOrder,mode:"test"},{...observation,mode:"test"})
  assert.equal(t.newReceipt.simulatedFulfillment,true)
  assert.equal(t.newReceipt.entitlementGranted,false)
  assert.equal(t.userPatch,undefined)
  const state=publicCheckoutState({...baseOrder,mode:"test",status:"fulfilled"},{status:"CONFIRMED"},t.newReceipt)
  assert.equal(state.simulatedFulfillment,true)
  assert.equal(state.success,false)
  assert.equal(state.accountProcessed,false)
})
test("a gateway-confirmed status without receipt is never presented as a grant",()=>{
  const result=publicCheckoutState(baseOrder,{status:"CONFIRMED"},null)
  assert.equal(result.entitlementGranted,false)
  assert.equal(result.success,false)
})
test("add-on-only purchase preserves existing subscription and grants only selected add-on",()=>{
  const t=finalize({...baseOrder,planType:null,days:0,amountCents:1490,orderBumps:{ebook:true,protocolo:false}},{...observation,amountCents:1490})
  assert.equal(t.userPatch.subscriptionExpiresAtMs,undefined)
  assert.equal(t.userPatch.planType,undefined)
  assert.deepEqual(t.userPatch.orderBumps,{ebook:true})
})
test("existing add-on owned by the user is never double granted under a different order",()=>{
  const t=finalize({...baseOrder,planType:null,days:0,amountCents:1490,orderBumps:{ebook:true,protocolo:false}},{...observation,amountCents:1490},null,actor,{...user,orderBumps:{ebook:true}})
  assert.equal(t.reviewReason,"ADDON_ALREADY_GRANTED")
  assert.equal(t.newReceipt,undefined)
})
test("unverified, disabled, missing, or different account does not receive access",()=>{
  for (const a of [null,{...actor,emailVerified:false},{...actor,disabled:true},{...actor,email:"other@example.com"},{...actor,uid:"other"}]){
    assert.equal(ownerMatches(baseOrder,a),false)
    assert.equal(finalize(baseOrder,observation,null,a).requiresReview,true)
    assert.equal(finalize(baseOrder,observation,null,a).newReceipt,undefined)
  }
})
test("blocked, missing or mismatched user profile does not receive access",()=>{
  for (const profile of [null,{...user,blocked:true},{...user,email:"other@example.com"},{...user,uid:"other"}]){
    const t=finalize(baseOrder,observation,null,actor,profile)
    assert.equal(t.requiresReview,true)
    assert.equal(t.newReceipt,undefined)
  }
})
test("refunds and chargebacks are sticky and cannot extend unrelated access",()=>{
  const receipt=finalize().newReceipt
  for(const state of ["REFUNDED","CHARGEBACK"]){
    const reversed=finalize({...baseOrder,status:"fulfilled"},{...observation,state},receipt)
    assert.equal(reversed.requiresReview,true)
    assert.equal(reversed.userPatch,undefined)
    assert.equal(reversed.newReceipt,undefined)
    const stale=finalize({...baseOrder,status:reversed.orderStatus,requiresReview:true},{...observation,state:"CONFIRMED"},receipt,actor,user,state)
    assert.equal(stale.paymentStatus,state)
    assert.equal(stale.newReceipt,undefined)
    const result=publicCheckoutState({...baseOrder,status:stale.orderStatus,requiresReview:true},{status:state},receipt)
    assert.equal(result.success,false)
  }
})
test("canceled order that later becomes paid requires independent review",()=>{
  assert.equal(finalize({...baseOrder,status:"canceled"}).requiresReview,true)
})
test("pending, declined, canceled, and overdue observations cannot grant",()=>{
  for (const state of ["PENDING","DECLINED","CANCELED","OVERDUE"]) {
    assert.equal(finalize(baseOrder,{...observation,state}).newReceipt,undefined)
  }
})
test("independent evidence rejects mismatched order, gateway, mode, amount, currency, or method",()=>{
  for (const patch of [{gatewayId:"pi_wrong"},{orderId:"12345678-1234-4123-8a23-123456789abd"},{gateway:"asaas"},{mode:"test"},{amountCents:100},{currency:"USD"},{paymentMethod:"pix"}]){
    assert.throws(()=>assertMatchingEvidence(baseOrder,{...observation,...patch}),/conciliação/i)
  }
  assertMatchingEvidence(asaasOrder,asaasObservation(asaasPayment,"live"))
  assert.throws(()=>assertMatchingEvidence(asaasOrder,asaasObservation({...asaasPayment,customer:"cus_other"},"live")),/conciliação/i)
})
test("mapping requires both owner fields plus immutable gateway, test and monetary identity",()=>{
  assert.doesNotThrow(()=>assertPaymentMapping(baseOrder,pay))
  for(const patch of [{uid:"other"},{userId:"other"},{orderId:"bad"},{gateway:"asaas"},{test:true},{mode:"test"},{currency:"USD"},{amountCents:1}]){
    assert.throws(()=>assertPaymentMapping(baseOrder,{...pay,...patch}),/conciliação/i)
  }
})
test("invalid plan duration and Asaas missing customer fail closed",()=>{
  assert.throws(()=>assertOrderShape({...baseOrder,days:180}),/revisão/i)
  assert.throws(()=>assertOrderShape({...asaasOrder,gatewayCustomerId:undefined}),/revisão/i)
})
test("receipt identity cannot be reassigned",()=>{
  const receipt=finalize().newReceipt
  for(const patch of [{uid:"other"},{amountCents:1},{mode:"test"},{simulatedFulfillment:true}]){
    assert.throws(()=>assertMatchingReceipt(baseOrder,{...receipt,...patch}),/conciliação/i)
  }
})
test("Stripe only releases on full, captured, card charge with expanded evidence",()=>{
  assert.equal(stripeObservation(captured).state,"CONFIRMED")
  for(const patch of [{latest_charge:"ch_example"},{amount_received:10},{latest_charge:{...captured.latest_charge,captured:false}},{latest_charge:{...captured.latest_charge,amount_captured:0}}]) {
    assert.throws(()=>stripeObservation({...captured,...patch}),/conciliação/i)
  }
  assert.equal(stripeObservation({...captured,payment_method_types:["card","link"]}).paymentMethod,"")
  assert.equal(stripeObservation({...captured,latest_charge:{...captured.latest_charge,amount_refunded:100}}).state,"REFUNDED")
  assert.equal(stripeObservation({...captured,latest_charge:{...captured.latest_charge,disputed:true}}).state,"CHARGEBACK")
})
test("Asaas only accepts paid states, exact amount and customer, no cash or installment",()=>{
  assert.equal(asaasObservation(asaasPayment,"live").state,"RECEIVED")
  assert.equal(asaasObservation({...asaasPayment,status:"CONFIRMED"},"live").state,"CONFIRMED")
  assertMatchingEvidence({...asaasOrder,paymentMethod:"card"},asaasObservation({...asaasPayment,billingType:"CREDIT_CARD"},"live"))
  assert.throws(()=>assertMatchingEvidence({...asaasOrder,paymentMethod:"card"},asaasObservation({...asaasPayment,billingType:"PIX"},"live")),/conciliação/i)
  assert.equal(asaasObservation({...asaasPayment,status:"RECEIVED_IN_CASH"},"live").state,"REVIEW_REQUIRED")
  assert.equal(asaasObservation({...asaasPayment,installment:"ins_test"},"live").state,"REVIEW_REQUIRED")
  assert.equal(asaasObservation({...asaasPayment,status:"REFUNDED"},"live").state,"REFUNDED")
  assert.equal(asaasObservation({...asaasPayment,status:"CHARGEBACK_REQUESTED"},"live").state,"CHARGEBACK")
  assert.throws(()=>asaasObservation({...asaasPayment,value:59.999},"live"),/revisão/i)
})
test("route boundaries enforce owner lookup and provider retrieval rather than trusting payloads",()=>{
  const read=(p)=>readFileSync(new URL(".."+p,import.meta.url),"utf8")
  const source=read("/lib/checkout-fulfillment.ts")
  const stripe=read("/app/api/webhooks/stripe/route.ts")
  const asaas=read("/app/api/webhooks/asaas/route.ts")
  const check=read("/app/api/check-payment-status/route.ts")
  const handle=read("/app/api/handle-post-checkout/route.tsx")
  assert.match(source,/checkoutIdentity\(request\)/)
  assert.match(source,/stripe\.paymentIntents\.retrieve\(paymentId/)
  assert.match(source,/asaasCall\(config, "\/payments\/" \+/)
  assert.match(source,/tx\.create\(receiptRef, transition\.newReceipt\)/)
  assert.match(source,/tx\.update\(userRef/)
  assert.match(source,/tx\.create\(jobRef/)
  assert.match(source,/canReconcileLiveOrder\(process\.env,/)
  assert.match(asaas,/verifyAsaasToken\(request\)/)
  assert.match(source,/timingSafeEqual/)
  assert.match(stripe,/webhooks\.constructEvent\(body, sig/)
  assert.match(stripe,/CHECKOUT_STRIPE_ENABLED !== "true"/)
  assert.match(check,/ownedPaymentStatus\(request/)
  assert.match(handle,/ownedPaymentStatus\(request, \{ orderId:body\.orderId, paymentId:body\.paymentId \}, true\)/)
  assert.doesNotMatch(handle,/new Resend|createUser|deleteUser|where\("email"/)
})

test("controlled Pix grants exactly one real 30-day receipt after RECEIVED, not CONFIRMED",()=>{
  const order={...asaasOrder,amountCents:100,controlledLiveTest:true}
  const obs=asaasObservation({...asaasPayment,value:1},"live")
  const pending=finalize(order,{...obs,state:"CONFIRMED"},null,actor,{uid:actor.uid,email:actor.email})
  assert.equal(pending.orderStatus,"pending"); assert.equal(pending.newReceipt,undefined)
  const t=finalize(order,obs,null,actor,{uid:actor.uid,email:actor.email})
  assert.equal(t.newReceipt.controlledLiveTest,true);assert.equal(t.newReceipt.entitlementGranted,true)
  assert.equal(t.newReceipt.expiresAtMs,now+30*day)
  assert.equal(t.userPatch.controlledLiveTest,true)
  assert.equal(publicCheckoutState({...order,status:"fulfilled"},{status:"RECEIVED"},t.newReceipt).controlledLiveTest,true)
  const repeated=finalize({...order,status:"fulfilled"},obs,t.newReceipt)
  assert.equal(repeated.newReceipt,undefined);assert.equal(repeated.userPatch,undefined)
  assert.throws(()=>finalize(order,{...obs,amountCents:2990}))
  assert.equal(finalize({...order,status:"fulfilled"},{...obs,state:"REFUNDED"},t.newReceipt).requiresReview,true)
})
