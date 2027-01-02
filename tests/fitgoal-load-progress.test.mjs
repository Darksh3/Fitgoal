import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadDraftForDate,loadModeForExercise,emptyLoadProgress,loadExerciseKey,parseLoadInput,saveLoadRecord,removeLoadRecord,sanitizeLoadProgress,describeLoadHistory,loadProgressContext,LOAD_MAX_RECORDS,LOAD_MAX_EXERCISES,LOAD_AI_LIMIT} from '../lib/workout-load-progress.ts'
import {buildIzaContext,izaIntent} from '../lib/iza-chat-context.ts'
const enabled={...emptyLoadProgress(),enabled:true}
const today='2027-01-01'
const record=(kg,date='2027-01-01',mode='total',reps=10)=>parseLoadInput(kg,reps,mode,date)
const add=(state,exercise,kg,date,mode='total',reps=10)=>saveLoadRecord(state,exercise,record(kg,date,mode,reps))

test('strict kg, mode, reps and date inputs with Brazilian decimal comma',()=>{
  assert.deepEqual(parseLoadInput('12,5','8','dumbbell',today),{date:today,kg:12.5,mode:'dumbbell',reps:8})
  assert.deepEqual(parseLoadInput('0','','extra',today),{date:today,kg:0,mode:'extra'})
  for(const value of ['','-1','3kg','NaN','1e3','1.234',Infinity,1001])assert.equal(parseLoadInput(value,'8','total',today),null)
  assert.equal(parseLoadInput('0','8','total',today),null)
  assert.equal(parseLoadInput('10','2.5','total',today),null)
  assert.equal(parseLoadInput('10','8','constructor',today),null)
  assert.equal(parseLoadInput('10','8','total','2027-02-30'),null)
})
test('default is opt-out, no writes and no AI history until explicitly enabled',()=>{
  assert.equal(saveLoadRecord(emptyLoadProgress(),'Supino',record(20)),null)
  const state=add(enabled,'Supino',20,today)
  assert.deepEqual(loadProgressContext({...state,enabled:false},today),{status:'disabled',exercises:[]})
  assert.equal(state.exercises.length,1)
})
test('stable exercise identity, same-day update, independent and comparable equipment modes',()=>{
  let s=add(enabled,'Supino Reto',20,'2026-12-01','dumbbell');s=add(s,' SUPINO   RETO ',20,'2026-12-07','dumbbell')
  s=add(s,'Supino Reto',20,'2026-12-14','dumbbell');s=add(s,'Supino inclinado',20,'2026-12-14','dumbbell')
  assert.equal(s.exercises.length,2)
  let history=describeLoadHistory(s.exercises.find(e=>e.key===loadExerciseKey('supino reto')),today)
  assert.equal(history.sameLoadSessions,3);assert.equal(history.sameLoadSince,'2026-12-01');assert.equal(history.daysSinceFirstSameLoad,13)
  assert.equal(history.daysSinceLastRecord,18);assert.equal(history.deltaKg,0)
  s=add(s,'Supino reto',22.5,'2026-12-14','dumbbell',8)
  history=describeLoadHistory(s.exercises[0],today);assert.equal(s.exercises[0].records.length,3);assert.equal(history.deltaKg,2.5);assert.equal(history.sameLoadSessions,1)
  s=add(s,'Supino reto',22.5,'2026-12-20','total')
  history=describeLoadHistory(s.exercises[0],today);assert.equal(history.deltaKg,null);assert.equal(history.sameLoadSessions,1)
  assert.equal(s.exercises[1].name,'Supino inclinado')
})
test('date comparison only uses period, never fabricates a plateau on a gap or crosses changed load',()=>{
  let s=add(enabled,'Remada',20,'2026-11-01');s=add(s,'Remada',25,'2026-12-02');s=add(s,'Remada',20,'2026-12-07');s=add(s,'Remada',20,'2026-12-14')
  const h=describeLoadHistory(s.exercises[0],today);assert.equal(h.sameLoadSince,'2026-12-07');assert.equal(h.sameLoadSessions,2)
  const scoped=loadProgressContext(s,today,'2026-12-10');assert.equal(scoped.exercises[0].previous,null);assert.equal(scoped.exercises[0].sameLoadSince,'2026-12-14')
  assert.equal(scoped.exercises[0].daysSinceFirstSameLoad,0)
})
test('deletion is scoped to one exercise/day and disabled setting preserves data',()=>{
  let s=add(enabled,'Remada',30,'2026-12-01');s=add(s,'Supino',20,'2026-12-01');s=add(s,'Supino',30,today)
  const deleted=removeLoadRecord(s,loadExerciseKey('Supino'),today)
  assert.equal(deleted.exercises.find(e=>e.key==='supino').records.length,1);assert.equal(deleted.exercises.find(e=>e.key==='remada').records.length,1)
  assert.equal(s.exercises[0].records.length,2)
  assert.equal(sanitizeLoadProgress({...s,enabled:false}).exercises.length,2)
})
test('maximally bounded summary, unsafe names and dates rejected, missing fields sanitized',()=>{
  let s=enabled;for(let i=0;i<LOAD_MAX_EXERCISES;i++)s=add(s,`Exercicio ${i}`,20,today)
  assert.equal(add(s,'Exercicio adicional',20,today),null)
  assert.equal(loadExerciseKey('https://malicioso.com'),null);assert.equal(loadExerciseKey('(11) 91234-5678'),null)
  assert.equal(loadExerciseKey('x@y.com'),null)
  let records=[];for(let d=0;d<LOAD_MAX_RECORDS+1;d++){const date=new Date(Date.UTC(2026,7,1+d)).toISOString().slice(0,10);records.push(record(20,date))}
  const exercise={key:'remada',name:'Remada',records:records.reverse()}
  const data=sanitizeLoadProgress({version:1,enabled:true,exercises:[exercise]},today)
  assert.equal(data.exercises[0].records.length,LOAD_MAX_RECORDS);assert.equal(data.exercises[0].truncated,true)
  assert.equal(describeLoadHistory(data.exercises[0],today).limited,true)
  const max={version:1,enabled:true,exercises:Array.from({length:LOAD_MAX_EXERCISES},(_,i)=>({key:`exercicio ${i}`,name:`Exercicio ${i}`,records:records.slice(0,LOAD_MAX_RECORDS)}))}
  assert.ok(Buffer.byteLength(JSON.stringify(max))<500_000)
  const context=loadProgressContext(s,today,undefined,'Exercicio 63');assert.equal(context.exercises.length,LOAD_AI_LIMIT);assert.equal(context.limited,true)
  assert.ok(JSON.stringify(context).length<6500)
  assert.deepEqual(sanitizeLoadProgress({version:1,enabled:true,exercises:[{key:'remada',name:'Remada',records:[{date:'2028-01-01',kg:20,mode:'total'}]}]},today).exercises,[])
})
test('Hal only receives opted-in context for workout/progress, with bounded prompt',()=>{
  const progress=loadProgressContext(add(enabled,'Remada',30,today),today)
  const ctx=JSON.parse(buildIzaContext({user:{},intent:izaIntent([{role:'user',content:'Qual carga usei na remada?'}],null),loadProgress:progress}))
  assert.equal(ctx.progressaoCargas.status,'available')
  const support=JSON.parse(buildIzaContext({user:{},intent:izaIntent([{role:'user',content:'Como entrar na minha conta?'}],null),loadProgress:progress}))
  assert.equal(support.progressaoCargas,undefined)
})
test('server reads owner-only document after authentication and covers every analysis path without writing plan',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
  const server=read('lib/workout-load-progress-server.ts');assert.match(server,/collection\('users'\)\.doc\(uid\)\.collection\('workouts'\)\.doc\(LOAD_PROGRESS_DOC\)\.get\(\)/)
  assert.doesNotMatch(server,/\.set\(|\.update\(|\.delete\(/)
  for(const name of ['chat','analyze-photo','analyze-photos-batch','compare-progress']){
    const route=read(`app/api/${name}/route.ts`);assert.ok(route.indexOf('await requireUser(')<route.indexOf('await readLoadProgressContext(')||route.indexOf('await requireUser(')<route.indexOf('readLoadProgressContext(adminDb'))
    assert.match(route,/readLoadProgressContext\(adminDb, identity.uid/);assert.match(route,/\$\{LOAD_ANALYSIS_GUIDANCE\}/)
  }
  const client=read('components/fitgoal-load-progress.tsx');assert.match(client,/doc\(db,'users',uid,'workouts',LOAD_PROGRESS_DOC\)/);assert.match(client,/auth\?\.currentUser\?\.uid!==uid/);assert.doesNotMatch(client,/dietPlan|workoutPlan|generatePlans/)
  assert.match(read('firestore.rules'),/match \/workouts\/\{workoutId\} \{\s*allow read, write: if request.auth != null && request.auth.uid == userId/)
})


test('compact exercise row starts blank for a new client and resumes only their own recorded load',()=>{
  assert.deepEqual(loadDraftForDate(undefined,today),{current:null,reference:null,value:''})
  let state=add(enabled,'Supino com Halteres',12.5,'2026-12-28','dumbbell',10)
  let draft=loadDraftForDate(state.exercises[0],today)
  assert.equal(draft.current,null);assert.equal(draft.reference.kg,12.5);assert.equal(draft.value,'12,5')
  const newRecord=parseLoadInput('15','','dumbbell',today)
  assert.equal(newRecord.reps,undefined)
  state=saveLoadRecord(state,'Supino com Halteres',newRecord)
  draft=loadDraftForDate(state.exercises[0],today)
  assert.equal(draft.current.kg,15);assert.equal(draft.value,'15')
  assert.equal(state.exercises[0].records.length,2)
  assert.equal(state.exercises[0].records[1].reps,10)
  state=saveLoadRecord(state,'Supino com Halteres',parseLoadInput('17,5','','dumbbell',today))
  assert.equal(state.exercises[0].records.length,2,'same-day correction is not a fabricated second session')
  assert.equal(loadProgressContext(state,today).exercises[0].latest.kg,17.5)
  assert.equal(loadProgressContext(state,today).exercises[0].latest.reps,undefined)
})
test('load convention is read-only, preserves prior recorded mode and allows bodyweight with zero added kg',()=>{
  assert.equal(loadModeForExercise('Supino com Halteres'),'dumbbell')
  assert.equal(loadModeForExercise('Remada Articulada (Máquina)'),'machine')
  assert.equal(loadModeForExercise('Prancha'),'extra')
  assert.equal(loadModeForExercise('Supino Reto'),'total')
  assert.equal(loadModeForExercise('Remada Articulada (Máquina)',record(20,today,'side')),'side')
  assert.deepEqual(parseLoadInput('0','',loadModeForExercise('Prancha'),today),{date:today,kg:0,mode:'extra'})
})
test('workout embeds one optional editable kg input at the start of the prescription, with no separate tracker',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
  const page=read('app/dashboard/treino/page.tsx'),client=read('components/fitgoal-load-progress.tsx')
  assert.match(page,/<WorkoutExercisePrescription key=/);assert.doesNotMatch(page,/WorkoutLoadPanel|ExerciseLoadPanel|<dl\b/)
  assert.doesNotMatch(client,/Registrar cargas|WorkoutLoadPanel/)
  assert.match(client,/!treadmill&&loads.state.enabled&&loadExerciseKey\(exercise.name\)/)
  assert.match(client,/grid grid-cols-3/)
  assert.match(page,/treadmill=\{workoutExerciseKind\(exercise\)==="treadmill"\}/)
  const row=client.slice(client.indexOf('export function ExerciseLoadRow'))
  assert.equal((row.match(/<input\b/g)||[]).length,1)
  assert.doesNotMatch(row,/<select\b|type="date"/)
  assert.match(row,/parseLoadInput\(kg,'',mode,today\)/)
  assert.ok(row.indexOf('<input')<row.indexOf('<PrescriptionCells exercise={exercise} compact/>'))
  assert.match(row,/grid grid-cols-4/)
  for(const field of ['sets','reps','rest'])assert.match(client,new RegExp('exercise\\.'+field))
  assert.match(client,/loads.save\(exercise.name,valid\)/)
  assert.match(client,/tx.set\(ref,next\)/)
})
