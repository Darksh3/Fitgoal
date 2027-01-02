import test from "node:test"
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { randomUUID, createHash } from "node:crypto"
import {
  PLAN_CATALOG, ADDON_PRICE_CENTS, CheckoutError, parseCheckoutSelection,
  requireDisplayedAmount, requireBuyerEmail, checkoutModeFromEnvironment, checkoutRequestId,
  requireMatchingOrder, priorReservationCanRelease, isGatewayId,
} from "../lib/checkout-catalog.ts"

test("catalog computes exact integer cents without trusting client totals", () => {
  assert.equal(ADDON_PRICE_CENTS,1490)
  assert.deepEqual(Object.values(PLAN_CATALOG).map(p=>[p.amountCents,p.days]),[[2990,30],[7990,90],[14990,180]])
  assert.deepEqual(Object.values(PLAN_CATALOG).map(p=>p.previousAmountCents),[5990,17990,23990])
  assert.throws(()=>requireDisplayedAmount("59.90",2990),CheckoutError)
  assert.deepEqual(parseCheckoutSelection({planType:"mensal",orderBumps:{ebook:true,protocolo:true},amount:1}),{
    planType:"mensal",days:30,orderBumps:{ebook:true,protocolo:true},amountCents:5970,currency:"BRL",
  })
  assert.deepEqual(parseCheckoutSelection({planType:null,orderBumps:{ebook:true}}),{
    planType:null,days:0,orderBumps:{ebook:true,protocolo:false},amountCents:1490,currency:"BRL",
  })
  for(const value of ["1","NaN",NaN,Infinity,-59.90,59.90001,"5.99e1",{},true]) assert.throws(()=>requireDisplayedAmount(value,2990),CheckoutError)
  for(const value of [29.90,"29.90"]) assert.doesNotThrow(()=>requireDisplayedAmount(value,2990))
  for(const body of [{planType:"hasOwnProperty"},{planType:"annual"},{planType:null},{planType:"mensal",orderBumps:{ebook:"true"}},{planType:"mensal",orderBumps:{arbitrary:true}}]) {
    assert.throws(()=>parseCheckoutSelection(body),CheckoutError)
  }
})
test("test mode must be explicitly configured; live requires production and opt-in",()=>{
  const cases=[
    ["stripe",{STRIPE_SECRET_KEY:"sk_test_fake",VERCEL_ENV:"preview"},"test"],
    ["stripe",{STRIPE_SECRET_KEY:"sk_live_fake",VERCEL_ENV:"production",CHECKOUT_LIVE_ENABLED:"true"},"live"],
    ["asaas",{ASAAS_API_KEY:"fake",ASAAS_ENVIRONMENT:"sandbox"},"test"],
    ["asaas",{ASAAS_API_KEY:"fake",ASAAS_ENVIRONMENT:"production",VERCEL_ENV:"production",CHECKOUT_LIVE_ENABLED:"true"},"live"],
  ]
  for(const [gateway,env,mode] of cases) assert.equal(checkoutModeFromEnvironment(gateway,env),mode)
  for(const [gateway,env] of [
    ["stripe",{STRIPE_SECRET_KEY:"sk_live_fake",VERCEL_ENV:"preview",CHECKOUT_LIVE_ENABLED:"true"}],
    ["stripe",{STRIPE_SECRET_KEY:"sk_live_fake",VERCEL_ENV:"production"}],
    ["stripe",{STRIPE_SECRET_KEY:"unknown"}],["asaas",{ASAAS_API_KEY:"fake"}],
    ["asaas",{ASAAS_API_KEY:"fake",ASAAS_ENVIRONMENT:"production",VERCEL_ENV:"preview",CHECKOUT_LIVE_ENABLED:"true"}],
  ]) assert.throws(()=>checkoutModeFromEnvironment(gateway,env),CheckoutError)
})
test("verified account email and UUID matching, credit reservation and gateway identifiers are strict",()=>{
  const id=randomUUID()
  assert.equal(checkoutRequestId(id.toUpperCase()),id)
  assert.throws(()=>checkoutRequestId("../other"))
  assert.equal(requireBuyerEmail("User@EXAMPLE.test","user@example.test",true),"user@example.test")
  assert.throws(()=>requireBuyerEmail("user@example.test","other@example.test",true))
  assert.throws(()=>requireBuyerEmail("user@example.test","user@example.test",false))
  const base={version:1,uid:"owner",mode:"test"}
  for(const status of ["creating","pending","failed","review_required","refunded"]) assert.equal(priorReservationCanRelease({...base,status},"owner","test"),false)
  for(const status of ["canceled","fulfilled"]) assert.equal(priorReservationCanRelease({...base,status},"owner","test"),true)
  assert.equal(priorReservationCanRelease({...base,status:"fulfilled",requiresReview:true},"owner","test"),false)
  assert.equal(priorReservationCanRelease({...base,status:"fulfilled"},"other","test"),false)
  assert.equal(priorReservationCanRelease({...base,status:"fulfilled"},"owner","live"),false)
  assert.equal(isGatewayId("asaas","pay_abc-123"),true)
  assert.equal(isGatewayId("stripe","pay_abc123"),false)
  assert.equal(isGatewayId("stripe","pi_../../x"),false)
  const immutable={...parseCheckoutSelection({planType:"mensal"}),version:1,uid:"owner",email:"user@example.test",name:"Test User",paymentMethod:"card",mode:"test",gateway:"stripe",fingerprint:"abc"}
  requireMatchingOrder({...immutable,status:"creating"},immutable)
  for(const fields of [{uid:"other"},{amountCents:1},{days:180},{mode:"live"},{fingerprint:"different"},{orderBumps:{ebook:true,protocolo:false}},{gateway:"asaas"}]) assert.throws(()=>requireMatchingOrder({...immutable,...fields},immutable),CheckoutError)
})

// Execute actual API routes with entirely in-memory Auth, Firestore and
// gateways. Hooks resolve local TS aliases; no SDK/network credential used.
const store=new Map()
let queued=Promise.resolve()
let calls, intents, asaasPayments, customerFails, ambiguousAsaas, authAccounts, stripeDelay
const clone=value=>value===undefined?undefined:structuredClone(value)
const snapshot=path=>({exists:store.has(path),data:()=>clone(store.get(path))})
const db={
  collection(name){return {doc(id){return {path:name+"/"+id, get:async()=>snapshot(name+"/"+id)}}}},
  runTransaction(fn) {
    const run=queued.then(async()=>{
      const writes=[]
      const tx={
        get:async ref=>snapshot(ref.path),
        create:(ref,data)=>writes.push(()=>{if(store.has(ref.path))throw Error("already exists");store.set(ref.path,clone(data))}),
        set:(ref,data,options)=>writes.push(()=>store.set(ref.path, options?.merge ? {...store.get(ref.path),...clone(data)}:clone(data))),
        update:(ref,data)=>writes.push(()=>{if(!store.has(ref.path))throw Error("missing record");store.set(ref.path,{...store.get(ref.path),...clone(data)})}),
      }
      const out=await fn(tx)
      writes.forEach(write=>write())
      return out
    })
    queued=run.catch(()=>undefined)
    return run
  },
}
const auth={
  async verifyIdToken(token,checkRevoked){assert.equal(checkRevoked,true);if(!authAccounts[token])throw Error("bad token");return {uid:token,email:authAccounts[token].email,email_verified:authAccounts[token].emailVerified}},
  async getUser(uid){if(!authAccounts[uid])throw Error("bad account");return {uid,...authAccounts[uid]}},
}
class StripeMock {
  constructor(key,options){
    assert.equal(key,"sk_test_unit")
    assert.equal(options?.maxNetworkRetries,0)
    this.paymentIntents={
      create:async (parameters,opts)=>{
        calls.stripeCreate++
        assert.equal(parameters.currency,"brl")
        assert.deepEqual(parameters.payment_method_types,["card"])
        assert.equal(opts.idempotencyKey,"fitgoal-v1:"+parameters.metadata.orderId)
        const id="pi_"+parameters.metadata.orderId.replace(/-/g,"")
        const prior=intents.get(id)
        if(prior)return clone(prior)
        if(stripeDelay) await new Promise(resolve=>setTimeout(resolve,10))
        const existing=intents.get(id)
        if(existing)return clone(existing)
        const item={id,amount:parameters.amount,currency:parameters.currency,metadata:parameters.metadata,status:"requires_payment_method",livemode:false,client_secret:id+"_secret_mock",payment_method_types:["card"]}
        intents.set(id,item)
        return clone(item)
      },
      retrieve:async id=>{calls.stripeRetrieve++;if(!intents.has(id))throw Error("bad id");return clone(intents.get(id))}
    }
  }
}
globalThis.checkoutMock={db,auth,StripeMock}
const hooks=registerHooks({resolve(specifier,context,nextResolve){
  if(specifier==="@/lib/firebaseAdmin")return {url:"data:text/javascript,export const adminDb=globalThis.checkoutMock.db;export const auth=globalThis.checkoutMock.auth;export const admin={firestore:{FieldValue:{serverTimestamp:()=>new Date()}}}",shortCircuit:true}
  if(specifier==="stripe")return {url:"data:text/javascript,export default globalThis.checkoutMock.StripeMock;",shortCircuit:true}
  if(specifier.startsWith("@/lib/"))return {url:new URL("../lib/"+specifier.slice(6)+".ts",import.meta.url).href,shortCircuit:true}
  return nextResolve(specifier,context)
}})
const stripe=await import("../app/api/create-stripe-payment-intent/route.ts")
const asaas=await import("../app/api/create-asaas-payment/route.ts")
const pix=await import("../app/api/get-pix-qrcode/route.ts")
const bumps=await import("../app/api/check-order-bumps-purchased/route.ts")
const availability=await import("../app/api/checkout-availability/route.ts")
const legacyCard=await import("../app/api/process-asaas-card/route.ts")
hooks.deregister()
const oldFetch=globalThis.fetch
const envKeys=["STRIPE_SECRET_KEY","NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY","STRIPE_WEBHOOK_SECRET","ASAAS_API_KEY","ASAAS_ENVIRONMENT","ASAAS_WEBHOOK_TOKEN","VERCEL_ENV","CHECKOUT_LIVE_ENABLED","CHECKOUT_STRIPE_ENABLED","CHECKOUT_LIVE_TEST_EMAIL_SHA256","CHECKOUT_LIVE_TEST_AMOUNT_CENTS"]
const oldEnv=Object.fromEntries(envKeys.map(k=>[k,process.env[k]]))
function setup() {
  store.clear()
  calls={stripeCreate:0,stripeRetrieve:0,customers:0,asaasCreate:0,asaasGet:0}
  intents=new Map()
  asaasPayments=new Map()
  customerFails=false
  ambiguousAsaas=false
  stripeDelay=false
  authAccounts={owner:{email:"owner@example.test",emailVerified:true},other:{email:"other@example.test",emailVerified:true},unverified:{email:"unverified@example.test",emailVerified:false}}
  for(const [uid,record] of Object.entries(authAccounts)) store.set("users/"+uid,{uid,email:record.email,orderBumps:{}})
  Object.assign(process.env,{STRIPE_SECRET_KEY:"sk_test_unit",NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:"pk_test_unit",STRIPE_WEBHOOK_SECRET:"whsec_fake",ASAAS_API_KEY:"mock-only",ASAAS_ENVIRONMENT:"sandbox",ASAAS_WEBHOOK_TOKEN:"mock-webhook-token",VERCEL_ENV:"preview",CHECKOUT_LIVE_ENABLED:"false",CHECKOUT_STRIPE_ENABLED:"true"})
  globalThis.fetch=async (url,options)=>{
    const parsed=new URL(url)
    assert.equal(parsed.origin,process.env.ASAAS_ENVIRONMENT==="production"?"https://api.asaas.com":"https://api-sandbox.asaas.com")
    assert.equal(options.headers.access_token,"mock-only")
    const path=parsed.pathname
    if(options.method==="POST"&&path==="/v3/customers"){
      calls.customers++
      if(customerFails)return Response.json({error:"mock customer invalid"}, {status:400})
      const data=JSON.parse(options.body)
      assert.equal(data.cpfCnpj,"52998224725")
      return Response.json({id:"cus_mock_"+calls.customers})
    }
    if(options.method==="POST"&&path==="/v3/payments"){
      calls.asaasCreate++
      const data=JSON.parse(options.body)
      assert.equal(data.creditCard,undefined)
      assert.equal(data.creditCardHolderInfo,undefined)
      assert.equal(data.creditCardToken,undefined)
      const id="pay_"+data.externalReference.replace(/-/g,"")
      const payment={id,customer:data.customer,externalReference:data.externalReference,billingType:data.billingType,value:data.value,status:"PENDING",bankSlipUrl:"https://www.asaas.com/b/pdf/mock",invoiceUrl:"https://sandbox.asaas.com/i/mock-invoice"}
      asaasPayments.set(id,payment)
      if(ambiguousAsaas)throw Error("connection dropped after gateway accepted")
      return Response.json(payment)
    }
    calls.asaasGet++
    if(path==="/v3/payments"){
      return Response.json({data:[...asaasPayments.values()].filter(v=>v.externalReference===parsed.searchParams.get("externalReference")),hasMore:false})
    }
    if(path.endsWith("/pixQrCode"))return Response.json({encodedImage:"mockBase64",payload:"mockPayerCode"})
    if(path.endsWith("/identificationField"))return Response.json({identificationField:"12345678901234567890123456789012345678901234567"})
    const result=asaasPayments.get(path.split("/").at(-1))
    return Response.json(result??{}, {status:result?200:404})
  }
}
function request(route,body,token="owner"){
  const headers={"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})}
  return new Request("https://fitgoal.example.test/api/"+route,{method:"POST",headers,body:JSON.stringify(body)})
}
const body=(overrides={})=>({clientRequestId:randomUUID(),clientUid:"owner",email:"owner@example.test",name:"Pessoa Teste",planType:"mensal",amount:29.90,...overrides})
const asaasBody=(overrides={})=>body({cpf:"529.982.247-25",phone:"(11) 99999-9999",paymentMethod:"pix",...overrides})
test("order APIs: no unauthenticated, wrong-account, tampered-price, raw-card, or live-preview charge", async()=>{
  setup()
  for(const [input,token,status] of [
    [body(),null,401],
    [body(),"other",403],
    [body({clientUid:"unverified",email:"unverified@example.test"}),"unverified",403],
    [body({email:"stolen@example.test"}),"owner",403],
    [body({amount:1}),"owner",409],
    [body({cardNumber:"dummy",cvv:"dummy"}),"owner",400],
  ])assert.equal((await stripe.POST(request("create-stripe-payment-intent",input,token))).status,status)
  process.env.STRIPE_SECRET_KEY="sk_live_not_real"
  assert.equal((await stripe.POST(request("create-stripe-payment-intent",body()))).status,503)
  process.env.STRIPE_SECRET_KEY="sk_test_unit"
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY="pk_live_not_real"
  assert.equal((await stripe.POST(request("create-stripe-payment-intent",body()))).status,503)
  assert.deepEqual(calls,{stripeCreate:0,stripeRetrieve:0,customers:0,asaasCreate:0,asaasGet:0})
  assert.equal((await legacyCard.POST()).status,410)
  assert.equal([...store.keys()].some(k=>k.startsWith("checkoutOrders/")),false)
})
test("Stripe retry uses immutable owner order, one intent and a single payment mapping", async()=>{
  setup()
  const payload=body()
  stripeDelay=true
  const [res1,res2]=await Promise.all([stripe.POST(request("create-stripe-payment-intent",payload)),stripe.POST(request("create-stripe-payment-intent",payload))])
  assert.equal(res1.status,200);assert.equal(res2.status,200)
  const a=await res1.json(),b=await res2.json()
  assert.equal(a.amountCents,2990);assert.equal(a.mode,"test");assert.equal(a.paymentId,b.paymentId)
  assert.equal(intents.size,1)
  assert.equal(store.get("checkoutOrders/"+payload.clientRequestId).status,"pending")
  assert.deepEqual(store.get("payments/"+a.paymentId).uid,"owner")
  assert.equal(store.get("payments/"+a.paymentId).test,true)
  assert.equal(store.get("payments/"+a.paymentId).amountCents,2990)
  assert.equal(store.get("users/owner").hasPaid,undefined)
  const retry=await stripe.POST(request("create-stripe-payment-intent",payload))
  assert.equal((await retry.json()).paymentId,a.paymentId)
  assert.equal(calls.stripeRetrieve,1)
  const different=await stripe.POST(request("create-stripe-payment-intent",body()))
  assert.equal(different.status,409)
  assert.equal((await different.json()).existingOrderId,payload.clientRequestId)
  const cross=await stripe.POST(request("create-stripe-payment-intent",body({clientRequestId:payload.clientRequestId,clientUid:"other",email:"other@example.test"}),"other"))
  assert.equal(cross.status,404)
  assert.equal((await cross.json()).existingOrderId,undefined)
  assert.equal((await stripe.POST(request("create-stripe-payment-intent",{...payload,planType:"trimestral",amount:79.90}))).status,409)
  assert.equal(intents.size,1)
})
test("Asaas: network loss after accepted POST is recovered by reference, never creates twice",async()=>{
  setup()
  const payload=asaasBody()
  ambiguousAsaas=true
  const lost=await asaas.POST(request("create-asaas-payment",payload))
  assert.equal(lost.status,409)
  const blocked=await stripe.POST(request("create-stripe-payment-intent",body()))
  assert.equal(blocked.status,409)
  assert.equal((await blocked.json()).existingOrderId,payload.clientRequestId)
  const recovered=await asaas.POST(request("create-asaas-payment",payload))
  assert.equal(recovered.status,200)
  const data=await recovered.json()
  assert.equal(data.amountCents,2990)
  assert.equal(data.pixCopyPaste,"mockPayerCode")
  assert.equal(calls.asaasCreate,1);assert.equal(calls.customers,1)
  assert.equal([...store.keys()].filter(k=>k.startsWith("payments/")).length,1)
  const priorGets=calls.asaasGet
  const url="https://fitgoal.example.test/api/get-pix-qrcode?paymentId="+data.paymentId
  assert.equal((await pix.GET(new Request(url,{headers:{Authorization:"Bearer other"}}))).status,404)
  assert.equal(calls.asaasGet,priorGets)
  assert.equal((await pix.GET(new Request(url,{headers:{Authorization:"Bearer owner"}}))).status,200)
  asaasPayments.get(data.paymentId).status="RECEIVED"
  const paid=await asaas.POST(request("create-asaas-payment",payload))
  const paidData=await paid.json()
  assert.equal(paidData.status,"RECEIVED")
  assert.equal(paidData.pixQrCode,undefined)
  assert.equal(calls.asaasCreate,1)
})
test("Asaas cancel before submission is retryable; boleto is provider-hosted only",async()=>{
  setup()
  customerFails=true
  const failed=await asaas.POST(request("create-asaas-payment",asaasBody()))
  assert.equal(failed.status,409)
  assert.equal((await failed.json()).retryNewOrder,true)
  assert.equal(calls.asaasCreate,0)
  customerFails=false
  const success=await asaas.POST(request("create-asaas-payment",asaasBody({paymentMethod:"boleto"})))
  assert.equal(success.status,200)
  const boleto=await success.json()
  assert.equal(boleto.boletoUrl,"https://www.asaas.com/b/pdf/mock")
  assert.equal(calls.asaasCreate,1)
})
test("Add-on duplicate reservation and owner-only purchased status",async()=>{
  setup()
  store.set("users/owner",{uid:"owner",email:"owner@example.test",orderBumps:{ebook:true}})
  const existing=await bumps.POST(request("check-order-bumps-purchased",{userId:"owner"}))
  assert.deepEqual(await existing.json(),{ebook:true,protocolo:false})
  assert.equal((await bumps.POST(request("check-order-bumps-purchased",{userId:"owner"},"other"))).status,403)
  assert.equal((await stripe.POST(request("create-stripe-payment-intent",body({planType:null,orderBumps:{ebook:true},amount:14.90})))).status,409)
  const first=await stripe.POST(request("create-stripe-payment-intent",body({planType:null,orderBumps:{protocolo:true},amount:14.90})))
  assert.equal(first.status,200)
  assert.equal((await asaas.POST(request("create-asaas-payment",asaasBody({planType:null,orderBumps:{protocolo:true},amount:14.90})))).status,409)
  assert.equal(calls.asaasCreate,0)
})
test("Asaas hosted card is supported without card data; Stripe closed by default",async()=>{
  setup()
  delete process.env.CHECKOUT_STRIPE_ENABLED
  const retired=await stripe.POST(request("create-stripe-payment-intent",body()))
  assert.equal(retired.status,410)
  assert.equal(calls.stripeCreate,0)
  const payload=asaasBody({paymentMethod:"card"})
  const rawCard=await asaas.POST(request("create-asaas-payment",{...payload,creditCard:{number:"test"}}))
  assert.equal(rawCard.status,400)
  assert.equal(calls.asaasCreate,0)
  const res=await asaas.POST(request("create-asaas-payment",payload))
  assert.equal(res.status,200)
  const data=await res.json()
  assert.equal(data.invoiceUrl,"https://sandbox.asaas.com/i/mock-invoice")
  assert.equal(data.pixQrCode,undefined)
  assert.equal(data.boletoUrl,undefined)
  assert.equal(asaasPayments.get(data.paymentId).billingType,"CREDIT_CARD")
  assert.equal(store.get("payments/"+data.paymentId).billingType,"CREDIT_CARD")
  assert.equal(store.get("users/owner").hasPaid,undefined)
  assert.equal(calls.asaasCreate,1)
  asaasPayments.get(data.paymentId).invoiceUrl="https://fake-asaas.com/i/malicious"
  assert.equal((await asaas.POST(request("create-asaas-payment",payload))).status,409)
  assert.equal(calls.asaasCreate,1)
})
test("controlled production offer is verified, one-time, exact Pix R$1, and cannot be spoofed",async()=>{
  setup()
  Object.assign(process.env,{VERCEL_ENV:"production",ASAAS_ENVIRONMENT:"production",CHECKOUT_LIVE_ENABLED:"false",CHECKOUT_STRIPE_ENABLED:"false",ASAAS_WEBHOOK_TOKEN:"mock-webhook-token-long",CHECKOUT_LIVE_TEST_EMAIL_SHA256:createHash("sha256").update("owner@example.test").digest("hex"),CHECKOUT_LIVE_TEST_AMOUNT_CENTS:"100"})
  const check=async token=>availability.GET(new Request("https://fitgoal.example.test/api/checkout-availability",{headers:{Authorization:"Bearer "+token}}))
  const offer=await check("owner")
  assert.deepEqual(await offer.json(),{available:true,controlledLiveTest:true,amountCents:100,days:30,method:"pix"})
  assert.equal((await (await check("other")).json()).available,false)
  assert.equal((await (await check("unverified")).json()).available,false)
  const payload=asaasBody({amount:1})
  for(const [input,token] of [[payload,null],[payload,"other"],[asaasBody({amount:1,clientUid:"other",email:"other@example.test",controlledLiveTest:true}),"other"],[asaasBody({amount:29.9}),"owner"],[asaasBody({amount:1,paymentMethod:"card"}),"owner"],[asaasBody({amount:1,planType:"trimestral"}),"owner"],[asaasBody({amount:1,orderBumps:{ebook:true}}),"owner"]]){
    const res=await asaas.POST(request("create-asaas-payment",input,token))
    assert.ok(res.status>=400)
  }
  assert.equal(calls.asaasCreate,0)
  const [a,b]=await Promise.all([asaas.POST(request("create-asaas-payment",payload)),asaas.POST(request("create-asaas-payment",asaasBody({amount:1})))])
  assert.equal(a.status,200);assert.equal(b.status,409)
  const result=await a.json()
  assert.equal(result.amountCents,100);assert.equal(result.controlledLiveTest,true)
  assert.equal(asaasPayments.get(result.paymentId).value,1)
  assert.equal(store.get("checkoutOrders/"+payload.clientRequestId).days,30)
  assert.equal(store.get("payments/"+result.paymentId).test,false)
  assert.equal(calls.asaasCreate,1)
  authAccounts.newUID={email:"owner@example.test",emailVerified:true}
  delete authAccounts.owner
  store.set("users/newUID",{uid:"newUID",email:"owner@example.test",orderBumps:{}})
  assert.equal((await (await check("newUID")).json()).controlledLiveTest,true)
  assert.equal((await asaas.POST(request("create-asaas-payment",asaasBody({amount:1,clientUid:"newUID"}),"newUID"))).status,409)
  assert.equal((await asaas.POST(request("create-asaas-payment",payload,"owner"))).status,401)
  assert.equal(calls.asaasCreate,1)
})
test.after(()=>{
  globalThis.fetch=oldFetch
  for(const [key,value] of Object.entries(oldEnv)) {if(value===undefined) delete process.env[key]; else process.env[key]=value}
  delete globalThis.checkoutMock
})

