import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { workoutDayOptions, validWeek, emptyWeek, assignWeekSlot, todayWorkout, localDay, exerciseCheckKey, quizTrainingWeekdays, initialWorkoutWeek, workoutQuizWeekMismatch } from "../lib/workout-week.ts"
const days=[{day:"A",title:"Push",focus:"Peito",exercises:[{name:"Supino",sets:"3",reps:"10"}]},{day:"B",title:"Pull",focus:"Costas"},{day:"C",title:"Legs",focus:"Pernas"}]
const [a,b,c]=workoutDayOptions(days).map(p=>p.key)
const week={version:1,slots:[b,null,c,null,a,null,null]}
test("client can begin with any ficha, with explicit rest days",()=>{
  assert.equal(todayWorkout(days,week,0).option.index,1)
  assert.equal(todayWorkout(days,week,1).status,"rest")
  assert.equal(todayWorkout(days,week,4).option.index,0)
  assert.equal(todayWorkout(days,null,0).status,"unconfigured")
})
test("moving an assigned ficha swaps days, without duplication",()=>{
  const slots=assignWeekSlot(week.slots,0,a)
  assert.deepEqual(slots,[a,null,c,null,b,null,null])
  assert.ok(validWeek({version:1,slots},days))
  assert.ok(validWeek({version:1,slots:assignWeekSlot(slots,1,c)},days))
})
test("requires exactly one of each ficha and seven weekday slots",()=>{
  for(const slots of [emptyWeek(),[a,a,c,null,null,null,null],[a,b,c],[a,b,"x",null,null,null,null],[a,b,c,null,null,null,undefined]]) assert.equal(validWeek({version:1,slots},days),null)
  assert.equal(validWeek(week,days.slice(0,2)),null)
  assert.equal(validWeek(week,[...days,{title:"Extra"}]),null)
})
test("different title invalidates schedule; replacing an exercise preserves it",()=>{
  assert.ok(validWeek(week,[{...days[0],exercises:[{name:"Chest Press"}]},...days.slice(1)]))
  assert.equal(validWeek(week,[{...days[0],title:"Upper"},...days.slice(1)]),null)
  const reordered=[days[2],days[0],days[1]]
  assert.equal(todayWorkout(reordered,week,0).option.index,2)
})
test("same title duplicated receives distinct keys and missing data is safe",()=>{
  assert.notEqual(workoutDayOptions([days[0],days[0]])[0].key,workoutDayOptions([days[0],days[0]])[1].key)
  assert.equal(validWeek(week,[]),null)
})
test("weekday comes from local device, not UTC; exercise substitutions change check keys",()=>{
  assert.deepEqual(localDay(new Date(2026,11,30,23,59)),{day:2,key:"2026-12-30"})
  assert.deepEqual(localDay(new Date(2027,0,1,0,1)),{day:4,key:"2027-01-01"})
  assert.notEqual(exerciseCheckKey(a,days[0].exercises[0],0),exerciseCheckKey(a,{name:"Chest Press",sets:"3",reps:"10"},0))
})

test("quiz preserves exact weekdays, sorted Monday-to-Sunday, without guessing old frequency",()=>{
  const quiz={trainingDays:"3",trainingDaysPerWeek:3,trainingWeekdays:[6,0,3]}
  assert.deepEqual(quizTrainingWeekdays(quiz),[0,3,6])
  assert.deepEqual(quiz.trainingWeekdays,[6,0,3])
  for(const candidate of [{trainingDays:"3",trainingDaysPerWeek:3},{...quiz,trainingWeekdays:[1,1,2]},{...quiz,trainingWeekdays:[-1,0,2]},{...quiz,trainingWeekdays:[0,2,7]},{...quiz,trainingWeekdays:[0,2,"6"]},{...quiz,trainingWeekdays:[0,2,6.5]},{...quiz,trainingWeekdays:[]},{...quiz,trainingDaysPerWeek:4},{...quiz,trainingDays:"three"},{trainingWeekdays:[1]},null])assert.equal(quizTrainingWeekdays(candidate),null)
})
test("initial week maps each generated ficha once to the user's explicit days",()=>{
  for(let n=1;n<=7;n++){
    const names=Array.from({length:n},(_,i)=>({title:"Treino",day:"Dia "+i,focus:"Músculos"}))
    const selected=Array.from({length:n},(_,i)=>6-i)
    const result=initialWorkoutWeek(undefined,{trainingDays:String(n),trainingDaysPerWeek:n,trainingWeekdays:selected},names)
    assert.ok(validWeek(result,names))
    assert.equal(result.slots.filter(Boolean).length,n)
    assert.equal(new Set(result.slots.filter(Boolean)).size,n)
    assert.deepEqual(result.slots.filter(Boolean),workoutDayOptions(names).map(item=>item.key))
    for(let i=0;i<7-n;i++)assert.equal(result.slots[i],null)
  }
})
test("initialization refuses mismatches, malformed plan, and any saved or stale arrangement",()=>{
  const quiz={trainingDays:"3",trainingDaysPerWeek:3,trainingWeekdays:[0,3,6]}
  assert.equal(initialWorkoutWeek(undefined,quiz,days.slice(0,2)),null)
  assert.equal(initialWorkoutWeek(undefined,quiz,[days[0],null,days[2]]),null)
  assert.equal(initialWorkoutWeek(undefined,quiz,Array(3)),null)
  assert.equal(initialWorkoutWeek(week,quiz,days),null)
  assert.equal(initialWorkoutWeek({version:1,slots:["stale"]},quiz,days),null)
  assert.equal(initialWorkoutWeek(undefined,{trainingDays:"3",trainingDaysPerWeek:3},days),null)
  const created=initialWorkoutWeek(undefined,quiz,days)
  assert.ok(validWeek({version:1,slots:assignWeekSlot(created.slots,1,c)},days))
})

test("shared dashboard and training cards render a complete quiz week with training, rest and editing",async()=>{
  // Render the real TSX component with inert Firebase/CSS doubles. No auth,
  // browser network, state updates or writes: the generated week is the fixture.
  const require=createRequire(import.meta.url)
  const ts=require("typescript"),React=require("react"),{renderToStaticMarkup}=require("react-dom/server")
  const weekHelpers=await import("../lib/workout-week.ts")
  const source=readFileSync(new URL("../components/fitgoal-weekly-workout.tsx",import.meta.url),"utf8")
  const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2022}})
  const compiled={exports:{}}
  const moduleRequire=path=>{
    if(path==="@/lib/workout-week")return weekHelpers
    if(path==="@/lib/exercise-poster-client")return {preloadExercisePosters(){throw Error("unexpected prefetch in static render")}}
    if(path==="@/lib/firebaseClient")return {auth:{currentUser:null},db:null}
    if(path==="firebase/firestore")return {doc(){throw Error("unexpected write")},onSnapshot(){throw Error("unexpected listener")},runTransaction(){throw Error("unexpected transaction")}}
    if(path.endsWith(".module.css"))return new Proxy({}, {get:(_target,key)=>key==="__esModule"?false:String(key)})
    return require(path)
  }
  new Function("require","module","exports",outputText)(moduleRequire,compiled,compiled.exports)
  const Panel=compiled.exports.WorkoutWeekPanel
  const scheduled=initialWorkoutWeek(undefined,{trainingDays:"3",trainingDaysPerWeek:3,trainingWeekdays:[1,3,5]},days)
  const html=renderToStaticMarkup(React.createElement(Panel,{uid:"synthetic",days,week:scheduled,weekday:3,ready:true}))
  assert.match(html,/Minha semana organizada/)
  assert.match(html,/Ficha de hoje · Quinta/)
  assert.match(html,/aria-label="Terça: Push"/)
  assert.match(html,/aria-label="Quinta: Pull"/)
  assert.match(html,/aria-label="Sábado: Legs"/)
  assert.match(html,/aria-label="Segunda: Descanso"/)
  assert.match(html,/Ver fichas da semana/)
  const editable=renderToStaticMarkup(React.createElement(Panel,{uid:"synthetic",days,week:scheduled,weekday:0,ready:true,editable:true}))
  assert.match(editable,/Dia de descanso/)
  assert.match(editable,/Editar dias da semana/)
  const stale=renderToStaticMarkup(React.createElement(Panel,{uid:"synthetic",days,week:{version:1,slots:["old"]},weekday:0,ready:true,editable:true}))
  assert.match(stale,/Revise sua semana/)
  assert.doesNotMatch(stale,/Minha semana organizada/)
  const legacy=renderToStaticMarkup(React.createElement(Panel,{uid:"synthetic",days,weekday:0,ready:true,editable:true}))
  assert.match(legacy,/Organize sua semana/)
  assert.doesNotMatch(legacy,/aria-label="Segunda: Descanso"/)
})

test("mismatch warning distinguishes count-only legacy, exact quiz, stale schedule, and missing workout",()=>{
  const quiz={trainingDays:"3",trainingDaysPerWeek:3,trainingWeekdays:[1,3,5]}
  assert.equal(workoutQuizWeekMismatch(undefined,quiz,days),false)
  assert.equal(workoutQuizWeekMismatch(undefined,{trainingDays:"3",trainingDaysPerWeek:3},days),false)
  assert.equal(workoutQuizWeekMismatch(undefined,quiz,days.slice(0,2)),true)
  assert.equal(workoutQuizWeekMismatch(undefined,{...quiz,trainingDaysPerWeek:2},days),true)
  assert.equal(workoutQuizWeekMismatch(week,quiz,days.slice(0,2)),false)
  assert.equal(workoutQuizWeekMismatch(undefined,quiz,[]),false)
})
