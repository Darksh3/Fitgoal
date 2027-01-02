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

test("training route no longer renders redundant programming details, retaining actual exercise plans, weeks, loads and PDF access", async () => {
  // Render the real page with a synthetic loaded profile. Firestore, Auth
  // network and mutations are deliberately forbidden in this visual test.
  const require=createRequire(import.meta.url)
  const ts=require("typescript"),React=require("react"),{renderToStaticMarkup}=require("react-dom/server")
  const source=readFileSync(new URL("../app/dashboard/treino/page.tsx",import.meta.url),"utf8")
  const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2022}})
  const weekHelpers=await import("../lib/workout-week.ts")
  const loadHelpers=await import("../lib/workout-load-progress.ts")
  const loadsSource=readFileSync(new URL("../components/fitgoal-load-progress.tsx",import.meta.url),"utf8")
  const loadsCompiled={exports:{}}
  const loadModuleRequire=path=>{
    if(path==="@/lib/workout-load-progress")return loadHelpers
    if(path==="@/lib/workout-week")return weekHelpers
    if(path==="@/lib/firebaseClient")return {auth:null,db:null}
    return require(path)
  }
  const loadsOutput=ts.transpileModule(loadsSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText
  new Function("require","module","exports",loadsOutput)(loadModuleRequire,loadsCompiled,loadsCompiled.exports)
  const muscleHelpers=await import("../lib/workout-muscle-icon.ts")
  const muscleCompiled={exports:{}}
  const muscleOutput=ts.transpileModule(readFileSync(new URL("../components/fitgoal-muscle-icon.tsx",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText
  new Function("require","module","exports",muscleOutput)(path=>path==="@/lib/workout-muscle-icon"?muscleHelpers:require(path),muscleCompiled,muscleCompiled.exports)
  const rules=await import("../lib/plan-optimization-rules.ts")
  const fixtureDays=[
    {day:"A",title:"Push",focus:"Peito",duration:"45 minutos",exercises:[{name:"Supino Reto",sets:"3",reps:"10",rest:"60s",description:"Execução de teste"}]},
    {day:"B",title:"Pull",focus:"Costas",duration:"45 minutos",exercises:[{name:"Remada",sets:"3",reps:"10",rest:"60s",description:"Execução de teste"},{name:"Esteira",sets:"1",reps:"20 min",rest:"—",description:"Cardio de teste"}]},
  ]
  const quiz={trainingDays:"2",trainingDaysPerWeek:2,trainingWeekdays:[0,2],gender:"mulher"}
  const user={uid:"synthetic",displayName:"Fixture"}
  const data={name:"Fixture",quizData:quiz,workoutPlan:{days:fixtureDays,weeklySchedule:"2x",tips:["Dica de treino"]}}
  const readyWeek=initialWorkoutWeek(undefined,quiz,fixtureDays)
  const forbidden=()=>{throw Error("Unexpected mutation or network call")}
  let stateIndex=0
  let loadsEnabled=false
  const savedLoads=loadHelpers.saveLoadRecord({...loadHelpers.emptyLoadProgress(),enabled:true},"Remada",loadHelpers.parseLoadInput("12,5","","total","2027-01-03"))
  const fakeReact={...React,useEffect:()=>{},useState:initial=>[
    [data,false,user.uid,false][stateIndex++] ?? (typeof initial==="function"?initial():initial),
    forbidden,
  ]}
  const renderChildren=({children})=>React.createElement("div",null,children)
  const moduleRequire=path=>{
    if(path==="react")return fakeReact
    if(path==="next/navigation")return {useRouter:()=>({push:forbidden})}
    if(path==="react-firebase-hooks/auth")return {useAuthState:()=>[user,false]}
    if(path==="firebase/firestore")return {doc:forbidden,getDoc:forbidden,updateDoc:forbidden}
    if(path==="@/lib/firebaseClient")return {auth:{currentUser:user},db:null}
    if(path==="@/lib/plan-optimization-rules")return rules
    if(path==="@/lib/client-plan-view")return {writeUserCache:forbidden}
    if(path==="@/lib/workout-week")return weekHelpers
    if(path==="@/lib/premium-plan-pdf")return {renderWorkoutPDF:forbidden}
    if(path==="@/components/protected-route")return renderChildren
    if(path==="@/components/exercise-video"||path==="@/components/hal-loader")return ()=>null
    if(path==="@/components/fitgoal-muscle-icon")return muscleCompiled.exports
    if(path==="@/components/ui/accordion")return {Accordion:renderChildren,AccordionContent:renderChildren,AccordionItem:renderChildren,AccordionTrigger:renderChildren}
    if(path==="@/components/fitgoal-weekly-workout")return {
      WorkoutWeekPanel:({days,week,editable})=>{
        assert.deepEqual(days,fixtureDays);assert.deepEqual(week,readyWeek);assert.equal(editable,true)
        return React.createElement("p",null,"Minha semana organizada")
      },
      useWorkoutWeek:()=>({date:{key:"2027-01-04",day:0},ready:true,week:readyWeek}),
      useDailyChecks:()=>({keys:[],ready:true,saving:false,toggle:forbidden}),
      checkedExercises:()=>0,
      ExerciseCheck:()=>React.createElement("span",null,"Marcar exercício"),
    }
    if(path==="@/components/fitgoal-load-progress")return {
      LoadProgressControl:()=>React.createElement("span",null,"Progressão de cargas"),
      WorkoutExercisePrescription:loadsCompiled.exports.WorkoutExercisePrescription,
      useLoadProgress:()=>({ready:true,busy:false,state:{...savedLoads,enabled:loadsEnabled},save:forbidden,remove:forbidden,toggle:forbidden}),
    }
    if(path.endsWith(".module.css"))return new Proxy({}, {get:(_target,key)=>key==="__esModule"?false:String(key)})
    return require(path)
  }
  const compiled={exports:{}}
  new Function("require","module","exports",outputText)(moduleRequire,compiled,compiled.exports)
  const html=renderToStaticMarkup(React.createElement(compiled.exports.default))
  assert.doesNotMatch(html,/Detalhes da programação|Tempo de musculação|Programação semanal/)
  assert.equal((html.match(/data-muscle-icon="muscles"/g)||[]).length,2)
  assert.equal((html.match(/data-figure="female"/g)||[]).length,2)
  assert.match(html,/data-view="front"[^>]*data-muscles="chest"/)
  assert.match(html,/data-view="back"[^>]*data-muscles="back"/)
  for(const label of ["Minha semana organizada","Progressão de cargas","Ver outras fichas de treino","Supino Reto","Remada","Baixar PDF","Dicas de treino","Descanso","Séries","Repetições"])
    assert.ok(html.includes(label),"missing "+label)
  assert.doesNotMatch(html,/Carga \(kg\)|Último registro|Histórico \(|Repetições \/ tempo|Reps\s*\/\s*tempo/)
  assert.equal((html.match(/grid grid-cols-3/g)||[]).length,3)
  loadsEnabled=true
  stateIndex=0
  const enabledHtml=renderToStaticMarkup(React.createElement(compiled.exports.default))
  assert.equal((enabledHtml.match(/<input\b/g)||[]).length,2,"only strength exercises get exactly one editable field")
  assert.doesNotMatch(enabledHtml,/Registrar cargas|Repetições \/ tempo|Reps\s*\/\s*tempo/)
  assert.match(enabledHtml,/>Repetições<\/dt>/)
  for(const enabled of [false,true]){
    const timed=renderToStaticMarkup(React.createElement(loadsCompiled.exports.WorkoutExercisePrescription,{exercise:{name:"Prancha",sets:"3",reps:"30s",rest:"60s"},loads:{state:{...savedLoads,enabled},ready:true,busy:false,save:forbidden,remove:forbidden},today:"2027-01-04"}))
    assert.match(timed,/>Repetições<\/dt>/)
    assert.match(timed,/>30s<\/dd>/,"duration value remains unchanged")
    assert.doesNotMatch(timed,/Repetições \/ tempo|Reps\s*\/\s*tempo/)
  }
  assert.equal((enabledHtml.match(/grid grid-cols-4/g)||[]).length,2)
  assert.equal((enabledHtml.match(/grid grid-cols-3/g)||[]).length,1,"treadmill remains read-only")
  for(const exercise of ["Supino Reto","Remada"]){
    const card=[...enabledHtml.matchAll(/<article[^>]*>.*?<\/article>/g)].map(x=>x[0]).find(x=>x.includes(exercise))
    assert.ok(card,"missing "+exercise)
    assert.ok(card.indexOf('Carga (kg)')<card.indexOf('Séries'))
    assert.match(card,new RegExp('aria-label="Carga \\(kg\\) de '+exercise+'"'))
  }
  assert.match(enabledHtml,/aria-label="Carga \(kg\) de Supino Reto"[^>]*value=""/)
  assert.match(enabledHtml,/aria-label="Carga \(kg\) de Remada"[^>]*value="12,5"/)
  assert.match(enabledHtml,/Histórico \(/)
  assert.match(source,/renderWorkoutPDF\(pdf, \{/)
  assert.match(source,/plan: userData.workoutPlan/)
})
