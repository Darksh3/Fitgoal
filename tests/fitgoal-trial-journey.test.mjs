import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import {pendingActivationDestination, hasSavedQuiz} from '../lib/trial-journey.ts'
const quiz={gender:'homem',goal:['ganhar-massa'],age:28}
const profile={quizData:quiz,dietPlan:{meals:[{}]},workoutPlan:{days:[{}]}}
const validExpiry='2099-01-01T00:00:00Z'

test('existing generated plans without a registered entitlement return to activation, not dashboard',()=>{
  assert.ok(hasSavedQuiz(profile))
  assert.equal(pendingActivationDestination(profile),'/quiz/results')
  assert.equal(pendingActivationDestination(profile,true),'/trial')
  assert.equal(pendingActivationDestination({...profile,subscriptionStatus:'inactive',hasPaid:false}),'/quiz/results')
  assert.equal(pendingActivationDestination(null),'/quiz')
  assert.equal(pendingActivationDestination({quizData:{}}),'/quiz')
})
test('prior active, paid, expired, blocked or indeterminate legacy entitlements use the existing account path',()=>{
  for(const data of [
    {subscriptionStatus:'active',plan:'trial',subscriptionExpiresAt:validExpiry},
    {subscriptionStatus:'active',planName:'Mensal',hasPaid:true,subscriptionExpiresAt:validExpiry},
    {subscriptionStatus:'expired',plan:'trial',subscriptionExpiresAt:'2020-01-01'},
    {hasTrialActivated:true}, {trialActivatedAt:'2020-01-01'}, {isPremium:true}, {blocked:true}, {subscriptionStatus:'active'}, {plan:'legacy-plan'},
  ]) for(const trial of [false,true]) assert.equal(pendingActivationDestination({...profile,...data},trial),null)
})
test('login, direct dashboard, and verification continuation wire the same safe decision without creating a claim',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
  const login=read('app/auth/auth-form.tsx'), dash=read('app/dashboard/page.tsx'), trial=read('app/trial/page.tsx'), vr=read('app/api/auth/send-verification/route.ts')
  assert.match(login,/getDoc\(doc\(db, "users", signedIn.uid\)\)/)
  assert.match(login,/auth.currentUser\?\.uid !== signedIn.uid/)
  assert.match(login,/pendingActivationDestination/)
  assert.match(login,/router.push\(destination\)/)
  assert.ok(dash.indexOf('pendingActivationDestination(docSnap') < dash.indexOf('await generatePlans(user, scope'))
  assert.match(dash,/router.replace\(destination\)/)
  assert.match(trial,/sendFitGoalVerification\(current, "trial"\)/)
  assert.match(trial,/href="\/auth\?next=trial"/)
  assert.match(vr,/body\?\.purpose === "trial" \? "\/trial" : "\/auth"/)
  assert.doesNotMatch(login,/\/api\/start-trial/)
})

test('actual admin lookup identifies pending account versus verified active trial, never writes or sends email',async()=>{
  const base=new URL('../',import.meta.url)
  const fixture={users:new Map(),leads:new Map(),accounts:new Map(),claims:new Set(),admin:true}
  globalThis.__trialLookup=fixture
  const fake={
    'next/server':`export const NextResponse={json:(body,opts)=>new Response(JSON.stringify(body),{status:opts?.status??200,headers:{'Content-Type':'application/json'}})}`,
    '@/lib/adminServerVerify':`export const isAdminRequest=async()=>globalThis.__trialLookup.admin`,
    '@/lib/firebaseAdmin':`const state=globalThis.__trialLookup;const doc=(id,data)=>({id,exists:!!data,data:()=>data});export const admin={};export const auth={getUserByEmail:async email=>{const account=state.accounts.get(email);if(!account){const e=new Error('missing');e.code='auth/user-not-found';throw e}return account}};export const adminDb={collection(name){const data=state[name];return {where(field,op,value){return {limit(){return this},async get(){const docs=[...data.entries()].filter(([_,v])=>v[field]===value).map(([id,v])=>doc(id,v));return {size:docs.length,docs}}}},doc(id){return {async get(){return doc(id,name==='trialClaims'?state.claims.has(id)?{}:null:data.get(id))}}}}},runTransaction(){throw Error('unexpected write')}}`,
    'resend':`export class Resend{constructor(){throw Error('unexpected email')}}`,
    '@/lib/server-plan-generation':`export const generatePlansForAuthorizedUser=()=>{throw Error('unexpected generation')}`,
  }
  const hooks=registerHooks({resolve(specifier,context,next){if(fake[specifier])return {url:'data:text/javascript,'+encodeURIComponent(fake[specifier]),shortCircuit:true};if(specifier.startsWith('@/'))return next(new URL(specifier.slice(2)+'.ts',base).href,context);return next(specifier,context)}})
  try {
    const {POST}=await import('../app/api/admin/activate-trial/route.ts')
    const email='pending@example.invalid', uid='pending'
    fixture.users.set(uid,{uid,email,...profile});fixture.leads.set(uid,{email,quizData:quiz})
    const post=()=>POST(new Request('https://example.invalid/api/admin/activate-trial',{method:'POST',body:JSON.stringify({action:'lookup',email})}))
    fixture.admin=false;assert.equal((await post()).status,401);fixture.admin=true
    const unlinked=await (await post()).json();assert.equal(unlinked.authState,'unlinked');assert.equal(unlinked.accessStatus,'inactive');assert.equal(unlinked.quizComplete,true);assert.equal(unlinked.hasTrialActivated,false)
    fixture.accounts.set(email,{uid,email,emailVerified:false});const pending=await (await post()).json();assert.equal(pending.authState,'unverified');assert.equal(pending.hasTrialActivated,false)
    fixture.accounts.set(email,{uid,email,emailVerified:true});const verified=await (await post()).json();assert.equal(verified.authState,'verified');assert.equal(verified.accessStatus,'inactive')
    Object.assign(fixture.users.get(uid),{subscriptionStatus:'active',plan:'trial',planName:'Trial gratuito',hasPaid:false,subscriptionExpiresAt:validExpiry,trialActivatedAt:'2027-01-01T00:00:00Z'})
    const active=await (await post()).json();assert.equal(active.authState,'verified');assert.equal(active.accessStatus,'trial');assert.equal(active.hasTrialActivated,true);assert.equal(active.hasPaid,false);assert.equal(active.expirationDate,'2099-01-01T00:00:00.000Z')
  } finally {hooks.deregister();delete globalThis.__trialLookup}
})
