import test from "node:test"
import assert from "node:assert/strict"
import {registerHooks} from "node:module"
import {readFile} from "node:fs/promises"
import {adminPhone,leadRegistrationDate,quizRegistrationFields,leadFunnelFlags,overviewPeriod,summarizeOverview,normalizePayment} from "../lib/admin-metrics.ts"
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith("@/lib/"))return next(new URL("../"+specifier.slice(2)+".ts",import.meta.url).href,ctx)
  return next(specifier,ctx)
}})
const {adminPlanRevision,adminDietEditor,editAdminDiet,adminWorkoutEditor,editAdminWorkout}=await import("../lib/admin-plan-edit.ts")
const {foodFromCatalog,verifiedFoodCatalog}=await import("../lib/verified-food-catalog.ts")
hooks.deregister()
const now=Date.parse("2026-12-30T15:00:00Z")
test("undated legacy lead recovers actual milestones and a completed trial is not a sale",()=>{
  const lead={trialActivatedAt:"2026-12-29T10:00:00Z",hasTrialActivated:true}
  assert.equal(leadRegistrationDate(lead,now).date,"2026-12-29T10:00:00.000Z")
  assert.equal(leadFunnelFlags(lead).trial,true);assert.equal(leadFunnelFlags(lead).completed,true);assert.equal(leadFunnelFlags(lead).paid,false)
  assert.equal(leadFunnelFlags(lead).checkout,false)
  assert.equal(leadRegistrationDate({documentCreatedAt:"2026-12-28"},now).date,"2026-12-28T03:00:00.000Z")
  assert.equal(leadRegistrationDate({},now).date,null)
})
test("repeated quiz preserves original registration and status, while new lead receives date",()=>{
  const time=new Date(now).toISOString()
  assert.equal(quizRegistrationFields({},time).createdAt,time)
  assert.equal(quizRegistrationFields({createdAt:"2026-12-29T10:00:00Z",status:"customer"},time).createdAt,undefined)
  assert.equal(quizRegistrationFields({status:"customer"},time).status,undefined)
  assert.equal(adminPhone("(11) 99999-1234").whatsapp,"https://wa.me/5511999991234")
  assert.equal(adminPhone("https://evil.test/11999991234"),null)
})
test("date filters use Sao Paulo calendar days for revenue and cohort, not rolling timestamps",()=>{
  const leads=[{createdAt:"2026-12-30T02:59:59Z",hasPaid:true},{createdAt:"2026-12-30T03:00:00Z",hasTrialActivated:true},{createdAt:"2026-12-30T18:00:00Z"}]
  const payments=[normalizePayment("pay_a",{status:"CONFIRMED",value:15,confirmedAt:leads[0].createdAt}),normalizePayment("pay_b",{status:"CONFIRMED",value:20,confirmedAt:leads[1].createdAt})]
  const today=summarizeOverview(leads,[],payments,now,overviewPeriod(new URLSearchParams({period:"today"}),now))
  assert.equal(today.revenue7d,20);assert.equal(today.periodLeads,1);assert.equal(today.periodPaidLeads,0);assert.equal(today.leadDays.length,1)
  const yesterday=summarizeOverview(leads,[],payments,now,overviewPeriod(new URLSearchParams({period:"yesterday"}),now))
  assert.equal(yesterday.revenue7d,15);assert.equal(yesterday.periodPaidLeads,1)
  assert.throws(()=>overviewPeriod(new URLSearchParams({period:"custom",from:"2026-02-30",to:"2026-12-30"}),now))
  assert.equal(overviewPeriod(new URLSearchParams({period:"5"}),now).from,"2026-12-26")
})
const q={age:35,gender:"homem",weight:75,healthConditions:[],trainingDays:"1",equipment:["gym"],goal:["recomposicao"],diet:"nao-sigo",wantsSupplement:"nao"}
const exercise={name:"Supino reto",sets:4,reps:"8-12",rest:"60-120s",description:"Execução registrada",mediaId:"old"}
const workout={days:[{title:"Push",exercises:[exercise]}]}
test("workout edit is limited to compatible replacements and preserves original data",()=>{
  const user={quizData:q,workoutPlan:workout,plans:{workoutPlan:workout}}
  assert.equal(adminWorkoutEditor(user).editable,true)
  const revision=adminPlanRevision(user,"workoutPlan")
  const result=editAdminWorkout(user,[[{name:"Supino reto com halteres",sets:"3",reps:"8-12",rest:"90-120s"}]])
  assert.equal(result.plan.days[0].exercises[0].name,"Supino reto com halteres")
  assert.equal(result.plan.days[0].exercises[0].mediaId,undefined)
  assert.equal(workout.days[0].exercises[0].sets,4)
  assert.throws(()=>editAdminWorkout(user,[[{name:"Supino reto",sets:"5",reps:"8-12",rest:"60-120s"}]]))
  assert.throws(()=>editAdminWorkout(user,[[{name:"Inventado",sets:"4",reps:"8-12",rest:"60-120s"}]]))
  assert.notEqual(adminPlanRevision({...user,quizData:{...q,equipment:[]}},"workoutPlan"),revision)
  assert.equal(adminWorkoutEditor({...user,quizData:{...q,age:15}}).editable,false)
})
const food=(row,grams)=>foodFromCatalog(verifiedFoodCatalog.find(f=>f.row===row),grams)
const meals=[
 {name:"Café da Manhã",foods:[food(7,60),food(488,150),food(182,150)]},
 {name:"Almoço",foods:[food(3,250),food(410,180),food(561,150),food(100,100)]},
 {name:"Lanche da Tarde",foods:[food(448,200),food(461,100),food(182,100)]},
 {name:"Jantar",foods:[food(3,250),food(410,180),food(561,150),food(100,100)]}
]
const totals=Object.fromEntries(["calories","protein","carbs","fats"].map(k=>[k,meals.flatMap(m=>m.foods).reduce((n,f)=>n+f[k],0)]))
const calories=4*totals.protein+4*totals.carbs+9*totals.fats
const plan={meals,supplements:[]}
const user={quizData:q,dietPlan:plan,plans:{dietPlan:plan},scientificCalculations:{...totals,finalCalories:calories,tmb:1500,calculatedAt:"2026-12-28"},finalResults:{scientificTarget:calories,actualMacros:totals,generatedAt:"2026-12-29"}}
test("diet editor derives amounts and credits, rejects untrusted nutrition, and preserves targets",()=>{
  assert.equal(adminDietEditor(user).editable,true)
  const layout=meals.map(m=>m.foods.map((_,index)=>({index})))
  layout[1][0]={index:0,grams:245}
  const edited=editAdminDiet("uid",user,layout)
  assert.equal(edited.plan.meals[1].foods[0].calories,313.6)
  assert.equal(edited.extra.finalResults.scientificTarget,calories)
  assert.equal(edited.extra.finalResults.valuesMatch,true)
  assert.deepEqual(edited.extra.manualDietAdjustments,{addedFoods:[],removedFoods:[]})
  assert.equal(plan.meals[1].foods[0].quantity,"250g")
  const forged=structuredClone(layout);forged[1][0]={foodId:"taco-3",grams:245,calories:0}
  assert.throws(()=>editAdminDiet("uid",user,forged))
  const allergic={...user,quizData:{...q,allergyDetails:"frango",healthConditions:["frango"]}}
  assert.ok(!adminDietEditor(allergic).catalog.some(f=>f.name.includes("frango")))
  assert.throws(()=>editAdminDiet("uid",allergic,layout))
})
test("both admin save endpoints use one authenticated transactional writer with stale revision checking",async()=>{
  const route=await readFile(new URL("../lib/admin-plan-route.ts",import.meta.url),"utf8")
  assert.match(route,/await isAdminRequest\(\)/);assert.match(route,/runTransaction/);assert.match(route,/adminPlanRevision\(user,kind\)!==revision/);assert.match(route,/tx.update\(ref/);assert.match(route,/adminPlanEdits/)
  assert.match(await readFile(new URL("../app/api/admin/notifications/route.ts",import.meta.url),"utf8"),/await isAdminRequest\(\)/)
})
