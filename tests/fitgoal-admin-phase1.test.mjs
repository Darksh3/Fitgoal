import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { randomBytes } from "node:crypto"
import { accessStatus, expirationDate, isoDate, normalizePayment, paymentStats, summarizeOverview, limitParam } from "../lib/admin-metrics.ts"
import { parsePhotoKey, sealPhoto, openPhoto, progressPhotoType } from "../lib/progress-photo-crypto.ts"
const now = Date.parse("2026-12-29T12:00:00Z")
const tomorrow = "2026-12-30T12:00:00Z"
const yesterday = "2026-12-28T12:00:00Z"
test("timestamps are normalized from Stripe and Asaas without guessing malformed dates", () => {
  assert.equal(isoDate({_seconds: now/1000, _nanoseconds:0}), new Date(now).toISOString())
  assert.equal(isoDate({toDate:()=>new Date(now)}),new Date(now).toISOString())
  assert.equal(isoDate("2026-12-29"),"2026-12-29T03:00:00.000Z")
  assert.equal(isoDate("invalid"),null)
  assert.equal(expirationDate({subscriptionExpiresAt:tomorrow,expirationDate:yesterday}),tomorrow.replace("Z",".000Z"))
})
test("access is separated into paid, trial, expired, blocked and unknown", () => {
  const active={subscriptionStatus:"active", subscriptionExpiresAt:tomorrow}
  assert.equal(accessStatus({...active,plan:"trial",hasPaid:false},now),"trial")
  assert.equal(accessStatus({...active,hasPaid:true},now),"paid")
  assert.equal(accessStatus({...active,planType:"monthly"},now),"paid")
  assert.equal(accessStatus({...active,plan:"trial",subscriptionExpiresAt:yesterday},now),"expired")
  assert.equal(accessStatus({...active,blocked:true},now),"blocked")
  assert.equal(accessStatus(active,now),"unknown")
  assert.equal(accessStatus({...active,planType:"unknown",hasPaid:true},now),"unknown")
  assert.equal(accessStatus({...active,planType:"trial",hasPaid:true},now),"trial")
  assert.equal(accessStatus({...active,planType:"mensal",test:true},now),"unknown")
  assert.equal(accessStatus({subscriptionStatus:"active",plan:"trial"},now),"unknown")
})
test("payment statuses, amounts, missing data and currencies are normalized", () => {
  const asaas=normalizePayment("pay_1",{status:"RECEIVED",value:79.9,confirmedDate:yesterday})
  const stripe=normalizePayment("pi_1",{status:"CONFIRMED",value:14.9,confirmedAt:{seconds:(now-1000)/1000}})
  const failed=normalizePayment("pi_2",{status:"DECLINED",value:14.9})
  assert.equal(paymentStats([asaas,stripe,failed]).totalValue,94.8)
  assert.equal(paymentStats([asaas,stripe,failed]).failed,1)
  assert.equal(paymentStats([normalizePayment("pi_bad",{status:"CONFIRMED"})]).totalValue,null)
  assert.equal(paymentStats([normalizePayment("pi_usd",{status:"CONFIRMED",currency:"usd",value:10})]).totalValue,null)
})
test("overview preserves legitimate zero, marks unknown revenue and excludes debug records", () => {
  assert.equal(summarizeOverview([],[],[],now).conversionRate,null)
  assert.equal(summarizeOverview([],[],[],now).revenue7d,0)
  const testPayment=normalizePayment("pi_test",{test:true,status:"CONFIRMED",value:100,confirmedDate:yesterday})
  const good=normalizePayment("pi_ok",{status:"CONFIRMED",value:50,confirmedAt:yesterday})
  const userTrial={subscriptionStatus:"active",plan:"trial",subscriptionExpiresAt:tomorrow}
  const summary=summarizeOverview([{status:"customer"},{status:"quiz_completed"}],[userTrial],[good,testPayment],now)
  assert.equal(summary.revenue7d,50);assert.equal(summary.activePaid,0);assert.equal(summary.activeTrials,1)
  assert.equal(summary.conversionRate,50);assert.equal(summary.excludedTestPayments,1)
  assert.equal(summarizeOverview([],[],[normalizePayment("pi_bad",{status:"CONFIRMED",value:50})],now).revenue7d,null)
  assert.equal(limitParam("100000",200),500);assert.equal(limitParam("-1",200),200)
})
test("encrypted photos preserve contents and reject tampering, wrong key and wrong owner context", () => {
  const key=randomBytes(32), bytes=Buffer.from([137,80,78,71,13,10,26,10,...Array(20).fill(5)])
  assert.equal(progressPhotoType(bytes),"image/png")
  assert.equal(parsePhotoKey(key.toString("base64")).equals(key),true)
  assert.throws(()=>parsePhotoKey(undefined))
  const encrypted=sealPhoto(bytes,key,"owner:id:image/png")
  assert.equal(encrypted.includes(bytes),false)
  assert.deepEqual(openPhoto(encrypted,key,"owner:id:image/png"),bytes)
  assert.throws(()=>openPhoto(encrypted,key,"other:id:image/png"))
  assert.throws(()=>openPhoto(encrypted,randomBytes(32),"owner:id:image/png"))
  encrypted[encrypted.length-1]^=1
  assert.throws(()=>openPhoto(encrypted,key,"owner:id:image/png"))
  assert.equal(progressPhotoType(Buffer.from("<svg>not an image</svg>")),null)
})
test("admin and photo handlers enforce the server boundary; diagnostic write is disabled", async () => {
  const source=path=>readFile(new URL("../"+path,import.meta.url),"utf8")
  for (const path of ["analytics","filter-leads","get-feedback","delete-feedback","update-feedback-status","overview","users","payments"]) {
    assert.match(await source("app/api/admin/"+path+"/route.ts"),/await isAdminRequest\(\)/)
  }
  const login=await source("app/api/admin/login/route.ts")
  assert.match(login,/httpOnly: true/);assert.match(login,/runTransaction/)
  assert.doesNotMatch(login,/json\(\{ success: true, token/)
  assert.match(await source("proxy.ts"),/verifyAdminSession/)
  assert.match(await source("app/api/test-firestore/route.ts"),/status: 410/)
  assert.match(await source("app/api/upload-photo/route.ts"),/await requireUser\(request\)/)
  const storage=await source("lib/progress-photo-storage.ts")
  assert.match(storage,/sealPhoto\(bytes/);assert.match(storage,/data\?\.uid !== uid/)
})

test("lead series uses São Paulo dates, and test leads aren't registered conversions", () => {
  const summary = summarizeOverview([{createdAt:"2026-12-29T01:00:00Z",hasPaid:true,test:true},{createdAt:"2026-12-29T04:00:00Z"},{status:"customer"}],[],[],now)
  assert.equal(summary.leadDays[5].count,1)
  assert.equal(summary.leadDays[6].count,1)
  assert.equal(summary.undatedLeads,1)
  assert.equal(summary.paidLeads,1)
})
