import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
const base={flowVersion:'premium-v1',analyticsEnvironment:'production',createdAt:'2027-01-01T10:00:00Z',completed:true,screenVersion:'premium-screens-v1',screenTimestamps:{'q1':100,'q11-age':200,'q30-review':300},lastScreen:'q30-review',screenUpdatedAt:'2027-01-01T10:00:01Z',stepTimestamps:{1:100,11:200,30:300},answers:{1:'homem',3:'ganhar-massa',23:'2'},trainingWeekdays:[0,4]}
test('admin analytics and responses routes enforce admin, environment and actual/cohort aggregates, no raw identity',async()=>{
 const prior=process.env.VERCEL_ENV;process.env.VERCEL_ENV='production';globalThis.__quizAdminFixture={admin:false,records:[base,{...base,analyticsEnvironment:'preview'}, {...base,completed:false,screenTimestamps:{'q11-age':100,'q11-height':200},lastScreen:'q11-age',screenUpdatedAt:'2020-01-01T00:00:00Z',answers:{1:'private@example.com',23:'2'}},{...base,answers:{1:'PRIVATE_FREE_TEXT',23:'2'}}]}
 const fake={
  'next/server':`export const NextResponse=Response,NextRequest=Request`,
  '@/lib/adminServerVerify':`export const isAdminRequest=async()=>globalThis.__quizAdminFixture.admin`,
  '@/lib/firebaseAdmin':`export const adminDb={collection(name){if(name!=='quiz_sessions')throw Error('unexpected read');return {where(){return this},get:async()=>({docs:globalThis.__quizAdminFixture.records.map(s=>({data:()=>s}))})}}}`
 }
 const hook=registerHooks({resolve(specifier,context,next){if(fake[specifier])return {url:'data:text/javascript,'+encodeURIComponent(fake[specifier]),shortCircuit:true};if(specifier.startsWith('@/'))return next(new URL('../'+specifier.slice(2)+'.ts',import.meta.url).href,context);return next(specifier,context)}})
 try{const {GET:funnel}=await import('../app/api/admin/quiz-analytics/route.ts');const {GET:responses}=await import('../app/api/admin/quiz-responses/route.ts');const req=new Request('https://example.invalid/api/admin/quiz-analytics?flow=premium-v1');assert.equal((await funnel(req)).status,401);assert.equal((await responses(req)).status,401);globalThis.__quizAdminFixture.admin=true;const a=await (await funnel(req)).json();assert.equal(a.actualScreens.trackedSessions,3);assert.equal(a.actualScreens.screens.find(s=>s.screenId==='q11-age').dropped,1);assert.equal(a.actualScreens.totalCompleted,2);const b=await (await responses(req)).json();assert.equal(b.weekdayBreakdown.answeredSessions,2);assert.equal(b.weekdayBreakdown.days[0].count,2);assert.doesNotMatch(JSON.stringify(b),/PRIVATE_FREE_TEXT|private@example.com|trainingWeekdays/);assert.equal(b.stepBreakdowns.find(s=>s.step===1).totalResponses,1)
 }finally{hook.deregister();delete globalThis.__quizAdminFixture;prior===undefined?delete process.env.VERCEL_ENV:process.env.VERCEL_ENV=prior}
})
