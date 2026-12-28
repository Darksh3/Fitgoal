import test from 'node:test'
import assert from 'node:assert/strict'
import {calculateOnboardingFunnel, premiumProfileAnswers, storedQuizProfileAnswers, PREMIUM_STEP_IDS, QUIZ_IDLE_MS} from '../lib/onboarding-analytics.ts'
const now = Date.parse('2026-12-28T18:00:00Z')
const old = now - QUIZ_IDLE_MS - 60000
const session = (ids, completed=false, time=old, flowVersion='premium-v1') => ({
 flowVersion, completed, updatedAt:new Date(time+ids.length*1000).toISOString(),
 stepTimestamps:Object.fromEntries(ids.map((id,i)=>[String(id),time+i*1000]))
})
test('24 real screens, 23 when optional restrictions details are skipped',()=>{
 assert.equal(PREMIUM_STEP_IDS.length,24)
 assert.equal(PREMIUM_STEP_IDS.filter(s=>s!==26).length,23)
 for(const id of [12,13,14,17,18,29]) assert.ok(!PREMIUM_STEP_IDS.includes(id))
})
test('conditional/grouped steps are not recorded as abandoned; completed only after explicit flag',()=>{
 const complete=session(PREMIUM_STEP_IDS.filter(s=>s!==26),true)
 const review=session(PREMIUM_STEP_IDS,false)
 const r=calculateOnboardingFunnel([complete,review],'premium-v1',now)
 assert.equal(r.summary.totalCompleted,1)
 assert.equal(r.summary.completionRate,50)
 assert.equal(r.steps.find(s=>s.step===25).dropped,0)
 assert.equal(r.steps.find(s=>s.step===26).reached,1)
 assert.equal(r.steps.find(s=>s.step===30).dropped,1)
})
test('real abandon, active sessions and cohorts stay separate',()=>{
 const r=calculateOnboardingFunnel([session([1,2,3]),session([1,2],false,now-10000),session([1,2,3],true,old,'legacy')],'premium-v1',now)
 assert.equal(r.summary.totalStarted,2)
 assert.equal(r.summary.activeSessions,1)
 assert.equal(r.steps.find(s=>s.step===2).dropped,0)
 assert.equal(r.steps.find(s=>s.step===3).dropped,1)
 assert.equal(r.summary.totalCompleted,0)
})
test('grouped or conditional skip uses next actual visited screen for timing',()=>{
 const r=calculateOnboardingFunnel([session([24,25,27,28,30],true)],'premium-v1',now)
 assert.equal(r.steps.find(s=>s.step===25).avgTimeMs,1000)
 assert.equal(r.steps.find(s=>s.step===25).dropped,0)
 assert.equal(r.steps.find(s=>s.step===26).reached,0)
})
test('marketing profile has validated enum categories, no personal/contact/health details',()=>{
 const a=premiumProfileAnswers({gender:'homem',bodyType:'mesomorfo',goal:['perder-peso','ganhar-massa','x@y.com'],ageBand:'25–34',experience:'intermediate',trainingDays:5,workoutTime:'45-60',name:'private',email:'x@y.com',weight:75,allergyDetails:'private'})
 assert.deepEqual(a,{'1':'homem','2':'mesomorfo','3':'perder-peso, ganhar-massa','11':'25–34','15':'intermediate','22':'45-60','23':'5'})
 assert.deepEqual(premiumProfileAnswers({gender:'x@y.com',ageBand:'17',trainingDays:99,goal:['health detail'],experience:'private'}),{})
})

test('server derives categorical age band and training details, not raw profile information',()=>{
 const result=storedQuizProfileAnswers({age:26,gender:'mulher',goal:['ganhar-massa'],name:'Private',email:'x@y.com',currentWeight:75,allergyDetails:'Private',strengthTraining:'beginner',trainingDaysPerWeek:3,workoutTime:'30-45'})
 assert.deepEqual(result,{'1':'mulher','3':'ganhar-massa','11':'25–34','15':'beginner','22':'30-45','23':'3'})
 assert.equal(storedQuizProfileAnswers({age:16})['11'],undefined)
})
