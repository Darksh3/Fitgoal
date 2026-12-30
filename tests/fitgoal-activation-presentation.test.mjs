import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { getStripeReturnStatus, getPostCheckoutStatus, getConfirmedPurchaseValue } from '../lib/activation-presentation.ts'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
test('Stripe UI only confirms an authorized, provider-confirmed payment', () => {
  const owned = { userId: 'qa-user', gateway: 'stripe' }
  assert.equal(getStripeReturnStatus(null, 'qa-user'), 'pending')
  assert.equal(getStripeReturnStatus({ ...owned, status: 'PENDING' }, 'qa-user'), 'pending')
  assert.equal(getStripeReturnStatus({ ...owned, status: 'CONFIRMED' }, 'another-user'), 'pending')
  assert.equal(getStripeReturnStatus({ ...owned, status: 'CONFIRMED', gateway: 'other' }, 'qa-user'), 'pending')
  assert.equal(getStripeReturnStatus({ ...owned, status: 'CONFIRMED' }, 'qa-user'), 'paymentConfirmed')
  assert.equal(getStripeReturnStatus({ ...owned, status: 'DECLINED' }, 'qa-user'), 'error')
})
test('post-checkout must have explicit confirmed response; missing/failed embedded never succeeds', () => {
  assert.equal(getPostCheckoutStatus(true, { received: true }, true), 'success')
  assert.equal(getPostCheckoutStatus(true, {}, true), 'pending')
  assert.equal(getPostCheckoutStatus(false, { received: true }, true), 'pending')
  assert.equal(getPostCheckoutStatus(true, null, false), 'error')
})
test('no fabricated purchase values', () => {
  for (const value of [null, undefined, '', 'NaN', false, 0, -3, NaN]) assert.equal(getConfirmedPurchaseValue(value), null)
  assert.equal(getConfirmedPurchaseValue(179.90), 179.90)
  assert.equal(getConfirmedPurchaseValue('239.90'), 239.90)
})
test('existing checkout routes and trial activation remain present; order price frozen before Stripe mount', () => {
  const checkout = read('app/checkout/page.tsx')
  assert.match(checkout, /\/api\/create-asaas-payment/)
  assert.match(checkout, /\/api\/get-pix-qrcode/)
  assert.match(checkout, /setCardRequest\(\{\s*amount: parseFloat\(totalPrice\)/)
  assert.match(checkout, /<StripeEmbeddedCheckout \{\.\.\.cardRequest\}/)
  assert.match(checkout, /hasPendingPayment = Boolean\(pixData \|\| boletoData \|\| hostedCard\)/)
  assert.doesNotMatch(checkout, /Desconto de.*aplicado ao seu pedido|Satisfação 100%/)
  const trial = read('app/trial/page.tsx')
  assert.match(trial, /linkWithCredential\(/)
  assert.match(trial, /sendFitGoalVerification\(/)
  assert.match(trial, /\/api\/start-trial/)
  assert.match(trial, /\{!plansReady &&/)
})
test('Stripe return checks owner-readable records, no newly introduced mutation or duplicate purchase fallback', () => {
  const success = read('app/success/page.tsx')
  assert.match(success, /\/api\/check-payment-status/)
  assert.match(success, /\/api\/handle-post-checkout/)
  assert.match(success, /getIdToken\(/)
  assert.doesNotMatch(success, /firePurchasePixels\(59\.90|payment_intent_id:/)
  assert.match(success, /getConfirmedPurchaseValue\(data.planPrice\)/)
})
