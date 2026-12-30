import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { attemptKey,getCheckoutRequestId,recordCheckoutPayment,clearConfirmedCheckoutAttempt,discardUnsubmittedAttempt } from '../lib/checkout-attempt.ts'
test('client retry uses stable request id and clears only matching confirmed intent',()=>{
 const key=attemptKey('user-1','pix','mensal',{ebook:true})
 const id=getCheckoutRequestId(key)
 assert.equal(getCheckoutRequestId(key),id)
 recordCheckoutPayment(key,'pay_123')
 clearConfirmedCheckoutAttempt('another','pay_123')
 assert.equal(getCheckoutRequestId(key),id)
 discardUnsubmittedAttempt(key,id)
 assert.equal(getCheckoutRequestId(key),id)
 clearConfirmedCheckoutAttempt('user-1','pay_123')
 assert.notEqual(getCheckoutRequestId(key),id)
})
test('new attempt allowed only after confirmed no charge',()=>{
 const key=attemptKey('user-2','pix','mensal',{})
 const id=getCheckoutRequestId(key)
 discardUnsubmittedAttempt(key,'nonmatching')
 assert.equal(getCheckoutRequestId(key),id)
 discardUnsubmittedAttempt(key,id)
 assert.notEqual(getCheckoutRequestId(key),id)
})
test('legacy routes cannot create charges or mark lead paid',()=>{
 for(const p of ['checkout','create-checkout-crypto','create-checkout-stripe','create-payment-intent','create-subscription','create-upsell-checkout','webhooks/asaas-test','webhooks/nowpayments','update-lead-status']){
  const src=readFileSync(new URL('../app/api/'+p+'/route.ts',import.meta.url),'utf8')
  assert.match(src,/status: 410/);assert.doesNotMatch(src,/fetch\(|\.set\(|\.create\(/)
 }
})
test('download permission is checked server side and purchase click does not emit sales',()=>{
 const src=readFileSync(new URL('../app/api/downloads/[filename]/route.ts',import.meta.url),'utf8')
 assert.match(src,/requireUser/);assert.match(src,/profile\?\.orderBumps/);assert.match(src,/private",\s*"downloads"/)
 const client=readFileSync(new URL('../app/dashboard/complementos/page.tsx',import.meta.url),'utf8')
 assert.doesNotMatch(client,/trackPurchase/);assert.match(client,/Authorization:"Bearer /)
})
