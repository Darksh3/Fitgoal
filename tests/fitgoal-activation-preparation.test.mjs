import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {stripTypeScriptTypes} from "node:module"
import {randomUUID} from "node:crypto"
import {planState, preparationScope, activePreparationAccount, canClaimPreparation, MAX_PREPARATION_ATTEMPTS} from "../lib/activation-preparation-core.ts"
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8")
const asModule=async code=>import("data:text/javascript;base64,"+Buffer.from(stripTypeScriptTypes(code)).toString("base64"))
const active={subscriptionStatus:"active",trialActivatedAt:"2026-12-30",expirationDate:new Date(Date.now()+86400000).toISOString(),quizData:{goal:["ganhar-massa"]}}
const diet={meals:[{foods:[{name:"test food"}]},{foods:[]}]}
const workout={days:[{exercises:[{name:"test exercise"}]}]}
test("scope preserves existing plans, including intentionally edited meals",()=>{
 assert.equal(preparationScope(active),"both")
 assert.equal(preparationScope({...active,dietPlan:diet}),"workout")
 assert.equal(preparationScope({...active,workoutPlan:workout}),"diet")
 assert.equal(preparationScope({...active,dietPlan:diet,workoutPlan:workout}),null)
 assert.equal(planState({...active,dietPlan:{meals:[{foods:[]}]},workoutPlan:workout}).ready,false)
 assert.ok(activePreparationAccount(active,Date.now()))
 assert.ok(!activePreparationAccount({...active,expirationDate:"2020-01-01"},Date.now()))
 assert.ok(!activePreparationAccount({...active,subscriptionStatus:"cancelled"},Date.now()))
})
test("job cannot be claimed concurrently or retried forever",()=>{
 const now=Date.now()
 assert.ok(canClaimPreparation(undefined,now))
 for(const j of [{status:"done"},{status:"review"},{status:"cancelled"},{status:"running",leaseUntil:now+1},{status:"pending",retryAfter:now+1},{status:"pending",attempts:MAX_PREPARATION_ATTEMPTS}]) assert.equal(canClaimPreparation(j,now),false)
 assert.ok(canClaimPreparation({status:"pending",attempts:1,retryAfter:now-1},now))
})
async function harness({partial=false,busy=false,account={emailVerified:true,email:"fixture@example.invalid"},profile=active}={}){
 const records=new Map([["users/u",structuredClone(profile)]])
 const callbacks=[], sent=[], scopes=[]
 const snap=key=>({exists:records.has(key),data:()=>structuredClone(records.get(key))})
 const merge=(ref,obj)=>records.set(ref.key,{...records.get(ref.key),...structuredClone(obj)})
 const db={collection:name=>({doc:id=>({key:name+"/"+id,get:async()=>snap(name+"/"+id),set:async(obj)=>merge({key:name+"/"+id},obj)})}),runTransaction:async fn=>fn({get:async ref=>snap(ref.key),set:merge})}
 const mock={after:fn=>callbacks.push(fn),adminDb:db,auth:{getUser:async()=>account},generatePlansForAuthorizedUser:async(uid,signal,scope)=>{
   assert.equal(uid,"u");scopes.push(scope);if(busy)return Response.json({code:"GENERATION_IN_PROGRESS"},{status:409});if(scope!=="workout")merge({key:"users/u"},{dietPlan:diet});if(!partial&&scope!=="diet")merge({key:"users/u"},{workoutPlan:workout})
 },sendTransactionalEmail:async(...args)=>{sent.push(args);return {sent:true,configured:true}},FITGOAL_ORIGIN:"https://fitgoal.com.br"}
 const key="__prep_"+randomUUID()
 globalThis[key]=mock
 const code=read("lib/activation-preparation.ts").replace(/^import "server-only"\s*$/m,"").replace(/^import .* from "(?:next\/server|@\/lib\/(?:firebaseAdmin|server-plan-generation|fitgoal-email-server|fitgoal-contact))"\s*$/gm,"").replace('"@/lib/activation-preparation-core"',JSON.stringify(new URL("../lib/activation-preparation-core.ts",import.meta.url).href))
 const svc=await asModule("const {after,adminDb,auth,generatePlansForAuthorizedUser,sendTransactionalEmail,FITGOAL_ORIGIN}=globalThis["+JSON.stringify(key)+"];\n"+code)
 delete globalThis[key]
 return {svc,records,callbacks,sent,scopes}
}
test("only trusted activation creates a job; later polling resumes existing one; ready email follows actual saved plans",async()=>{
 const h=await harness()
 assert.equal((await h.svc.scheduleActivationPreparation("u",false)).status,"not_started")
 assert.equal(h.callbacks.length,0)
 assert.equal((await h.svc.scheduleActivationPreparation("u",true)).status,"preparing")
 await h.svc.scheduleActivationPreparation("u",true)
 assert.equal(h.callbacks.length,1)
 assert.equal(h.sent.length,0)
 await h.callbacks.shift()()
 assert.equal((await h.svc.preparationStatus("u")).plansReady,true)
 assert.equal(h.sent.length,1)
 assert.deepEqual(h.scopes,["both"])
 assert.equal(h.sent[0][0],"ready")
 await h.svc.scheduleActivationPreparation("u",true)
 assert.equal(h.callbacks.length,0)
})
test("partial generation remains pending and sends no premature welcome email",async()=>{
 const h=await harness({partial:true})
 await h.svc.scheduleActivationPreparation("u",true)
 await h.callbacks.shift()()
 assert.equal((await h.svc.preparationStatus("u")).plansReady,false)
 assert.equal(h.sent.length,0)
 assert.equal(h.records.get("activationPreparationJobs/u").status,"pending")
})
test("worker rechecks verified account, expiry, and access before generation",async()=>{
 const h=await harness({account:{emailVerified:false,email:"fixture@example.invalid"}})
 await h.svc.scheduleActivationPreparation("u",true)
 await h.callbacks.shift()()
 assert.equal(h.scopes.length,0)
 assert.equal(h.sent.length,0)
 assert.equal(h.records.get("activationPreparationJobs/u").status,"cancelled")
})
test("branded email has fixed support, plain-text fallback, valid confirmation link and no unescaped attribute",async()=>{
 const contact=await asModule(read("lib/fitgoal-contact.ts"))
 const path=new URL("../lib/fitgoal-contact.ts",import.meta.url).href
 const {transactionalEmail}=await asModule(read("lib/fitgoal-email.ts").replace('"./fitgoal-contact"',JSON.stringify(path)))
 const mail=transactionalEmail("verify","https://fitgoal.com.br/auth?mode=verifyEmail&a=1&b=2")
 assert.match(mail.html,/Confirmar meu e-mail/)
 assert.match(mail.html,/Equipe FitGoal/)
 assert.match(mail.html,/&amp;b=2/)
 assert.match(mail.html,/wa.me\/5511953765996/)
 assert.match(mail.html,/48\.442\.391\/0001-20/)
 assert.match(mail.text,/https:\/\/fitgoal.com.br\/auth/)
 assert.throws(()=>transactionalEmail("verify","javascript:alert(1)"))
 assert.equal(contact.SUPPORT_PHONE.includes("95376"),true)
})

test("busy generation is not counted as a failed activation attempt and respects cooldown",async()=>{
 const h=await harness({busy:true})
 await h.svc.scheduleActivationPreparation("u",true)
 assert.equal(h.records.get("activationPreparationJobs/u").attempts,1)
 await h.callbacks.shift()()
 const job=h.records.get("activationPreparationJobs/u")
 assert.equal(job.status,"pending")
 assert.equal(job.attempts,0)
 assert.ok(job.retryAfter>Date.now())
 assert.equal(h.sent.length,0)
 assert.equal((await h.svc.preparationStatus("u")).canRetry,false)
 await h.svc.scheduleActivationPreparation("u",false)
 assert.equal(h.callbacks.length,0)
})
