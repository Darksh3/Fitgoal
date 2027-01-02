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
copy('workout-week.ts','../lib/workout-week.ts')
copy('route.ts','../app/api/track-quiz-step/route.ts',{
 '"next/server"':'"./mock.mjs"',
 '"@/lib/firebaseAdmin"':'"./mock.mjs"',
 '"@/lib/onboarding-analytics"':'"./analytics.ts"',
 '"@/lib/require-user"':'"./mock.mjs"',
 '"@/lib/workout-week"':'"./workout-week.ts"'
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
const actual=(step,screenId,screenSequence,extra={})=>event(step,'screen',{screenVersion:'premium-screens-v1',screenId,screenSequence,...extra})
test('actual screens validate IDs, canonical contract and sequence; preserve historical funnel and ignore delayed last screen',async()=>{
 records.clear()
 for(const bad of [actual(11,'q99',1),actual(11,'q11-age',1,{screenVersion:'bad'}),actual(15,'q11-height',1),actual(11,'q11-age',1.5),actual(11,'q11-age',1000001),{...actual(11,'q11-age',1),flowVersion:'legacy'}])assert.equal((await post(bad)).status,400)
 await post(event(11));const before=JSON.parse(JSON.stringify(records.get('quiz_sessions/test-session').stepTimestamps))
 await post(actual(11,'q11-height',2));const ts=records.get('quiz_sessions/test-session').screenTimestamps['q11-height']
 await post(actual(11,'q11-height',2));await post(actual(11,'q11-age',1));let record=records.get('quiz_sessions/test-session')
 assert.equal(record.lastScreen,'q11-height');assert.equal(record.lastScreenSequence,2);assert.equal(record.screenTimestamps['q11-height'],ts);assert.ok(record.screenTimestamps['q11-age']);assert.deepEqual(record.stepTimestamps,before)
 await post(actual(11,'q11-age',3));record=records.get('quiz_sessions/test-session');assert.equal(record.lastScreen,'q11-age');assert.equal(record.completed,false);assert.equal(record.lastStep,11)
})
test('weekday distribution only from matching authenticated finalized user and lead, not request; completed remains completed after late screen',async()=>{
 records.clear();const q={age:26,trainingDays:'3',trainingDaysPerWeek:3,trainingWeekdays:[4,0,2]},updatedAt=new Date().toISOString();records.set('users/u1',{quizData:q,updatedAt});records.set('leads/u1',{quizData:q,updatedAt});await post(actual(30,'q30-review',1));assert.equal((await post(event(30,'complete',{trainingWeekdays:[1,3,5]}),true)).status,200);assert.deepEqual(records.get('quiz_sessions/test-session').trainingWeekdays,[0,2,4]);await post(actual(30,'q30-paper',2));assert.equal(records.get('quiz_sessions/test-session').completed,true)
 records.clear();records.set('users/u1',{quizData:q,updatedAt});records.set('leads/u1',{quizData:{...q,trainingWeekdays:[1,3,5]},updatedAt});await post(event(30,'complete',{trainingWeekdays:[0,2,4]}),true);assert.equal(records.get('quiz_sessions/test-session').trainingWeekdays,undefined)
})
