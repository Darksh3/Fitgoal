import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
const dir=mkdtempSync(join(tmpdir(),'fitgoal-track-'))
test.after(()=>rmSync(dir,{recursive:true,force:true}))
const copy=(file,source,replacements={})=>{
 let src=readFileSync(new URL(source,import.meta.url),'utf8')
 for(const [from,to] of Object.entries(replacements)) {assert.ok(src.includes(from));src=src.replaceAll(from,to)}
 writeFileSync(join(dir,file),src)
}
copy('analytics.ts','../lib/onboarding-analytics.ts')
copy('route.ts','../app/api/track-quiz-step/route.ts',{
 '"next/server"':'"./mock.mjs"',
 '"@/lib/firebaseAdmin"':'"./mock.mjs"',
 '"@/lib/onboarding-analytics"':'"./analytics.ts"',
 '"@/lib/require-user"':'"./mock.mjs"'
})
writeFileSync(join(dir,'mock.mjs'),`
export const NextRequest=Request, NextResponse=Response
export const records=new Map()
export const requireUser=async request=>request.headers.get('Authorization')==='Bearer test'?{uid:'u1'}:Response.json({error:'auth'}, {status:401})
const snapshot=key=>({exists:records.has(key),data:()=>records.get(key)})
export const adminDb={
 collection(name){return {doc(id){const key=name+'/'+id;return {key,get:async()=>snapshot(key)}}}},
 async runTransaction(fn){return fn({get:async ref=>snapshot(ref.key),set:(ref,data)=>records.set(ref.key,{...records.get(ref.key),...data})})}
}
`)
const {records}=await import(pathToFileURL(join(dir,'mock.mjs')).href)
const {POST}=await import(pathToFileURL(join(dir,'route.ts')).href)
const event=(step,event='view',extra={})=>({sessionId:'test-session',flowVersion:'premium-v1',step,event,...extra})
const post=(body,auth=false)=>POST(new Request('https://example.test/api/track-quiz-step',{method:'POST',headers:{'content-type':'application/json',...(auth?{Authorization:'Bearer test'}:{})},body:JSON.stringify(body)}))
test('views are anonymous and final view is not completion; reject nonexistent grouped IDs',async()=>{
 records.clear()
 assert.equal((await post(event(11))).status,200)
 assert.equal((await post(event(12))).status,400)
 assert.equal((await post(event(30))).status,200)
 const r=records.get('quiz_sessions/test-session')
 assert.equal(r.completed,false)
 assert.equal(r.uid,undefined)
 assert.equal(r.answers,undefined)
 assert.equal((await post(event(30,'complete'))).status,401)
 assert.equal((await post(event(30,'complete'),true)).status,409)
})
test('authenticated completion checks persisted documents, records server categories only and remains complete on back navigation',async()=>{
 records.clear()
 const q={age:26,gender:'homem',goal:['ganhar-massa'],email:'private@example.test',strengthTraining:'beginner'}
 const updatedAt=new Date().toISOString()
 records.set('users/u1',{quizData:q,updatedAt})
 records.set('leads/u1',{quizData:q,updatedAt})
 await post(event(30))
 const response=await post(event(30,'complete',{profileSummary:{gender:'mulher'},answer:'private'}),true)
 assert.equal(response.status,200)
 let r=records.get('quiz_sessions/test-session')
 assert.equal(r.completed,true)
 assert.equal(r.answers['1'],'homem')
 assert.equal(r.answers['11'],'25–34')
 assert.ok(!JSON.stringify(r).includes('private'))
 await post(event(28))
 r=records.get('quiz_sessions/test-session')
 assert.equal(r.completed,true)
 assert.equal(r.answers['1'],'homem')
})
test('legacy cohort cannot be overwritten by premium event and vice versa',async()=>{
 records.clear()
 assert.equal((await post({sessionId:'test-session',step:2,totalSteps:30})).status,200)
 assert.equal((await post(event(3))).status,409)
 assert.equal(records.get('quiz_sessions/test-session').flowVersion,'legacy')
})
