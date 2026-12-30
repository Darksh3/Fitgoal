import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { randomUUID } from "node:crypto"
import { PLAN_CATALOG } from "../lib/checkout-catalog.ts"
import { RECURRENCE_TERMS,CYCLES,recurringSelection,recurringConfigured,calendarNext,paidThrough,hostedCheckoutBody,hostedCheckoutUrl,exactRecurringPayment,cycleReceiptId,slotKey,slotBlocks,localDay } from "../lib/recurring-core.ts"
const orderId="12345678-1234-4123-8a23-123456789abc", uid="buyer1", email="buyer@example.com", customerId="cus_test1", subId="sub_test1", checkoutId="ae089xyz".replace("xyz","abc")+"-1234-4123-8a23-123456789abc"
const actualCheckoutId="ae089abc-1234-4123-8a23-123456789abc"
const base={version:1,orderId,uid,email,name:"Buyer",mode:"live",planType:"mensal",amountCents:2990,cycle:"MONTHLY",firstDueDate:"2026-12-30",acceptedTerms:RECURRENCE_TERMS,acceptedAtMs:Date.now(),status:"pending",customerId,checkoutId:actualCheckoutId}
const sub={id:subId,customer:customerId,billingType:"CREDIT_CARD",cycle:"MONTHLY",value:29.9,status:"ACTIVE"}
const pay=(id="pay_first",due="2026-12-30",status="CONFIRMED")=>({id,customer:customerId,subscription:subId,billingType:"CREDIT_CARD",value:29.9,status,dueDate:due,originalDueDate:due})
test("recurrence prices and cycles use the server catalog, not browser input",()=>{
 for(const [plan,price,cycle] of [["mensal",2990,"MONTHLY"],["trimestral",7990,"QUARTERLY"],["semestral",14990,"SEMIANNUALLY"]]){
  const result=recurringSelection({planType:plan,paymentMethod:"card",recurringConsent:true,termsVersion:RECURRENCE_TERMS,amount:1})
  assert.deepEqual(result,{planType:plan,amountCents:price,cycle})
  const body=hostedCheckoutBody({...base,...result},"https://fitgoal.com.br")
  assert.deepEqual(body.chargeTypes,["RECURRENT"]);assert.deepEqual(body.billingTypes,["CREDIT_CARD"])
  assert.equal(body.items.length,1);assert.equal(body.items[0].value,price/100);assert.equal(body.subscription.cycle,cycle)
  assert.equal(body.customer,customerId);assert.equal(body.externalReference,orderId)
 }
})
test("server rejects missing consent, stale terms, PIX and add-on recurrence",()=>{
 const good={planType:"mensal",paymentMethod:"card",recurringConsent:true,termsVersion:RECURRENCE_TERMS}
 for(const patch of [{recurringConsent:false},{recurringConsent:"true"},{termsVersion:"old"},{paymentMethod:"pix"},{planType:null},{orderBumps:{ebook:true}}])assert.throws(()=>recurringSelection({...good,...patch}))
})
test("live feature cannot be started in preview or without reminders",()=>{
 const env={ASAAS_RECURRING_ENABLED:"true",ASAAS_API_KEY:"abc",ASAAS_WEBHOOK_TOKEN:"abcdefghijklmnop",RESEND_API_KEY:"abc",CRON_SECRET:"abcdefghijklmnop",ASAAS_ENVIRONMENT:"production",VERCEL_ENV:"production",CHECKOUT_LIVE_ENABLED:"true"}
 assert.equal(recurringConfigured(env),true)
 for(const patch of [{VERCEL_ENV:"preview"},{CHECKOUT_LIVE_ENABLED:"false"},{CRON_SECRET:""},{RESEND_API_KEY:""},{ASAAS_RECURRING_ENABLED:"false"}])assert.equal(recurringConfigured({...env,...patch}),false)
 assert.equal(recurringConfigured({...env,ASAAS_ENVIRONMENT:"sandbox",VERCEL_ENV:"preview"}),true)
})
test("calendar months handle leap years, month-end and existing prepaid access",()=>{
 assert.equal(calendarNext("2028-01-31","mensal"),"2028-02-29")
 assert.equal(calendarNext("2027-02-28","mensal","2027-01-31"),"2027-03-31")
 assert.equal(calendarNext("2026-11-30","trimestral"),"2027-02-28")
 assert.equal(calendarNext("2026-12-31","semestral"),"2027-06-30")
 assert.equal(paidThrough(base,"2026-12-30",0).nextDueDate,"2027-01-30")
 assert.equal(paidThrough(base,"2026-12-30",Date.parse("2027-02-01")).expiresAtMs,Date.parse("2027-02-01"))
})
test("require exact subscription and payment identity, price, method, and due date",()=>{
 assert.equal(exactRecurringPayment(base,sub,pay()),true)
 for(const patch of [{customer:"cus_other"},{subscription:"sub_other"},{billingType:"PIX"},{value:0.01},{currency:"USD"},{installment:"ins_1"},{originalDueDate:"2026-12-29"}])assert.equal(exactRecurringPayment(base,sub,{...pay(),...patch}),false)
 for(const patch of [{cycle:"YEARLY"},{value:59.9},{customer:"cus_other"},{externalReference:"other"}])assert.equal(exactRecurringPayment(base,{...sub,...patch},pay()),false)
 assert.equal(slotBlocks("active"),true);assert.equal(slotBlocks("canceling"),true);assert.equal(slotBlocks("canceled"),false)
 assert.notEqual(cycleReceiptId("live","pay_1"),cycleReceiptId("test","pay_1"))
 assert.notEqual(cycleReceiptId("live","pay_1"),cycleReceiptId("live","pay_2"))
 assert.throws(()=>hostedCheckoutUrl("https://evil.example","live"))
})
// Real service code with serialized Firestore transactions and synthetic provider.
const source=readFileSync(new URL("../lib/recurring-server.ts",import.meta.url),"utf8")
async function harness(mode="live"){
 const records=new Map(), copy=v=>v===undefined?undefined:structuredClone(v), get=k=>copy(records.get(k)), set=(k,v)=>records.set(k,copy(v))
 const lock="asaasRecurringLocks/"+slotKey(uid,mode), root="asaasRecurringContracts/"+orderId
 set(root,{...base,mode});set(lock,{orderId,status:"pending",mode,uid})
 set("asaasRecurringCustomers/"+mode+"_"+customerId,{orderId,mode})
 set("users/"+uid,{uid,email,plan:"trial",subscriptionStatus:"active",subscriptionExpiresAt:new Date("2027-01-05T00:00:00Z"),hasPaid:false})
 set("leads/"+uid,{uid,email,status:"lead"})
 const account={uid,email,emailVerified:true}
 const snapshot=k=>({exists:records.has(k),data:()=>get(k)})
 const ref=k=>({id:k.split("/").at(-1),key:k,get:async()=>snapshot(k),collection:child=>({doc:id=>ref(k+"/"+child+"/"+id)})})
 let queue=Promise.resolve(), payment=pay(), subscription={...sub}, attempts=0
 const db={collection:name=>({doc:id=>ref(name+"/"+id)}),runTransaction:fn=>{
  const task=queue.then(async()=>{
   const actions=[];const tx={get:async(r)=>{assert.equal(actions.length,0,"reads must precede writes");return snapshot(r.key)},create:(r,v)=>actions.push(["create",r.key,v]),update:(r,v)=>actions.push(["update",r.key,v]),set:(r,v,opt)=>actions.push([opt?.merge?"updateOrCreate":"set",r.key,v])}
   const value=await fn(tx)
   for(const [op,key,v] of actions){if(op==="create")assert.equal(records.has(key),false);if(op==="update")assert.equal(records.has(key),true);set(key,op==="update"||op==="updateOrCreate"?{...get(key),...v}:v)}
   return value
  });queue=task.catch(()=>{});return task
 }}
 const mocks={adminDb:db,auth:{getUser:async()=>account},admin:{firestore:{FieldValue:{serverTimestamp:()=>new Date()},Timestamp:{fromMillis:v=>new Date(v)}}},
  asaasConfig:()=>({mode}),asaasCall:async(_,path)=>{if(path.startsWith("/payments/"))return copy(payment);if(path.startsWith("/subscriptions/"))return copy(subscription);throw Error(path)},
  checkoutIdentity:async()=>account,checkoutResponse:(v)=>Response.json(v),parseOrderBody:()=>{throw Error("not used")},readCheckoutBody:()=>{throw Error("not used")},checkoutError:()=>{},
  scheduleActivationPreparation:async()=>{attempts++},planState:()=>({ready:true})}
 const key="__recurring_fixture_"+randomUUID();globalThis[key]=mocks
 const transformed=source.replace('import "server-only"','')
 .replace('import { admin, adminDb, auth } from "@/lib/firebaseAdmin"','')
 .replace('import { asaasCall, asaasConfig, checkoutError, checkoutIdentity, checkoutResponse, parseOrderBody, readCheckoutBody } from "@/lib/checkout-orders"','')
 .replace('import { scheduleActivationPreparation } from "@/lib/activation-preparation"','')
 .replace('import { planState } from "@/lib/activation-preparation-core"','')
 .replaceAll('"@/lib/checkout-catalog"',JSON.stringify(new URL("../lib/checkout-catalog.ts",import.meta.url).href))
 .replaceAll('"@/lib/checkout-fulfillment-core"',JSON.stringify(new URL("../lib/checkout-fulfillment-core.ts",import.meta.url).href))
 .replaceAll('"@/lib/recurring-core"',JSON.stringify(new URL("../lib/recurring-core.ts",import.meta.url).href))
 assert.ok(!transformed.includes('from "@/'))
 const bindings="const {adminDb,auth,admin,asaasConfig,asaasCall,checkoutIdentity,checkoutResponse,parseOrderBody,readCheckoutBody,checkoutError,scheduleActivationPreparation,planState}=globalThis["+JSON.stringify(key)+"];\n"
 let svc
 try{svc=await import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(bindings+transformed)).toString("base64"))}finally{delete globalThis[key]}
 return {svc,get,set,root,lock,account,attempts:()=>attempts,patchPayment:p=>payment=p,patchSub:s=>subscription=s, event:(hint)=>svc.handleRecurringPaymentEvent({event:"PAYMENT_CONFIRMED",payment:{id:payment.id,customer:customerId}},hint)}
}
test("concurrent repeated payment events create one grant; next cycle extends once",async()=>{
 const h=await harness()
 await Promise.all([h.event(),h.event(),h.event()])
 assert.equal(h.get("users/"+uid).subscriptionExpiresAt.getTime(),Date.parse("2027-01-30T00:00:00-03:00"))
 assert.equal(h.get(h.root).status,"active")
 assert.equal(h.get(h.root).nextDueDate,"2027-01-30")
 assert.equal(h.attempts(),1)
 assert.equal(h.get("leads/"+uid).hasPaid,true)
 h.patchPayment(pay("pay_second","2027-01-30"))
 await Promise.all([h.event(),h.event()])
 assert.equal(h.get("users/"+uid).subscriptionExpiresAt.getTime(),Date.parse("2027-02-28T00:00:00-03:00"))
 assert.equal(h.get(h.root).nextDueDate,"2027-02-28")
})
test("sandbox paid event never changes real user, lead, or schedules generation",async()=>{
 const h=await harness("test"),user=h.get("users/"+uid),lead=h.get("leads/"+uid)
 await h.event()
 assert.deepEqual(h.get("users/"+uid),user);assert.deepEqual(h.get("leads/"+uid),lead);assert.equal(h.attempts(),0)
 assert.equal(h.get("paymentReceipts/"+cycleReceiptId("test","pay_first")).entitlementGranted,false)
})
test("pending payment does not grant, duplicate cycle requires review, refund remains sticky",async()=>{
 const h=await harness(),before=h.get("users/"+uid)
 h.patchPayment(pay("pay_first","2026-12-30","PENDING"));await h.event()
 assert.deepEqual(h.get("users/"+uid),before)
 h.patchPayment(pay());await h.event();const paid=h.get("users/"+uid)
 h.patchPayment(pay("pay_duplicate"));await h.event()
 assert.deepEqual(h.get("users/"+uid),paid);assert.equal(h.get(h.root).requiresReview,true)
 h.patchPayment(pay("pay_first","2026-12-30","REFUNDED"));await h.event("ASAAS_REFUND")
 h.patchPayment(pay());await h.event()
 assert.deepEqual(h.get("users/"+uid),paid)
 assert.equal(h.get("payments/pay_first").status,"REFUNDED")
})
test("provider cancellation event preserves paid access and delayed payment cannot reactivate recurring contract",async()=>{
 const h=await harness();await h.event();const paid=h.get("users/"+uid)
 await h.svc.handleRecurringSubscriptionEvent({event:"SUBSCRIPTION_DELETED",subscription:sub})
 assert.equal(h.get(h.root).status,"canceled");assert.equal(h.get(h.lock).status,"canceled")
 await h.event();assert.equal(h.get(h.root).status,"canceled")
 assert.deepEqual(h.get("users/"+uid),paid)
})
test("a subscription created event is not a payment grant",async()=>{
 const h=await harness(),user=h.get("users/"+uid)
 await h.svc.handleRecurringSubscriptionEvent({event:"SUBSCRIPTION_CREATED",subscription:sub})
 assert.deepEqual(h.get("users/"+uid),user)
 assert.equal(h.get(h.root).status,"pending")
})
test("checkout explicit consent and shared lock, reminders protected, account removal blocked",()=>{
 const ui=readFileSync(new URL("../app/checkout/page.tsx",import.meta.url),"utf8")
 assert.match(ui,/recurringConsent,setRecurringConsent\]=useState\(false\)/)
 assert.match(ui,/recurringMode&&!recurringConsent/)
 assert.match(readFileSync(new URL("../lib/checkout-orders.ts",import.meta.url),"utf8"),/asaasRecurringLocks/)
 assert.match(readFileSync(new URL("../app/api/cleanup-user/route.ts",import.meta.url),"utf8"),/ACTIVE_RECURRING/)
 assert.match(readFileSync(new URL("../app/api/cron/recurring-reminders/route.ts",import.meta.url),"utf8"),/timingSafeEqual/)
})
