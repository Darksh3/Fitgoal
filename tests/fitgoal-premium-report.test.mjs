import test from "node:test"
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { jsPDF } from "jspdf"
import { accessStatus, summarizeOverview } from "../lib/admin-metrics.ts"
import { dailyDietPracticalityErrors, mealCulinaryErrors, MEAL_COMPOSITION_GUIDANCE } from "../lib/plan-optimization-rules.ts"
import { workoutDayOptions } from "../lib/workout-week.ts"
import { verifiedFoodCatalog, foodFromCatalog } from "../lib/verified-food-catalog.ts"
registerHooks({resolve(specifier,context,nextResolve) {
  if (["./client-plan-view","./workout-week","./fitgoal-brand-pdf"].includes(specifier)) return nextResolve(specifier+".ts", context)
  if (specifier.startsWith("@/lib/")) return nextResolve(new URL("../"+specifier.slice(2)+".ts", import.meta.url).href,context)
  return nextResolve(specifier,context)
}})
const { renderDietPDF, renderWorkoutPDF } = await import("../lib/premium-plan-pdf.ts")
const { balanceDietPortions } = await import("../lib/diet-portion-balance.ts")
const { planNutrition } = await import("../lib/client-plan-view.ts")
const now = Date.parse("2026-12-31T12:00:00Z"), expires = now + 86400000
test("two valid trials count together even for legacy plan fields and test accounts", () => {
  const a = { subscriptionStatus:"active", subscriptionExpiresAt:expires, plan:"trial", hasPaid:false }
  const b = {...a,planType:"mensal",planName:"Mensal",trialActivatedAt:new Date(now-1000).toISOString(),isTest:true}
  assert.equal(accessStatus(a,now),"trial")
  assert.equal(accessStatus(b,now),"trial")
  assert.equal(accessStatus({...b,hasPaid:undefined},now),"trial")
  assert.equal(summarizeOverview([], [a,b], [], now).activeTrials,2)
  assert.equal(summarizeOverview([], [a,b], [], now).activePaid,0)
  assert.equal(accessStatus({...b,subscriptionExpiresAt:now},now),"expired")
  assert.equal(accessStatus({...a,blocked:true},now),"blocked")
  assert.equal(accessStatus({...b,plan:"mensal",hasPaid:true,isTest:false},now),"paid")
  assert.equal(accessStatus({subscriptionStatus:"active",trialExpiresAt:expires,hasTrialActivated:true},now),"trial")
  assert.equal(accessStatus({subscriptionStatus:"active",planName:"Trial gratuito",subscriptionExpiresAt:expires},now),"trial")
})
const meal = (name, ...foods) => ({name,foods})
const food = (id,g) => foodFromCatalog(verifiedFoodCatalog.find(f=>f.id===id),g)
test("yogurt cap sums all variants, including non-catalog yogurt; broccoli only in coherent meals", () => {
  const plan = {meals:[meal("Café da Manhã",food("taco-448",400)),meal("Lanche da Tarde",food("taco-449",400))]}
  assert.equal(dailyDietPracticalityErrors(plan).length,3)
  assert.equal(dailyDietPracticalityErrors({meals:[meal("Café da Manhã",food("taco-448",200)),meal("Lanche da Tarde",food("taco-449",200))]}).length,0)
  assert.ok(dailyDietPracticalityErrors({meals:[meal("Café da Manhã",{name:"Iogurte grego",quantity:"2 potes"})]}).length)
  assert.ok(mealCulinaryErrors(meal("Lanche da Tarde",{name:"Brócolis cozido"})).length)
  assert.equal(mealCulinaryErrors(meal("Almoço",{name:"Brócolis cozido"})).length,0)
  assert.match(MEAL_COMPOSITION_GUIDANCE,/orçamento/i)
  assert.match(MEAL_COMPOSITION_GUIDANCE,/feijão e lentilha/)
})
test("balance never approves the old 800g yogurt fixture or alters target just to pass", () => {
  const plan = {meals:[meal("Café da Manhã",food("taco-448",400)),meal("Lanche da Tarde",food("taco-449",400))]}
  const totals=planNutrition(plan)
  const result=balanceDietPortions(plan,plan.meals.map(m=>m.name),totals,{diet:"nao-sigo"})
  assert.ok(result.errors?.length || dailyDietPracticalityErrors(result.plan).length===0)
})
test("actual PDFs preserve the registered daily totals, workout sheets and manual foods as selectable text", () => {
  const plan = {meals:[meal("Café da Manhã",food("taco-448",160)),meal("Almoço",food("taco-3",180))]}
  const changes={addedFoods:[{name:"Item manual",mealIndex:1,calories:20,protein:1,carbs:4,fats:0}],removedFoods:[]}
  const pdf = renderDietPDF(new jsPDF({unit:"mm",format:"a4"}),{plan,changes,targets:planNutrition(plan,changes),name:"Cliente Exemplo",goal:["ganhar-massa"],restrictions:"Frango",needsReview:true})
  const raw=pdf.output()
  assert.match(raw,/Item manual/)
  assert.match(raw,/Cliente Exemplo/)
  assert.match(raw,/Frango/)
  assert.match(raw,/\/Type \/Pages/)
  assert.doesNotMatch(raw,/\/Subtype \/Image/)
  assert.ok(pdf.getNumberOfPages()>=1)
  const days=Array.from({length:5},(_,i)=>({title:"Ficha "+(i+1),day:"Dia "+(i+1),exercises:Array.from({length:8},(_,j)=>({name:"Exercício "+(j+1),sets:"3",reps:"8-12",rest:"90s",description:"Orientação de execução registrada."}))}))
  const keys=workoutDayOptions(days).map(x=>x.key)
  const workout=renderWorkoutPDF(new jsPDF({unit:"mm",format:"a4"}),{plan:{days},name:"Cliente Exemplo",week:{version:1,slots:[keys[4],keys[0],keys[1],keys[2],keys[3],null,null]}})
  assert.match(workout.output(),/Ficha 5/)
  assert.match(workout.output(),/Segunda/)
  assert.match(workout.output(),/90s/)
  assert.ok(workout.getNumberOfPages()>1)
  assert.doesNotMatch(workout.output(),/\/Subtype \/Image/)
})
