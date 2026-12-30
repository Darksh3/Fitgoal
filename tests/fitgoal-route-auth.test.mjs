import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// Execute actual route/helper source in a temporary directory with all external
// imports explicitly replaced by local mocks. No Firebase, Resend, or OpenAI.
const temp = mkdtempSync(join(tmpdir(), 'fitgoal-route-tests-'))
const copy = (name, url, replacements = {}) => {
  let source = readFileSync(new URL(url, import.meta.url), 'utf8')
  for (const [before, after] of Object.entries(replacements)) {
    assert.ok(source.includes(before), `Missing import: ${before}`)
    source = source.replaceAll(before, after)
  }
  writeFileSync(join(temp, name), source)
}
test.after(() => rmSync(temp, { recursive: true, force: true }))

writeFileSync(join(temp, 'mock.mjs'), `
export const state = { records: new Map(), token: null, calls: [], generated: null, deleted: [], failAuthDelete: false, failCommit: false }
export const auth = {
  async verifyIdToken(token, revoked) {
    state.calls.push(['verify', token, revoked])
    if (token !== 'valid' || !state.token) throw Error('invalid')
    return state.token
  },
  async deleteUser(uid) {
    if (state.failAuthDelete) throw Error('mock auth deletion failure')
    state.deleted.push(uid)
  },
}
const snap = (key) => ({ exists: state.records.has(key), id: key.split('/').at(-1), data: () => state.records.get(key) })
export const adminDb = {
  collection(name) {
    return { doc(id) { return { key: name+'/'+id, id } }, where(field, op, value) { return { name, field, op, value } } }
  },
  async runTransaction(callback) {
    const pending = []
    const tx = {
      async get(ref) {
        if (ref.key) return snap(ref.key)
        return { docs: [...state.records.keys()].filter(k => k.startsWith(ref.name+'/') && state.records.get(k)?.[ref.field] === ref.value).map(snap) }
      },
      set(ref, data, options) { pending.push([ref.key, options?.merge ? { ...state.records.get(ref.key), ...data } : data]) },
      create(ref,data) { if (state.records.has(ref.key)) throw Error('duplicate claim'); pending.push([ref.key,data]) },
      delete(ref) { pending.push([ref.key,undefined]) }
    }
    const result = await callback(tx)
    if (state.failCommit) throw Error('mock transaction commit failed')
    for (const [key, value] of pending) { if (value === undefined) state.records.delete(key); else state.records.set(key,value) }
    return result
  },
  batch() {
    const pending = []
    return { delete(ref) { pending.push(ref.key) }, async commit() {
      if (state.failCommit) throw Error('mock Firestore failure')
      for (const key of pending) state.records.delete(key)
    } }
  }
}
export const admin = { firestore: { Timestamp: { fromDate: date => ({ toDate: () => date }) } } }
export const NextRequest = Request
export const NextResponse = Response
export class Resend { emails = { async send() { return { error: null } } } }
`)
writeFileSync(join(temp, 'generate.mjs'), `
import { requireUser } from './require-user.ts'
import { state } from './mock.mjs'
export async function POST(request) {
  const { userId, scope } = await request.json()
  const identity = await requireUser(request, userId)
  if (identity instanceof Response) return identity
  state.calls.push(['generate', userId, scope, request.signal.aborted])
  return Response.json(state.generated ?? { plansReady: true, plansStatus: { diet: 'saved', workout: 'saved' } })
}
`)
copy('require-user.ts', '../lib/require-user.ts', { '"@/lib/firebaseAdmin"': '"./mock.mjs"' })
copy('server-plan-generation.ts', '../lib/server-plan-generation.ts', {
  '"@/lib/require-user"': '"./require-user.ts"',
  '"@/app/api/generate-plans-on-demand/route"': '"./generate.mjs"',
})
writeFileSync(join(temp, 'preparation.mjs'), `
import {state} from './mock.mjs'
export async function scheduleActivationPreparation(uid,create) {
  state.calls.push(['prepare',uid,create])
  return {plansReady:false,status:'preparing',emailConfigured:true,emailSent:false,canRetry:false}
}
`)
copy('preparation-core.ts', '../lib/activation-preparation-core.ts')
copy('trial-route.ts', '../app/api/start-trial/route.ts', {
  '"next/server"': '"./mock.mjs"',
  '"@/lib/firebaseAdmin"': '"./mock.mjs"',
  '"@/lib/require-user"': '"./require-user.ts"',
  '"@/lib/activation-preparation"': '"./preparation.mjs"',
  '"@/lib/activation-preparation-core"': '"./preparation-core.ts"',
})
copy('cleanup-route.ts', '../app/api/cleanup-user/route.ts', {
  '"next/server"': '"./mock.mjs"',
  '"@/lib/firebaseAdmin"': '"./mock.mjs"',
  '"@/lib/require-user"': '"./require-user.ts"',
})
const load = name => import(pathToFileURL(join(temp, name)).href)
const { state } = await load('mock.mjs')
const { requireUser, markTrustedGenerationRequest } = await load('require-user.ts')
const { generatePlansForAuthorizedUser } = await load('server-plan-generation.ts')
const { POST: startTrial } = await load('trial-route.ts')
const { POST: cleanup } = await load('cleanup-route.ts')
const email = 'synthetic@example.invalid'
const uid = 'test-uid'
const reset = () => {
  state.records.clear()
  state.token = { uid, email, email_verified: true, auth_time: Math.floor(Date.now() / 1000) }
  state.calls = []
  state.generated = null
  state.deleted = []
  state.failAuthDelete = false
  state.failCommit = false
  state.records.set('users/'+uid, { quizData: { syntheticFixture: true }, email })
  state.records.set('leads/'+uid, { email, quizAnswers: { syntheticFixture: true } })
}
const req = (body, { path = '/api/start-trial', bearer = 'valid', signal, extraHeaders = {} } = {}) =>
  new Request('http://test.invalid'+path, { method: 'POST', headers: {
    'Content-Type': 'application/json',
    ...(bearer ? { Authorization: 'Bearer '+bearer } : {}),
    ...extraHeaders,
  }, body: JSON.stringify(body), signal })
const trialReq = (opts, overrides = {}) => req({ uid, email, name:'Synthetic fixture', phone:'', ...overrides }, opts)
const claimCount = () => [...state.records.keys()].filter(k => k.startsWith('trialClaims/')).length

test('authentication rejects missing and invalid bearer; claims cannot choose another UID', async () => {
  reset()
  assert.equal((await requireUser(req({}, { bearer: '' }), uid)).status, 401)
  assert.equal((await requireUser(req({}, { bearer: 'invalid' }), uid)).status, 401)
  assert.equal((await requireUser(req({}), 'not-owner')).status, 403)
  const identity = await requireUser(req({}), uid)
  assert.equal(identity.uid, uid)
  assert.equal(identity.emailVerified, true)
  assert.deepEqual(state.calls.at(-1), ['verify', 'valid', true])
})

test('internal authorization is object-identity scoped, one-shot, and cannot be forged by headers', async () => {
  reset()
  const request = req({ userId: uid }, { path: '/api/generate-plans-on-demand', bearer: '' })
  const fake = req({}, { bearer: '', extraHeaders: { 'x-internal-generation': 'true' } })
  assert.equal((await requireUser(fake, uid)).status, 401)
  assert.throws(() => markTrustedGenerationRequest(fake, uid))
  markTrustedGenerationRequest(request, uid)
  assert.equal((await requireUser(request.clone(), uid)).status, 401)
  assert.deepEqual(await requireUser(request, uid), { uid })
  assert.equal((await requireUser(request, uid)).status, 401)
  markTrustedGenerationRequest(request, uid)
  assert.equal((await requireUser(request, 'other')).status, 403)
  assert.equal((await requireUser(request, uid)).status, 401)
})

test('internal generation passes requested scope, UID and already-aborted signal in-process', async () => {
  reset()
  const controller = new AbortController()
  controller.abort()
  const response = await generatePlansForAuthorizedUser(uid, controller.signal, 'diet')
  assert.equal(response.status, 200)
  assert.deepEqual(state.calls, [['generate', uid, 'diet', true]])
})

test('trial validates claimed UID and verified email before writing', async () => {
  reset()
  assert.equal((await startTrial(trialReq({ bearer: '' }))).status, 401)
  assert.equal((await startTrial(trialReq(undefined, { uid: 'other' }))).status, 403)
  assert.equal((await startTrial(trialReq(undefined, { email: 'other@example.invalid' }))).status, 403)
  state.token.email_verified = false
  assert.equal((await startTrial(trialReq())).status, 403)
  assert.equal(claimCount(), 0)
  assert.equal(state.records.get('users/'+uid).subscriptionStatus, undefined)
})

test('trial writes one ledger marker, keeps quiz data, and preserves expiration on retry', async () => {
  reset()
  const first = await startTrial(trialReq())
  assert.equal(first.status, 200)
  const payload = await first.json()
  assert.equal(payload.plansReady, false)
  assert.equal(payload.status,'preparing')
  assert.equal(payload.alreadyActive, false)
  assert.equal(claimCount(), 1)
  assert.equal(state.records.get('users/'+uid).subscriptionStatus, 'active')
  assert.deepEqual(state.records.get('users/'+uid).quizData, { syntheticFixture: true })
  assert.equal(state.records.get('leads/'+uid).hasTrialActivated, true)
  assert.deepEqual(state.calls.find(call => call[0] === 'prepare'), ['prepare', uid, true])
  assert.equal(state.calls.some(call=>call[0]==='generate'),false)
  const second = await startTrial(trialReq())
  assert.equal(second.status, 200)
  const retry = await second.json()
  assert.equal(retry.alreadyActive, true)
  assert.equal(retry.expirationDate, payload.expirationDate)
  assert.equal(claimCount(), 1)
})

test('existing legacy active trial is backfilled in the ledger without extending it', async () => {
  reset()
  const expiry = new Date(Date.now()+60*60*1000).toISOString()
  Object.assign(state.records.get('users/'+uid), {trialActivatedAt: new Date().toISOString(), plan: 'trial', expirationDate: expiry})
  assert.equal(claimCount(), 0)
  const response = await startTrial(trialReq())
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.expirationDate, expiry)
  assert.equal(result.alreadyActive, true)
  assert.equal(claimCount(), 1)
})

test('claimed trial survives removal of mutable user/lead records', async () => {
  reset()
  assert.equal((await startTrial(trialReq())).status, 200)
  state.records.delete('users/'+uid)
  state.records.delete('leads/'+uid)
  state.records.set('users/'+uid, { quizData: { syntheticFixture: true }, email })
  assert.equal((await startTrial(trialReq())).status, 409)
  assert.equal(claimCount(), 1)
})

test('trial requires quiz and cannot override paid account or foreign legacy profile', async () => {
  reset()
  state.records.set('users/'+uid, { email })
  state.records.delete('leads/'+uid)
  assert.equal((await startTrial(trialReq())).status, 409)
  reset()
  state.records.set('users/'+uid, { email, quizData: {}, hasPaid: true })
  assert.equal((await startTrial(trialReq())).status, 409)
  reset()
  state.records.set('users/foreign', { email })
  assert.equal((await startTrial(trialReq())).status, 409)
  assert.equal(claimCount(), 0)
})

test('trial scope detects preserved diet; partial generation does not falsely claim complete plans', async () => {
  reset()
  state.records.get('users/'+uid).dietPlan = { meals: [{ synthetic: true }] }
  state.generated = { plansReady: false, plansStatus: { diet: 'not_requested', workout: 'failed' } }
  const response = await startTrial(trialReq())
  assert.equal(response.status, 200)
  assert.equal((await response.json()).plansReady, false)
  assert.deepEqual(state.calls.find(call => call[0] === 'prepare'), ['prepare', uid, true])
  assert.equal(state.calls.some(call=>call[0]==='generate'),false)
  assert.equal(state.records.get('users/'+uid).subscriptionStatus, 'active')
  assert.ok(state.records.get('users/'+uid).dietPlan)
})

test('failed trial transaction rolls back ledger, user, and lead', async () => {
  reset()
  state.failCommit = true
  assert.equal((await startTrial(trialReq())).status, 500)
  assert.equal(claimCount(), 0)
  assert.equal(state.records.get('users/'+uid).subscriptionStatus, undefined)
  assert.equal(state.records.get('leads/'+uid).hasTrialActivated, undefined)
  assert.equal(state.calls.some(call => call[0] === 'generate' || call[0] === 'prepare'), false)
})

test('cleanup requires owner, explicit confirmation and recent authentication; deletes exact UID only', async () => {
  reset()
  state.records.set('users/other', { email })
  const body = { userId: uid, confirmDelete: true }
  assert.equal((await cleanup(req(body, { bearer: '' }))).status, 401)
  assert.equal((await cleanup(req({ userId:'other', confirmDelete: true }))).status, 403)
  assert.equal((await cleanup(req({ userId:uid }))).status, 400)
  state.token.auth_time -= 301
  assert.equal((await cleanup(req(body))).status, 403)
  state.token.auth_time = Math.floor(Date.now() / 1000)
  assert.equal((await cleanup(req(body))).status, 200)
  assert.deepEqual(state.deleted, [uid])
  assert.equal(state.records.has('users/'+uid), false)
  assert.equal(state.records.has('leads/'+uid), false)
  assert.equal(state.records.has('users/other'), true)
})

test('cleanup backfills a legacy trial claim before deletion', async () => {
  reset()
  state.records.get('leads/'+uid).hasTrialActivated = true
  assert.equal((await cleanup(req({ userId:uid, confirmDelete:true }))).status, 200)
  assert.equal(claimCount(), 1)
  assert.deepEqual(state.deleted, [uid])
  assert.equal(state.records.has('users/'+uid), false)
  assert.equal(state.records.has('leads/'+uid), false)
})

test('cleanup never deletes Auth if Firestore transaction fails and never reports success if Auth deletion fails', async () => {
  reset()
  const body = { userId: uid, confirmDelete: true }
  state.failCommit = true
  assert.equal((await cleanup(req(body))).status, 500)
  assert.deepEqual(state.deleted, [])
  assert.equal(state.records.has('users/'+uid), true)
  state.failCommit = false
  state.failAuthDelete = true
  assert.equal((await cleanup(req(body))).status, 500)
  // This is a partially completed cleanup, not a successful deletion. Retrying
  // after Auth is available is still required; Firestore deletion is idempotent.
  assert.deepEqual(state.deleted, [])
})
