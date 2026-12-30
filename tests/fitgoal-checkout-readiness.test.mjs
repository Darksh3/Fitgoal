import test from "node:test"
import assert from "node:assert/strict"
import { checkoutReadiness } from "../lib/checkout-readiness.ts"
import { readFileSync } from "node:fs"

const fake={ASAAS_API_KEY:"fake-private-key",ASAAS_WEBHOOK_TOKEN:"fake-token-1234567890",ASAAS_ENVIRONMENT:"sandbox",VERCEL_ENV:"preview"}
test("sandbox reports config presence but never returns credentials or claims gateway verification",()=>{
  const state=checkoutReadiness(fake,true)
  assert.equal(state.status,"configuration_present")
  assert.equal(state.verification,"configuration_only")
  assert.equal(state.stripeStatus,"standby")
  const json=JSON.stringify(state)
  assert.ok(!json.includes(fake.ASAAS_API_KEY)&&!json.includes(fake.ASAAS_WEBHOOK_TOKEN))
})
test("production key mode in preview is blocked even when opt-in exists",()=>{
  const state=checkoutReadiness({...fake,ASAAS_ENVIRONMENT:"production",CHECKOUT_LIVE_ENABLED:"true"},true)
  assert.equal(state.status,"blocked")
  assert.ok(state.blocked.includes("LIVE_CHECKOUT_DISABLED"))
})
test("missing webhook, invalid mode, missing Firebase fail closed",()=>{
  const state=checkoutReadiness({ASAAS_ENVIRONMENT:"something",VERCEL_ENV:"preview"},false)
  assert.equal(state.status,"blocked")
  for(const key of ["ASAAS_API_KEY_MISSING","ASAAS_WEBHOOK_TOKEN_MISSING","ASAAS_ENVIRONMENT_INVALID","FIREBASE_UNAVAILABLE"]) assert.ok(state.blocked.includes(key))
})
test("real checkout production environment requires explicit opt-in",()=>{
  assert.equal(checkoutReadiness({...fake,VERCEL_ENV:"production",ASAAS_ENVIRONMENT:"production"},true).status,"blocked")
  assert.equal(checkoutReadiness({...fake,VERCEL_ENV:"production",ASAAS_ENVIRONMENT:"production",CHECKOUT_LIVE_ENABLED:"true"},true).status,"configuration_present")
})
test("route checks admin session and has no provider calls or secret output",()=>{
  const src=readFileSync(new URL("../app/api/admin/checkout-readiness/route.ts",import.meta.url),"utf8")
  assert.match(src,/await isAdminRequest\(\)/)
  assert.match(src,/private, no-store/)
  assert.doesNotMatch(src,/fetch\(|asaasCall\(/)
})
