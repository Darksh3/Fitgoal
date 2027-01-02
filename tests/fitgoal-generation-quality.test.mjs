import test, { after } from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath,pathToFileURL } from "node:url"
const root=fileURLToPath(new URL("../",import.meta.url)),temp=await mkdtemp(join(tmpdir(),"fitgoal-quality-"))
after(()=>rm(temp,{recursive:true,force:true}))
const files=[["lib/diet-linear-solver.ts","linear.mts"],["lib/verified-food-catalog.ts","catalog.mts"],["lib/plan-optimization-rules.ts","rules.mts"],["lib/diet-portion-balance.ts","balance.mts"],["lib/generation-quality-planner.ts","quality.mts"]]
const replacements={"@/lib/diet-linear-solver":"./linear.mts","@/lib/verified-food-catalog":"./catalog.mts","@/lib/plan-optimization-rules":"./rules.mts","@/lib/diet-portion-balance":"./balance.mts"}
for(const [src,dst]of files){let s=await readFile(join(root,src),"utf8");for(const [from,to]of Object.entries(replacements))s=s.replaceAll(from,to);await writeFile(join(temp,dst),s)}
const load=p=>import(pathToFileURL(join(temp,p)).href)
const {findVerifiedDietAlternative,workoutValidationIssues,workoutResponseFormat,dietQualityGuidance}=await load("quality.mts")
const {materializeRestrictedDietSelection,balanceDietPortions}=await load("balance.mts")
const {validateAndCalculateDiet,mealCompositionErrors,dailyDietPracticalityErrors,getMealCountByGoal}=await load("rules.mts")
const {allowedFoodsForProfile,restrictedDietErrors}=await load("catalog.mts")
const config=getMealCountByGoal(["ganhar-massa"])
const targets={calories:3075,protein:161,carbs:410,fats:88}
const quiz={diet:"nao-sigo",allergies:"nao",wantsSupplement:"nao",letMadMusclesChoose:false,foodPreferences:{}}
const preferences={grains:["Arroz"],meats:["Frango"],vegetables:["Brócolis"],fruits:["Banana"],ingredients:["Ovos"]}
const options={quiz,names:config.names,times:{},targets,minimums:{protein:130,carbs:50,calories:1600},distribution:config.distribution,preferences}
const impossible=[[[488,200],[7,30],[448,150],[182,70]],[[461,80],[448,120],[179,60]],[[410,250],[3,100],[577,80],[100,100],[260,10]],[[488,150],[448,100],[221,60]],[[410,250],[3,100],[109,100],[260,10]]]
function catalogSelection(seeds){return {meals:config.names.map((name,i)=>({name,foods:seeds[i].map(([row,grams])=>({id:"taco-"+row,grams}))}))}}
function assertDiet(candidate,o){assert.ok(candidate);assert.ok(validateAndCalculateDiet(candidate.plan,o.names.length,o.targets,o.minimums).isValid);assert.equal(dailyDietPracticalityErrors(candidate.plan).length,0);assert.ok(candidate.plan.meals.every((m,i)=>mealCompositionErrors(m,o.names[i]).length===0));assert.equal(restrictedDietErrors(candidate.plan,o.quiz).length,0);const ids=new Set(allowedFoodsForProfile(o.quiz).map(x=>x.id));assert.ok(candidate.plan.meals.flatMap(m=>m.foods).every(f=>ids.has(f.catalogId)&&/^\d+g$/.test(f.quantity)));assert.equal(candidate.plan.meals.length,config.count)}
// Invoke the actual route against the existing isolated provider/DB doubles.
async function transform(src,dst,aliases={}) {
 let s=await readFile(join(root,src),"utf8")
 for(const[from,to]of Object.entries(aliases))s=s.replaceAll(from,to)
 await writeFile(join(temp,dst),s)
}
await transform("tests/fixtures/fitgoal-route-mocks.mjs","mocks.mts")
await transform("lib/require-user.ts","auth.mts",{"@/lib/firebaseAdmin":"./mocks.mts"})
await transform("lib/calorieCalculator.ts","calcs.mts")
await transform("lib/plan-generation-lease.ts","lease.mts")
await transform("lib/workout-week.ts","week.mts")
await transform("lib/workout-time-change.ts","time.mts")
await transform("lib/iza-chat-context.ts","chat-context.mts")
await transform("lib/hal-workout-time-server.ts","hal-time.mts",{"@/lib/workout-time-change":"./time.mts","@/lib/iza-chat-context":"./chat-context.mts"})
await transform("app/api/generate-plans-on-demand/route.ts","generate.mts",{
 ...replacements,"@/lib/workout-time-change":"./time.mts","@/lib/iza-chat-context":"./chat-context.mts","@/lib/hal-workout-time-server":"./hal-time.mts","@/lib/workout-week":"./week.mts","@/lib/plan-generation-lease":"./lease.mts","@/lib/generation-quality-planner":"./quality.mts","@/lib/ai-cost-meter":"./mocks.mts",'from "openai"':'from "./mocks.mts"', "@/lib/require-user":"./auth.mts","@/lib/firebaseAdmin":"./mocks.mts","@/lib/calorieCalculator":"./calcs.mts",
})
const {POST:generate}=await load("generate.mts")
const {state,reset}=await load("mocks.mts")

await test("19 recognized items remain mathematically infeasible; alternate selection validates all original 3075 target checks",()=>{
 const input=materializeRestrictedDietSelection(catalogSelection(impossible),quiz,config.names,{})
 const bad=balanceDietPortions(input,config.names,targets,quiz,config.distribution,options.minimums)
 assert.equal(bad.matched,19);assert.equal(bad.status,"infeasible")
 const valid=findVerifiedDietAlternative(options)
 assertDiet(valid,options);assert.equal(valid.coverage,5,"positive preferences honored")
 // The proof used for a catalog retry also materializes to the exact valid plan.
 const roundtrip=materializeRestrictedDietSelection(valid.selection,quiz,config.names,{})
 assert.ok(validateAndCalculateDiet(roundtrip,config.count,targets,options.minimums).isValid)
})
await test("bounded candidate may not bypass diet/medical restrictions or unrecognized positive preference",()=>{
 for(const q of [{...quiz,diet:"vegano"},{...quiz,diet:"keto"},{...quiz,allergies:"sim",allergyDetails:"amendoim"},{...quiz,allergies:"sim"},{...quiz,allergies:undefined},{...quiz,healthConditions:["restrição informada"]},{...quiz,healthConditions:[[],["restrição informada"]]}])assert.equal(findVerifiedDietAlternative({...options,quiz:q}),null)
 assert.equal(findVerifiedDietAlternative({...options,preferences:{ingredients:["Alimento sem referência reconhecida"]}}),null)
 assert.equal(findVerifiedDietAlternative({...options,targets:{calories:1800,protein:120,carbs:200,fats:58}}),null)
 assert.equal(findVerifiedDietAlternative({...options,canContinue:()=>false}),null)
})
await test("optional alternate respects supplement-subtracted meal targets (no supplement in foods)",()=>{
 const o={...options,quiz:{...quiz,wantsSupplement:"sim",supplementType:"whey-protein"},targets:{calories:2956,protein:137,carbs:407.7,fats:86.5}}
 const valid=findVerifiedDietAlternative(o)
 assertDiet(valid,o)
 assert.ok(valid.plan.meals.flatMap(m=>m.foods).every(f=>!/whey|hipercal[oó]rico/i.test(f.name)))
})
await test("macro direction guidance includes precise bands and unambiguous grams/role",()=>{
 const prompt=dietQualityGuidance(targets,config.names,config.distribution)
 assert.match(prompt,/389\.5/);assert.match(prompt,/429|430\.5/);assert.match(prompt,/peso inteiro em gramas/);assert.match(prompt,/lentilha/);assert.match(prompt,/substitua parte dos itens proteicos/)
})
const good={days:Array.from({length:5},(_,i)=>({day:"Dia "+(i+1),title:"Treino",focus:"Grupo",duration:"45-60",exercises:Array.from({length:7},(_,j)=>({name:"Exercício "+j,sets:3,reps:"8-12",rest:"60s",description:"Teste"}))}))}
await test("workout strict schema still accepts five days, detects exact invalid reasons without names",()=>{
 assert.deepEqual(workoutValidationIssues(good,5,"45-60",["gym"]),[])
 const bad=structuredClone(good);bad.days[0].exercises[0].sets="três";bad.days[1].exercises.pop();bad.days[2].exercises[1].name=bad.days[2].exercises[0].name;bad.days[3].exercises[0]={name:"Esteira",sets:1,reps:"60 min",rest:"0",description:"Teste"}
 const issues=workoutValidationIssues(bad,5,"45-60",["bodyweight"])
 assert.ok(issues.some(x=>x==="day_1_exercise_1_sets_not_positive_integer"))
 assert.ok(issues.some(x=>x.startsWith("day_2_exercise_count:principal_6")))
 assert.ok(issues.includes("day_3_duplicate_exercises"));assert.ok(issues.includes("day_4_exercise_1_invalid_treadmill"))
 assert.ok(issues.every(x=>!x.includes("Esteira")&&!x.includes("Exercício")))
 assert.equal(workoutResponseFormat().json_schema.strict,true)
 assert.equal(workoutResponseFormat().json_schema.schema.properties.days.items.properties.exercises.items.properties.sets.type,"integer")
})

const routeQuiz={...quiz,foodPreferences:preferences,goal:["ganhar-massa"],gender:"masculino",bodyType:"ectomorfo",age:28,height:"178",weight:"73",currentWeight:"73",targetWeight:"78",calorieGoal:3075,timeToGoal:"12 de fev. de 2027",trainingDays:"5",trainingDaysPerWeek:5,workoutTime:"45-60",equipment:["gym"],strengthTraining:"intermediate"}
const req=scope=>new Request("https://example.invalid/api/generate-plans-on-demand",{method:"POST",headers:{authorization:"Bearer test-user"},body:JSON.stringify({userId:"u1",scope})})
async function quiet(fn){const log=console.log,warn=console.warn,error=console.error;try{console.log=console.warn=console.error=()=>{};return await fn()}finally{console.log=log;console.warn=warn;console.error=error}}
for(const supplement of ["nao","sim"])await test("actual route: two infeasible catalog attempts, verified fallback and five-day workout, supplement "+supplement,async()=>{
 const q={...routeQuiz,wantsSupplement:supplement,supplementType:supplement==="sim"?"whey-protein":""}
 reset({quizData:q},{dietCandidate:catalogSelection(impossible),workoutCandidate:good})
 const r=await quiet(()=>generate(req("both")))
 const body=await r.json();assert.equal(r.status,200,JSON.stringify(body));assert.deepEqual(body.plansStatus,{diet:"saved",workout:"saved"});assert.equal(state.prompts.length,3)
 assert.equal(state.formats.filter(x=>x.type==="json_schema"&&x.json_schema.name==="fitgoal_workout").length,1)
 assert.equal(state.formats.filter(x=>x.type==="json_schema"&&x.json_schema.name!=="fitgoal_workout").length,2)
 assert.deepEqual(state.data.dietPlan,state.data.plans.dietPlan);assert.deepEqual(state.data.workoutPlan,state.data.plans.workoutPlan)
 assert.equal(state.data.workoutPlan.days.length,5);assert.ok(state.data.workoutPlan.days.every(x=>x.exercises.length===7))
 assert.equal(state.data.finalResults.valuesMatch,true);assert.equal(state.data.finalResults.macrosMatch,true)
 assert.equal(state.data.dietPlan.supplements.length,supplement==="sim"?1:0)
 assert.deepEqual(state.data.quizData,q)
 assert.ok(state.data.dietPlan.meals.flatMap(m=>m.foods).every(f=>Boolean(f.catalogId)))
})
await test("actual route: high target but incompatible positive preferences, failed provider preserves old plans",async()=>{
 const q={...routeQuiz,foodPreferences:{ingredients:["Referência inexistente escolhida"]}}
 const oldDiet={meals:[{name:"Legado"}]},oldWorkout={days:[{day:"Legado"}]}
 reset({quizData:q,dietPlan:oldDiet,workoutPlan:oldWorkout,plans:{dietPlan:oldDiet,workoutPlan:oldWorkout}},{invalidDiet:true})
 const r=await quiet(()=>generate(req("diet")));assert.equal(r.status,422)
 assert.deepEqual(state.data.dietPlan,oldDiet);assert.deepEqual(state.data.workoutPlan,oldWorkout);assert.deepEqual(state.data.quizData,q)
 assert.equal(state.formats[0].type,"json_object","no catalog-first override without validated compatible alternative")
})

await test("72 synthetic meal-target combinations validate or safely opt out without changing limits",()=>{
 let eligible=0,validated=0,optedOut=0
 for(const goal of ["ganhar-massa","perder-peso"]){
  const c=getMealCountByGoal([goal])
  for(const carbs of [350,380,410,450])for(const protein of [130,160,190])for(const fats of [70,90,110]){
   const t={calories:carbs*4+protein*4+fats*9,carbs,protein,fats}
   const o={quiz,names:c.names,times:{},targets:t,minimums:{protein:100,carbs:50,calories:1600},distribution:c.distribution,preferences:{}}
   const result=findVerifiedDietAlternative(o)
   if(t.calories<2600){assert.equal(result,null);optedOut++;continue}
   eligible++
   assert.ok(result,"verified reference template should solve this compatible synthetic case")
   assert.ok(validateAndCalculateDiet(result.plan,c.count,t,o.minimums).isValid)
   assert.equal(dailyDietPracticalityErrors(result.plan).length,0)
   assert.equal(restrictedDietErrors(result.plan,quiz).length,0)
   assert.ok(result.plan.meals.every((m,i)=>mealCompositionErrors(m,c.names[i]).length===0))
   validated++
  }
 }
 assert.equal(eligible,70);assert.equal(validated,70);assert.equal(optedOut,2)
})
