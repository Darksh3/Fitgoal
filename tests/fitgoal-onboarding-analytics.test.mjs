import test from 'node:test'
import assert from 'node:assert/strict'
import {calculateOnboardingFunnel, premiumProfileAnswers, storedQuizProfileAnswers, PREMIUM_STEP_IDS, QUIZ_IDLE_MS, PREMIUM_ACTUAL_SCREENS, PREMIUM_SCREEN_VERSION, actualQuizScreen, calculateActualScreenFunnel, quizWeekdayBreakdown, safeQuizAttribution} from '../lib/onboarding-analytics.ts'
const now = Date.parse('2026-12-28T18:00:00Z')
const old = now - QUIZ_IDLE_MS - 60000
const session = (ids, completed=false, time=old, flowVersion='premium-v1') => ({
 flowVersion, completed, updatedAt:new Date(time+ids.length*1000).toISOString(),
 stepTimestamps:Object.fromEntries(ids.map((id,i)=>[String(id),time+i*1000]))
})
test('24 canonical groups, 23 when optional restrictions details are skipped',()=>{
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

test('29 actual screens, 28 with conditional restriction hidden; exact canonical mappings',()=>{
 assert.equal(PREMIUM_ACTUAL_SCREENS.length,29);assert.equal(PREMIUM_ACTUAL_SCREENS.filter(s=>s.id!=='q26').length,28);assert.equal(new Set(PREMIUM_ACTUAL_SCREENS.map(s=>s.id)).size,29)
 for(const d of PREMIUM_ACTUAL_SCREENS)assert.ok(PREMIUM_STEP_IDS.includes(d.canonicalStep))
 assert.equal(actualQuizScreen(11,'age',null,false).id,'q11-age');assert.equal(actualQuizScreen(11,'height',null,false).id,'q11-height');assert.equal(actualQuizScreen(11,'weights',null,false).id,'q11-weights')
 assert.equal(actualQuizScreen(11,'weights',11,false).id,'checkpoint-11');assert.equal(actualQuizScreen(23,'age',23,false).id,'checkpoint-23');assert.equal(actualQuizScreen(30,'age',null,true).id,'q30-paper');assert.equal(actualQuizScreen(30,'age',null,false).id,'q30-review');assert.equal(actualQuizScreen(12,'age',null,false),undefined)
})
test('actual screen drop follows revisit to earlier screen and omits old sessions or invalid timestamps; historical remains intact',()=>{
 const base={flowVersion:'premium-v1',screenVersion:PREMIUM_SCREEN_VERSION,screenTimestamps:{'q11-age':old,'q11-height':old+1000,'q11-weights':old+2000},lastScreen:'q11-age',screenUpdatedAt:new Date(old).toISOString(),completed:false};const data=calculateActualScreenFunnel([base,{...base,completed:true},{...base,screenUpdatedAt:new Date(now-1000).toISOString()},{...base,screenUpdatedAt:'invalid'},session([1,2,3])],now)
 assert.equal(data.trackedSessions,4);assert.equal(data.totalCompleted,1);assert.equal(data.activeSessions,1);assert.equal(data.screens.find(s=>s.screenId==='q11-age').dropped,1);assert.equal(data.screens.find(s=>s.screenId==='q11-weights').dropped,0);assert.equal(data.screens.find(s=>s.screenId==='q11-age').reached,4)
})
test('weekdays aggregate only explicit finalized valid selections, no per-user arrays or assumed weekdays',()=>{
 const base={flowVersion:'premium-v1',completed:true};const summary=quizWeekdayBreakdown([{...base,answers:{23:'3'},trainingWeekdays:[0,2,4]},{...base,answers:{23:'2'},trainingWeekdays:[0,5]},{...base,answers:{23:'3'}},{...base,answers:{23:'2'},trainingWeekdays:[1,1]},{...base,completed:false,answers:{23:'2'},trainingWeekdays:[1,4]}]);assert.equal(summary.answeredSessions,2);assert.equal(summary.totalCompleted,4);assert.equal(summary.days[0].count,2);assert.equal(summary.days[0].percentage,100);assert.equal(summary.days[2].percentage,50);assert.equal(summary.days[1].count,0);assert.ok(!JSON.stringify(summary).includes('trainingWeekdays'))
})
test('marketing attribution only bounded safe named fields, no clicks, URLs or contact identifiers',()=>{
 assert.deepEqual(safeQuizAttribution({utm_source:'meta',utm_medium:'paid-social',utm_campaign:'FitGoal Jan 2027',fbclid:'x',utm_term:'sensitive',email:'a@b.com'}),{utm_source:'meta',utm_medium:'paid-social',utm_campaign:'FitGoal Jan 2027'});assert.deepEqual(safeQuizAttribution({utm_source:'https://example.com/user',utm_campaign:'name@example.com',utm_medium:'11912345678'}),{})
})
