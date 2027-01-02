import assert from "node:assert/strict"
import test, { after } from "node:test"
import { mkdtemp, readFile, writeFile, copyFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { fileURLToPath, pathToFileURL } from "node:url"
import { join } from "node:path"

// Import copies of the actual routes, redirecting external service imports
// to local test doubles. No network, real accounts, or production credentials.
const root = fileURLToPath(new URL("../", import.meta.url))
const temp = await mkdtemp(join(tmpdir(), "fitgoal-route-test-"))
after(() => rm(temp, { recursive: true, force: true }))
const copy = (source, dest) => copyFile(join(root, source), join(temp, dest))
const transform = async (source, dest, replacements) => {
  let text = await readFile(join(root, source), "utf8")
  for (const [from, to] of replacements) text = text.replaceAll(from, to)
  await writeFile(join(temp, dest), text)
}
await copy("lib/plan-generation-lease.ts", "lease.mts")
await copy("lib/workout-week.ts", "week.mts")
await copy("lib/workout-time-change.ts", "time.mts")
await copy("lib/iza-chat-context.ts", "chat-context.mts")
const halImports = [
  ["@/lib/workout-time-change", "./time.mts"],
  ["@/lib/iza-chat-context", "./chat-context.mts"],
  ["@/lib/hal-workout-time-server", "./hal-time.mts"],
]
await transform("lib/hal-workout-time-server.ts", "hal-time.mts", halImports)
await copy("lib/plan-optimization-rules.ts", "rules.mts")
await copy("lib/calorieCalculator.ts", "calorie-calculator.mts")
await copy("lib/verified-food-catalog.ts", "catalog.mts")
await copy("lib/diet-linear-solver.ts", "linear.mts")
await transform("lib/diet-portion-balance.ts", "balance.mts", [
  ["@/lib/verified-food-catalog", "./catalog.mts"],
  ["@/lib/diet-linear-solver", "./linear.mts"],
  ["@/lib/plan-optimization-rules", "./rules.mts"],
])
await transform("lib/generation-quality-planner.ts", "generation-quality.mts", [
  ["@/lib/diet-portion-balance", "./balance.mts"],
  ["@/lib/verified-food-catalog", "./catalog.mts"],
  ["@/lib/plan-optimization-rules", "./rules.mts"],
])
await copy("tests/fixtures/fitgoal-route-mocks.mjs", "mocks.mts")
await transform("lib/require-user.ts", "auth.mts", [["@/lib/firebaseAdmin", "./mocks.mts"]])
// The isolated route fixtures do not use the real database or Next after().
const commonImports = [
  ["@/lib/ai-cost-meter","./mocks.mts"],
  ['from "openai"', 'from "./mocks.mts"'],
  ["@/lib/require-user", "./auth.mts"],
  ["@/lib/firebaseAdmin", "./mocks.mts"],
  ["@/lib/plan-optimization-rules", "./rules.mts"],
  ["@/lib/verified-food-catalog", "./catalog.mts"],
]
await transform("app/api/generate-plans-on-demand/route.ts", "generate.mts", [
  ["@/lib/plan-generation-lease", "./lease.mts"],
  ...halImports,
  ["@/lib/workout-week", "./week.mts"],
  ...commonImports, ["@/lib/calorieCalculator", "./calorie-calculator.mts"], ["@/lib/diet-portion-balance", "./balance.mts"],
  ["@/lib/generation-quality-planner", "./generation-quality.mts"],
])
await transform("app/api/hal/workout-time/route.ts", "hal-route.mts", [...halImports, ...commonImports])
await transform("app/api/update-goal-plan/route.ts", "goal.mts", [
  ...commonImports, ['from "next/server"', 'from "./mocks.mts"'], ["@/lib/diet-portion-balance","./balance.mts"],
])
await transform("lib/food-adjustment-validation.ts", "adjustment.mts", [["@/lib/plan-optimization-rules", "./rules.mts"]])
const adjustmentImports = [
  ...commonImports,
  ['from "next/server"', 'from "./mocks.mts"'],
  ['from "ai"', 'from "./mocks.mts"'],
  ['from "@ai-sdk/openai"', 'from "./mocks.mts"'],
  ["@/lib/food-adjustment-validation", "./adjustment.mts"],
]
await transform("app/api/substitute-food/route.ts", "substitute.mts", adjustmentImports)
await transform("app/api/add-food-to-meal/route.ts", "add.mts", [...adjustmentImports, ["@/lib/verified-food-catalog", "./catalog.mts"]])
const localImport = name => import(pathToFileURL(join(temp, name)).href)
const { POST: generate } = await localImport("generate.mts")
const { POST: prepareHal } = await localImport("hal-route.mts")
const {prepareHalWorkoutTime,consumeHalWorkoutTime,cancelHalWorkoutTime}=await localImport("hal-time.mts")
const { workoutDayOptions, validWeek, todayWorkout } = await localImport("week.mts")
const { POST: goal } = await localImport("goal.mts")
const { POST: substitute } = await localImport("substitute.mts")
const { POST: add } = await localImport("add.mts")
const { state, reset } = await localImport("mocks.mts")
const { balanceDietPortions, referenceFoodPrompt, materializeRestrictedDietSelection } = await localImport("balance.mts")
const { foodFromCatalog, verifiedFoodCatalog } = await localImport("catalog.mts")
const { validateAndCalculateDiet, getMealCountByGoal, withinNutritionTarget, getMealFoodLimit, mealCompositionErrors } = await localImport("rules.mts")
const { calculateScientificCaloriesDetails, getNutritionGoalMode } = await localImport("calorie-calculator.mts")
const quizData={goal:["ganhar-massa"], gender:"masculino", age:"28", height:"170", currentWeight:"70", targetWeight:"72", bodyType:"mesomorfo", calorieGoal:2100, trainingDays:3, workoutTime:"30min", wantsSupplement:"nao", diet:"onivora"}
const oldDiet={meals:[{name:"legado"}]}
const oldWorkout={days:[{day:"legado"}]}
const existing={quizData, dietPlan:oldDiet, workoutPlan:oldWorkout, plans:{dietPlan:oldDiet,workoutPlan:oldWorkout}}
const req=(body,auth=true,signal)=>new Request("https://example.invalid/api/generate-plans-on-demand",{method:"POST",body:JSON.stringify(body),headers:auth?{authorization:"Bearer test-user"}:{},signal})
async function run(title,fn) { await test(title, async () => {
  const log = console.log, warn = console.warn, error = console.error
  try { console.log = console.warn = console.error = () => {}; await fn() }
  finally { console.log = log; console.warn = warn; console.error = error }
}) }
await run("unauthenticated and wrong uid cannot call model or DB",async()=>{reset(existing);assert.equal((await generate(req({userId:"u1"},false))).status,401);assert.equal((await generate(req({userId:"u2"}))).status,403);assert.equal(state.prompts.length,0);assert.equal(state.writes.length,0)})
await run("default both validates and publishes mirrors",async()=>{reset({quizData});const r=await generate(req({userId:"u1"}));assert.equal(r.status,200,await r.clone().text());const j=await r.json();assert.equal(j.plansReady,true);assert.deepEqual(j.plansStatus,{diet:"saved",workout:"saved"});assert.equal(state.writes.length,1);assert.deepEqual(state.data.plans.dietPlan,state.data.dietPlan);assert.deepEqual(state.data.plans.workoutPlan,state.data.workoutPlan)})
await run("new quiz's exact nonconsecutive weekdays publish an editable week with the workout",async()=>{
  const q={...quizData, trainingDays:"3",trainingDaysPerWeek:3,trainingWeekdays:[0,2,6]}
  reset({quizData:q})
  const r=await generate(req({userId:"u1",scope:"workout"}))
  assert.equal(r.status,200,await r.clone().text())
  const keys=workoutDayOptions(state.data.workoutPlan.days).map(o=>o.key)
  assert.deepEqual(state.data.workoutWeekV1,{version:1,slots:[keys[0],null,keys[1],null,null,null,keys[2]]})
  assert.ok(validWeek(state.data.workoutWeekV1,state.data.workoutPlan.days))
  assert.equal(todayWorkout(state.data.workoutPlan.days,state.data.workoutWeekV1,6).option.index,2)
  assert.equal(todayWorkout(state.data.workoutPlan.days,state.data.workoutWeekV1,5).status,"rest")
  assert.deepEqual(state.data.quizData,q)
})
await run("explicit submitted quiz in generation persists selected days, then initializes workout atomically",async()=>{
  reset({quizData})
  const q={trainingDays:"3",trainingDaysPerWeek:3,trainingWeekdays:[2,4,6]}
  const r=await generate(req({userId:"u1",scope:"workout",quizData:q}))
  assert.equal(r.status,200,await r.clone().text())
  const keys=workoutDayOptions(state.data.workoutPlan.days).map(p=>p.key)
  assert.deepEqual(state.data.workoutWeekV1.slots,[null,null,keys[0],null,keys[1],null,keys[2]])
  assert.equal(state.writes.length,1)
  assert.deepEqual(state.writes[0].workoutWeekV1,state.data.workoutWeekV1)
  assert.deepEqual(state.data.quizData.trainingWeekdays,q.trainingWeekdays)
})
await run("a weekly arrangement saved while generation is pending keeps priority",async()=>{
  const q={...quizData,trainingDaysPerWeek:3,trainingWeekdays:[0,2,6]}
  reset({quizData:q})
  assert.equal((await generate(req({userId:"u1",scope:"workout"}))).status,200)
  const plan=structuredClone(state.data.workoutPlan)
  const keys=workoutDayOptions(plan.days).map(p=>p.key)
  reset({quizData:q,workoutPlan:plan,plans:{workoutPlan:plan}})
  let release;state.modelGate=new Promise(resolve=>{release=resolve})
  const pending=generate(req({userId:"u1",scope:"workout"}))
  for(let attempt=0;!state.prompts.length&&attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,1))
  const manual={version:1,slots:[null,keys[1],null,keys[0],null,keys[2],null]}
  assert.ok(validWeek(manual,plan.days))
  state.data.workoutWeekV1=manual
  release()
  assert.equal((await pending).status,200)
  assert.deepEqual(state.data.workoutWeekV1,manual)
  assert.equal(state.writes[0].workoutWeekV1,undefined)
})
await run("no guess for frequency-only or mismatched quiz; diet-only cannot prefill",async()=>{
  for(const q of [quizData,{...quizData,trainingWeekdays:[1,4]},{...quizData,trainingWeekdays:[1,1,4]},{...quizData,trainingWeekdays:[0,2,6],trainingDaysPerWeek:4}]){
    reset({quizData:q})
    const r=await generate(req({userId:"u1",scope:"workout"}))
    assert.equal(r.status,200,await r.clone().text())
    assert.equal(state.data.workoutWeekV1,undefined)
  }
  reset({quizData:{...quizData,trainingDaysPerWeek:3,trainingWeekdays:[0,2,6]}})
  const r=await generate(req({userId:"u1",scope:"diet"}))
  assert.equal(r.status,200,await r.clone().text())
  assert.equal(state.data.workoutWeekV1,undefined)
})
await run("regeneration preserves manual week even after changed fichas; a failed workout cannot publish a week",async()=>{
  const q={...quizData,trainingDaysPerWeek:3,trainingWeekdays:[0,2,6]}
  reset({quizData:q})
  assert.equal((await generate(req({userId:"u1",scope:"workout"}))).status,200)
  const plan=structuredClone(state.data.workoutPlan)
  const keys=workoutDayOptions(plan.days).map(o=>o.key)
  const manual={version:1,slots:[null,keys[2],null,keys[0],keys[1],null,null]}
  assert.ok(validWeek(manual,plan.days))
  reset({quizData:q,workoutPlan:plan,plans:{workoutPlan:plan},workoutWeekV1:manual})
  assert.equal((await generate(req({userId:"u1",scope:"workout"}))).status,200)
  assert.deepEqual(state.data.workoutWeekV1,manual)
  const stale={version:1,slots:["old",null,null,null,null,null,null]}
  reset({quizData:q,workoutPlan:plan,plans:{workoutPlan:plan},workoutWeekV1:stale})
  assert.equal((await generate(req({userId:"u1",scope:"workout"}))).status,200)
  assert.deepEqual(state.data.workoutWeekV1,stale)
  assert.equal(validWeek(state.data.workoutWeekV1,state.data.workoutPlan.days),null)
  reset({quizData:q},{invalidWorkout:true})
  const failed=await generate(req({userId:"u1",scope:"workout"}))
  assert.equal(failed.status,422)
  assert.equal(state.data.workoutWeekV1,undefined)
})
await run("only diet leaves workout and its mirror untouched",async()=>{reset(existing);const r=await generate(req({userId:"u1",scope:"diet"}));assert.equal(r.status,200,await r.clone().text());assert.equal((await r.json()).plansStatus.workout,"not_requested");assert.equal(state.prompts.length,1);assert.deepEqual(state.data.workoutPlan,oldWorkout);assert.deepEqual(state.data.plans.workoutPlan,oldWorkout)})
await run("only workout leaves diet and scientific metadata untouched",async()=>{reset({...existing,scientificCalculations:{old:true}});const r=await generate(req({userId:"u1",scope:"workout"}));assert.equal(r.status,200,await r.clone().text());assert.equal((await r.json()).plansStatus.diet,"not_requested");assert.equal(state.prompts.length,1);assert.deepEqual(state.data.dietPlan,oldDiet);assert.deepEqual(state.data.scientificCalculations,{old:true})})
await run("invalid diet preserves both old plans on partial both generation",async()=>{reset(existing,{invalidDiet:true});const r=await generate(req({userId:"u1"}));assert.equal(r.status,422,await r.clone().text());assert.deepEqual((await r.json()).plansStatus,{diet:"preserved",workout:"preserved"});assert.deepEqual(state.data.dietPlan,oldDiet);assert.deepEqual(state.data.workoutPlan,oldWorkout)})
await run("new account gets valid workout despite diet failure, then isolated diet can complete",async()=>{reset({quizData},{invalidDiet:true});const r=await generate(req({userId:"u1"}));assert.equal(r.status,422);assert.equal((await r.json()).plansReady,false);assert.ok(state.data.workoutPlan?.days.length);assert.equal(state.data.dietPlan,undefined);state.invalidDiet=false;const r2=await generate(req({userId:"u1",scope:"diet"}));assert.equal(r2.status,200,await r2.clone().text());assert.equal((await r2.json()).plansReady,true)})
await run("concurrent quiz modification rejects publication",async()=>{reset(existing,{mutateBeforeCommit:true});const r=await generate(req({userId:"u1",scope:"diet"}));assert.equal(r.status,409);assert.equal((await r.json()).code,"PLAN_CHANGED");assert.equal(state.writes.length,0);assert.deepEqual(state.data.dietPlan,oldDiet)})
await run("bad scope rejected without OpenAI",async()=>{reset(existing);assert.equal((await generate(req({userId:"u1",scope:"foo"}))).status,400);assert.equal(state.prompts.length,0);assert.equal(state.writes.length,0)})
const input={userId:"u1",currentWeight:70,targetWeight:72,gender:"masculino",bodyType:"mesomorfo",phase:"bulking",trainingDays:3,age:28,height:170}
await run("goal update rejects invalid model without writing anything",async()=>{reset(existing,{invalidDiet:true});const r=await goal(req(input));assert.equal(r.status,422,await r.clone().text());assert.equal(state.writes.length,0);assert.deepEqual(state.data.dietPlan,oldDiet)})
await run("goal update validates and synchronizes canonical legacy schemas",async()=>{reset(existing);const r=await goal(req(input));assert.equal(r.status,200,await r.clone().text());const j=await r.json();assert.equal(j.success,true);assert.equal(j.goalPlanVersion,1);assert.equal(state.data.dietPlan.meals.length,5);assert.deepEqual(state.data.dietPlan,state.data.plans.dietPlan);assert.deepEqual(state.data.workoutPlan,oldWorkout);assert.equal(state.data.dietPlan.meals[0].foods[0].fat,state.data.dietPlan.meals[0].foods[0].fats);assert.equal(state.data.finalResults.valuesMatch,true);assert.equal(state.data.finalResults.macrosMatch,true)})
await run("goal update rejects concurrent modifications without publication",async()=>{reset(existing,{mutateBeforeCommit:true});const r=await goal(req(input));assert.equal(r.status,409,await r.clone().text());assert.equal(state.writes.length,0);assert.deepEqual(state.data.dietPlan,oldDiet)})

await run("recomposition is a separate mode independent of target weight and deadline", async () => {
  const profile = { ...quizData, goal: ["perder-peso", "ganhar-massa"], bodyType: "ectomorfo", currentWeight: "75", targetWeight: "80" }
  assert.equal(getNutritionGoalMode(profile), "recomposicao")
  assert.equal(getNutritionGoalMode({ goal: ["emagrecer"] }), "perda-de-peso")
  assert.equal(getNutritionGoalMode({ goal: ["ganhar-massa"] }), "ganho-de-massa")
  assert.equal(getNutritionGoalMode({ goal: ["ganhar-peso"] }), "ganho-de-peso")
  assert.equal(getNutritionGoalMode({ ...profile, phase: "cutting" }), "perda-de-peso")
  assert.equal(getNutritionGoalMode({ ...profile, phase: "bulking" }), "ganho-de-massa")
  for (const targetWeight of ["70", "75", "80"]) {
    const details = calculateScientificCaloriesDetails({ ...profile, targetWeight, timeToGoal: "2030-01-01" })
    assert.equal(details.dailyCalorieAdjustment, 0)
    assert.equal(details.finalCalories, details.tdee)
  }
})
await run("regeneration corrects stale recomposition goal only after valid diet", async () => {
  const profile = { ...quizData, goal: ["perder-peso", "ganhar-massa"], currentWeight: "75", targetWeight: "80", calorieGoal: 3897 }
  const expected = calculateScientificCaloriesDetails(profile).finalCalories
  reset({ ...existing, quizData: profile }, { invalidDiet: true })
  const rejected = await generate(req({ userId: "u1", scope: "diet" }))
  assert.equal(rejected.status, 422)
  assert.equal(state.data.quizData.calorieGoal, 3897)
  assert.deepEqual(state.data.dietPlan, oldDiet)
  reset({ ...existing, quizData: profile })
  const accepted = await generate(req({ userId: "u1", scope: "diet" }))
  assert.equal(accepted.status, 200, await accepted.clone().text())
  assert.equal(state.data.quizData.calorieGoal, expected)
  assert.equal(state.data.scientificCalculations.finalCalories, expected)
  assert.equal(state.data.scientificCalculations.quizDataSnapshot.calorieGoal, expected)
  assert.deepEqual(state.data.workoutPlan, oldWorkout)
  assert.match(state.prompts[0], /ESTRATÉGIA NUTRICIONAL DO SISTEMA: recomposicao/)
})
await run("preview defaults to gpt-4o for diet only; production default is unchanged", async () => {
  const oldModel = process.env.FITGOAL_DIET_MODEL
  const oldEnv = process.env.VERCEL_ENV
  try {
    delete process.env.FITGOAL_DIET_MODEL
    process.env.VERCEL_ENV = "preview"
    reset({ quizData })
    assert.equal((await generate(req({ userId: "u1" }))).status, 200)
    assert.deepEqual(state.models.toSorted(), ["gpt-4o", "gpt-4o-mini"])
    process.env.VERCEL_ENV = "production"
    reset({ quizData })
    assert.equal((await generate(req({ userId: "u1" }))).status, 200)
    assert.deepEqual(state.models.toSorted(), ["gpt-4o-mini", "gpt-4o-mini"])
  } finally {
    if (oldModel === undefined) delete process.env.FITGOAL_DIET_MODEL
    else process.env.FITGOAL_DIET_MODEL = oldModel
    if (oldEnv === undefined) delete process.env.VERCEL_ENV
    else process.env.VERCEL_ENV = oldEnv
  }
})
await run("environment model applies to diet only", async () => {
  const oldModel = process.env.FITGOAL_DIET_MODEL
  process.env.FITGOAL_DIET_MODEL = "test-diet-model"
  try {
    reset({ quizData })
    const r = await generate(req({ userId: "u1" }))
    assert.equal(r.status, 200)
    assert.deepEqual(state.models.toSorted(), ["gpt-4o-mini", "test-diet-model"])
  } finally {
    if (oldModel === undefined) delete process.env.FITGOAL_DIET_MODEL
    else process.env.FITGOAL_DIET_MODEL = oldModel
  }
})


const syntheticFood = { name: "Alimento de teste", quantity: "100g", calories: 100, protein: "10g", carbs: "15g", fats: "0g" }
const replacement = {
  type: "food", currentItem: { name: "Original de teste" }, mealContext: "Almoço",
  mealFoods: [{ name: "Original de teste" }], targetMacros: { calories: 100, protein: 10, carbs: 15, fats: 0 },
  userPreferences: {},
}
await run("substitution never fabricates fallback on bad JSON", async () => {
  reset(existing, { adjustmentResponse: "invalid JSON" })
  const r = await substitute(req(replacement))
  assert.equal(r.status, 422)
  assert.equal(state.adjustmentLogs.length, 0)
})
await run("substitution rejects invented placeholders and incompatible numeric energy", async () => {
  reset(existing, { adjustmentResponse: { substitutes: [{ ...syntheticFood, name: "Alimento principal" }, { ...syntheticFood, calories: 400 }] } })
  assert.equal((await substitute(req(replacement))).status, 422)
  assert.equal(state.adjustmentLogs.length, 0)
})
await run("substitution retains user preference context and refuses unclear allergy", async () => {
  reset({ ...existing, quizData: { ...quizData, diet: "vegano", allergyDetails: "alergia-teste" } }, { adjustmentResponse: { substitutes: [syntheticFood] } })
  const denied=await substitute(req(replacement))
  assert.equal(denied.status,422)
  assert.equal(state.prompts.length,0)
  reset({ ...existing, quizData: { ...quizData, diet: "vegano" } }, { adjustmentResponse: { substitutes: [syntheticFood] } })
  const r = await substitute(req(replacement))
  assert.equal(r.status, 200, await r.clone().text())
  assert.deepEqual((await r.json()).substitution.substitutes[0], syntheticFood)
  assert.match(state.prompts[0], /vegano/)
})
await run("meal replacement derives meal totals from foods rather than trusting invented summary", async () => {
  reset(existing, { adjustmentResponse: { meal: { time: "12:00", foods: [syntheticFood], totalCalories: 999 } } })
  const r = await substitute(req({ ...replacement, type: "meal" }))
  assert.equal(r.status, 200, await r.clone().text())
  const { newMeal } = (await r.json()).substitution
  assert.equal(newMeal.totalCalories, syntheticFood.calories)
  assert.equal(newMeal.totalProtein, syntheticFood.protein)
})
// Synthetic values test arithmetic only, not the nutritional composition of real foods.
const equivalentTarget = { calories: 600, protein: 30, carbs: 75, fats: 20 }
const mealSwapRequest = { ...replacement, type: "meal", targetMacros: equivalentTarget }
function mealCandidate(values = equivalentTarget, summary = {}) {
  return { meal: { time: "12:00", foods: [{ name: "Alimento sintético", quantity: "200g", ...values }], ...summary } }
}
await run("meal substitution accepts inclusive 5% boundaries without changing reported nutrients", async () => {
  for (const [direction, multiplier] of [["lower", 0.95], ["upper", 1.05]]) {
    const actual = Object.fromEntries(Object.entries(equivalentTarget).map(([key, value]) => [key, value * multiplier]))
    reset(existing, { adjustmentResponse: mealCandidate(actual) })
    const r = await substitute(req(mealSwapRequest))
    assert.equal(r.status, 200, direction + ": " + await r.clone().text())
    const meal = (await r.json()).substitution.newMeal
    assert.equal(meal.foods[0].calories, actual.calories)
    assert.equal(meal.foods[0].protein, String(actual.protein) + "g")
    assert.equal(meal.foods[0].carbs, String(actual.carbs) + "g")
    assert.equal(meal.foods[0].fats, String(actual.fats) + "g")
    assert.equal(state.prompts.length, 1)
  }
})
await run("meal substitution rejects EACH macro outside tolerance even when the model invents matching totals", async () => {
  for (const key of Object.keys(equivalentTarget)) {
    const actual = { ...equivalentTarget, [key]: equivalentTarget[key] * 1.051 }
    reset(existing, { adjustmentResponse: mealCandidate(actual, {
      totalCalories: 600, totalProtein: "30g", totalCarbs: "75g", totalFats: "20g",
    }) })
    const r = await substitute(req(mealSwapRequest))
    assert.equal(r.status, 422, key + ": " + await r.clone().text())
    assert.equal(state.prompts.length, 2)
    assert.equal(state.adjustmentLogs.length, 0)
    assert.equal(state.writes.length, 0)
  }
})
await run("meal substitution rejects nonzero values for a zero nutrient target", async () => {
  reset(existing, { adjustmentResponse: mealCandidate({ calories: 100, protein: 10, carbs: 15, fats: 0.01 }) })
  const r = await substitute(req({ ...replacement, type: "meal" }))
  assert.equal(r.status, 422)
  assert.equal(state.adjustmentLogs.length, 0)
})
await run("meal substitution retries a rejected meal only once and logs only the equivalent result", async () => {
  reset(existing, { adjustmentResponse: attempt => attempt === 1
    ? mealCandidate({ ...equivalentTarget, protein: 40 })
    : mealCandidate() })
  const r = await substitute(req(mealSwapRequest))
  assert.equal(r.status, 200, await r.clone().text())
  assert.equal(state.prompts.length, 2)
  assert.match(state.prompts[1], /CORREÇÃO/)
  assert.match(state.prompts[1], /protein: soma 40\.000, alvo 30/)
  assert.equal(state.adjustmentLogs.length, 1)
  assert.equal((await r.json()).substitution.newMeal.totalProtein, "30g")
})
await run("diet generation and goal update allow six only at lunch/dinner, reject seven and six snacks", async () => {
  for (const [route, body] of [[generate, { userId: "u1", scope: "diet" }], [goal, input]]) {
    reset(existing, { foodCounts: [3, 5, 6, 4, 6] })
    const accepted = await route(req(body))
    assert.equal(accepted.status, 200, await accepted.clone().text())
    assert.deepEqual(state.data.dietPlan.meals.map(meal => meal.foods.length), [3, 5, 6, 4, 6])
    for (const foodCounts of [[6], [1, 6], [1, 1, 7], [1, 1, 1, 1, 7]]) {
      reset(existing, { foodCounts })
      const rejected = await route(req(body))
      assert.equal(rejected.status, 422, await rejected.clone().text())
      assert.deepEqual(state.data.dietPlan, oldDiet)
    }
  }
})
await run("meal substitution accepts six in lunch but not snack, and rejects seven", async () => {
  for (const [mealContext, count, expected] of [["Almoço", 5, 200], ["Almoço", 6, 200], ["Jantar", 6, 200], ["Lanche da Tarde", 6, 422], ["Almoço", 7, 422], ["Ceia", 3, 422]]) {
    const foods = Array.from({ length: count }, (_, i) => ({ ...syntheticFood, name: "Alimento sintético " + (i + 1) }))
    reset(existing, { adjustmentResponse: { meal: { time: "12:00", foods } } })
    const r = await substitute(req({ ...replacement, mealContext, type: "meal", targetMacros: { calories: 100 * count, protein: 10 * count, carbs: 15 * count, fats: 0 } }))
    assert.equal(r.status, expected)
  }
})
const addition = { foodName: syntheticFood.name, mealContext: "Almoço", mealFoods: [], availableMacros: replacement.targetMacros, userPreferences: {} }
await run("add food rejects malformed accepted model payload rather than reporting success", async () => {
  reset(existing, { adjustmentResponse: { canAdd: "true", food: syntheticFood } })
  assert.equal((await add(req(addition))).status, 422)
  reset(existing, { adjustmentResponse: { canAdd: true, food: { ...syntheticFood, quantity: "qualquer quantidade" } } })
  assert.equal((await add(req(addition))).status, 422)
})
await run("add food validates accepted payload and rejects duplicate food or invalid request auth", async () => {
  reset(existing, { adjustmentResponse: { canAdd: true, food: syntheticFood, success: false } })
  const r = await add(req(addition))
  assert.equal(r.status, 200, await r.clone().text())
  const payload = await r.json()
  assert.equal(payload.success,true)
  assert.equal(payload.canAdd,true)
  assert.deepEqual(payload.food,syntheticFood)
  assert.equal((await add(req({ ...addition, mealFoods: [syntheticFood] }))).status,422)
  assert.equal((await add(req(addition, false))).status,401)
})

// Exact reproduction of the credit UI's arithmetic, with reference foods.
const dinnerCredit = { calories:318, protein:8, carbs:73, fats:1 }
const creditProfile = {...quizData, allergies:"nao", diet:"nao-sigo"}
const actualDinner = [
  {name:"Filé de peixe grelhado",quantity:"151g"},
  {name:"Feijão preto cozido",quantity:"100g"},
  {name:"Cenoura cozida",quantity:"100g"},
  {name:"Brócolis cozido",quantity:"100g"},
  {name:"Azeite de oliva",quantity:"5g"},
]
const riceRequest = {...addition,foodName:"Arroz",mealContext:"Jantar",mealFoods:actualDinner,availableMacros:dinnerCredit}
await run("rice is accepted with beans after removing couscous, within all four credits, without calling the model",async()=>{
  reset({...existing,quizData:creditProfile},{adjustmentResponse:{canAdd:false,reason:"Muito similar ao já adicionado"}})
  const r=await add(req(riceRequest))
  assert.equal(r.status,200,await r.clone().text())
  const result=await r.json()
  assert.equal(result.canAdd,true);assert.equal(result.creditFunded,true)
  const {food}=result
  assert.equal(food.catalogId,"taco-3");assert.equal(food.quantity,"248g")
  const truth=foodFromCatalog(verifiedFoodCatalog.find(f=>f.id==="taco-3"),248)
  for(const k of Object.keys(dinnerCredit)){
    assert.equal(parseFloat(food[k]),truth[k])
    assert.ok(parseFloat(food[k])<=dinnerCredit[k])
  }
  assert.equal(state.prompts.length,0);assert.equal(state.writes.length,0)
})
await run("duplicate rice aliases are denied, distinct rice varieties respect the aggregate rice limit",async()=>{
  reset({...existing,quizData:creditProfile})
  let r=await add(req({...riceRequest,mealFoods:[{name:"Arroz branco cozido",quantity:"100g"}]}))
  assert.equal(r.status,422);assert.match((await r.json()).error,/já está na refeição/)
  r=await add(req({...riceRequest,mealFoods:[{name:"Arroz integral cozido",quantity:"280g"}]}))
  assert.equal(r.status,200);const result=await r.json()
  assert.equal(result.canAdd,true);assert.equal(result.food.quantity,"20g")
  r=await add(req({...riceRequest,mealFoods:[{name:"Arroz integral cozido",quantity:"1 porção"}]}))
  assert.equal((await r.json()).canAdd,false)
  assert.equal(state.prompts.length,0)
})
await run("catalog credit cannot bypass meal role, food count, diet, or credit",async()=>{
  reset({...existing,quizData:creditProfile})
  for(const request of [
    {...riceRequest,mealContext:"Café da Manhã",mealFoods:[]},
    {...riceRequest,mealFoods:[...actualDinner,{name:"Tomate cru"}]},
    {...riceRequest,availableMacros:{...dinnerCredit,carbs:0}},
  ]){
    const r=await add(req(request));assert.equal(r.status,200);assert.equal((await r.json()).canAdd,false)
  }
  assert.equal(state.prompts.length,0)
  reset({...existing,quizData:{...creditProfile,diet:"vegano"}})
  const r=await add(req({...riceRequest,foodName:"Ovo cozido",mealFoods:[]}))
  assert.equal((await r.json()).canAdd,false);assert.equal(state.prompts.length,0)
})
await run("declared restriction rejects catalog rice without consulting AI",async()=>{
  reset({...existing,quizData:{...creditProfile,allergies:"sim",allergyDetails:"arroz"}},{adjustmentResponse:{canAdd:true,food:syntheticFood}})
  const r=await add(req(riceRequest))
  assert.equal((await r.json()).canAdd,false);assert.equal(state.prompts.length,0)
})
await run("noncatalog foods remain eligible, differing foods are not duplicates, and credit overflow is denied",async()=>{
  reset({...existing,quizData:creditProfile},{adjustmentResponse:{canAdd:true,food:syntheticFood}})
  const request={...addition,mealFoods:[{name:"Outro alimento de teste"}]}
  let r=await add(req(request))
  assert.equal((await r.json()).canAdd,true);assert.equal(state.prompts.length,1)
  assert.match(state.prompts[0],/Só rejeite duplicata do MESMO alimento/)
  reset({...existing,quizData:creditProfile},{adjustmentResponse:{canAdd:true,food:syntheticFood}})
  r=await add(req({...request,availableMacros:{...addition.availableMacros,carbs:14}}))
  assert.equal((await r.json()).canAdd,false);assert.equal(state.writes.length,0)
})
await run("no-credit manual recommendations keep their prior separate path",async()=>{
  reset({...existing,quizData:creditProfile},{adjustmentResponse:{canAdd:true,food:syntheticFood}})
  const r=await add(req({...addition,availableMacros:{calories:0,protein:0,carbs:0,fats:0}}))
  const result=await r.json()
  assert.equal(result.canAdd,true);assert.equal(result.creditFunded,false)
  assert.equal(state.prompts.length,1)
})

// Synthetic solver fixtures: compare mathematical sums, not meal prescriptions.
const catalogItem = (row, grams) => foodFromCatalog(verifiedFoodCatalog.find(food => food.row === row), grams)
const sumFoods = foods => Object.fromEntries(["calories","protein","carbs","fats"].map(key => [key, foods.reduce((sum, food) => sum + food[key], 0)]))
const balanceProfile = { ...quizData, diet: "nao-sigo", allergies: "nao" }
const seeded = { meals: [{ name: "Almoço", foods: [catalogItem(3, 100), catalogItem(408, 100), catalogItem(163, 100)] }] }
await run("hybrid solver changes only selected measured catalog portions and preserves input", async () => {
  const original = structuredClone(seeded)
  const target = sumFoods([catalogItem(3, 140), catalogItem(408, 80), catalogItem(163, 70)])
  const result = balanceDietPortions(seeded, ["Almoço"], target, balanceProfile)
  assert.equal(result.status, "balanced")
  assert.ok(result.adjusted > 0)
  assert.deepEqual(seeded, original)
  const foods = result.plan.meals[0].foods
  assert.deepEqual(foods.map(food => food.name), seeded.meals[0].foods.map(food => food.name))
  for (const food of foods) {
    const verified = foodFromCatalog(verifiedFoodCatalog.find(entry => entry.id === food.catalogId), Number(food.quantity.replace("g","")))
    assert.deepEqual(food, verified)
  }
  assert.ok(validateAndCalculateDiet(result.plan, 1, target).isValid)
})
await run("catalog nutrients are recalculated even when AI numbers were different; unknown foods remain unchanged", async () => {
  const unknown = { name: "Item sintético sem referência", quantity: "100g", calories: 100, protein: 10, carbs: 15, fats: 0 }
  const candidate = structuredClone(seeded)
  candidate.meals[0].foods[0].calories = 999
  candidate.meals[0].foods.push(unknown)
  const target = sumFoods([...seeded.meals[0].foods, unknown])
  const result = balanceDietPortions(candidate, ["Almoço"], target, balanceProfile)
  assert.equal(result.status, "reference_only")
  assert.equal(result.plan.meals[0].foods[0].calories, seeded.meals[0].foods[0].calories)
  assert.deepEqual(result.plan.meals[0].foods[3], unknown)
})
await run("infeasible target does not force larger portions or invent values", async () => {
  const candidate = { meals: [{ name: "Almoço", foods: [catalogItem(7, 60)] }] }
  const target = sumFoods([catalogItem(3, 500)])
  const result = balanceDietPortions(candidate, ["Almoço"], target, balanceProfile)
  assert.equal(result.status, "infeasible")
  assert.equal(result.plan.meals[0].foods[0].quantity, "60g")
  assert.ok(!validateAndCalculateDiet(result.plan, 1, target).isValid)
  const excessOats = { meals: [{ name: "Almoço", foods: [{ ...catalogItem(7, 60), quantity: "100g" }] }] }
  assert.match(balanceDietPortions(excessOats, ["Almoço"], target, balanceProfile).errors[0], /fora dos limites/)
})
await run("hybrid skips allergy, unknown diet, unrecognized preparation, ambiguous quantity, and excess foods", async () => {
  const target = sumFoods(seeded.meals[0].foods)
  for (const profile of [{ ...balanceProfile, allergies: "sim" }, { ...balanceProfile, diet: "keto" }]) {
    assert.equal(balanceDietPortions(seeded, ["Almoço"], target, profile).status, "not_applicable")
    assert.equal(referenceFoodPrompt(profile), "")
  }
  const ambiguous = { meals: [{ name: "Almoço", foods: [{ ...catalogItem(3, 100), quantity: "1 porção" }] }] }
  assert.match(balanceDietPortions(ambiguous, ["Almoço"], target, balanceProfile).errors[0], /peso explícito/)
  const different = { meals: [{ name: "Almoço", foods: [{ ...catalogItem(3, 100), name: "Arroz frito" }] }] }
  assert.match(balanceDietPortions(different, ["Almoço"], target, balanceProfile).errors[0], /identificador de referência incompatível/)
  const excess = { meals: [{ name: "Almoço", foods: Array.from({length: 7}, () => catalogItem(3, 100)) }] }
  assert.equal(balanceDietPortions(excess, ["Almoço"], target, balanceProfile).status, "not_applicable")
  assert.match(referenceFoodPrompt(balanceProfile), /Arroz branco tipo 1 cozido/)
  assert.doesNotMatch(referenceFoodPrompt({ ...balanceProfile, diet: "vegano" }), /Peito de frango/)
})

await run("diet route publishes a balanced candidate on first request and preserves workout", async () => {
  const names = getMealCountByGoal(quizData.goal).names
  const proposed = [catalogItem(3, 100), catalogItem(408, 100), catalogItem(163, 100)]
  const desired = sumFoods([catalogItem(3, 190), catalogItem(408, 80), catalogItem(163, 70)])
  // Synthetic arithmetic fillers, exclusively for a mocked route integration test.
  const totals = { calories: 2100, protein: 154, carbs: 214, fats: 70 }
  const candidate = { meals: names.map((name, i) => ({
    name,
    foods: name === "Almoço" ? proposed : [{
      name: "Item sintético de teste " + i, quantity: "100g",
      ...Object.fromEntries(Object.keys(totals).map(key => [key, (totals[key] - desired[key]) / (names.length - 1)])),
    }],
  })) }
  reset({ ...existing, quizData: balanceProfile }, { dietCandidate: candidate })
  const response = await generate(req({ userId: "u1", scope: "diet" }))
  assert.equal(response.status, 200, await response.clone().text())
  assert.equal(state.models.length, 1)
  assert.deepEqual(state.data.workoutPlan, oldWorkout)
  assert.ok(state.data.finalResults.macrosMatch && state.data.finalResults.valuesMatch)
  assert.notDeepEqual(state.data.dietPlan.meals[names.indexOf("Almoço")].foods.map(food => food.quantity), proposed.map(food => food.quantity))
  assert.deepEqual(state.data.dietPlan.meals[names.indexOf("Almoço")].foods.map(food => food.name), proposed.map(food => food.name))
})

await run("expanded references recognize safe aliases and keep unknown preparations fixed", async () => {
  const known = { ...catalogItem(53, 50), name: "PÃO FRANCÊS", quantity: "50,0 gramas" }
  const rice = { ...catalogItem(3, 120), name: "Arroz branco cozido", quantity: "120 g" }
  const raw = { ...catalogItem(3, 100), name: "Arroz branco cru", source: "fixture" }
  delete raw.catalogId
  const unknown = { name: "Item de teste não catalogado", quantity: "100g", calories: 100, protein: 4, carbs: 12, fats: 4 }
  const plan = { meals: [{ name: "Almoço", foods: [known, rice, raw, unknown] }] }
  const target = sumFoods(plan.meals[0].foods)
  const result = balanceDietPortions(plan, ["Almoço"], target, balanceProfile)
  assert.equal(result.status, "reference_only")
  assert.equal(result.matched, 2)
  assert.deepEqual(result.plan.meals[0].foods[2], raw)
  assert.deepEqual(result.plan.meals[0].foods[3], unknown)
  assert.equal(result.plan.meals[0].foods[0].catalogId, "taco-53")
  assert.equal(result.plan.meals[0].foods[1].catalogId, "taco-3")
})

await run("linear solver handles negative bounds and rejects impossible problems", async () => {
  const { solveLinearProgram } = await localImport("linear.mts")
  const result = solveLinearProgram([[1, 1], [-1, 0], [0, -1]], [5, -1, -2], [2, 1])
  assert.ok(result)
  assert.ok(Math.abs(result[0] - 3) < 1e-7 && Math.abs(result[1] - 2) < 1e-7)
  assert.equal(solveLinearProgram([[1], [-1]], [1, -2], [1]), null)
  assert.equal(solveLinearProgram([[-1]], [-1], [1]), null)
})

await run("solver can find feasible combinations beyond the former 50 percent cap", async () => {
  const plan = { meals: [{ name: "Almoço", foods: [catalogItem(129, 100)] }] }
  const target = sumFoods([catalogItem(129, 190)])
  const result = balanceDietPortions(plan, ["Almoço"], target, balanceProfile)
  assert.equal(result.status, "balanced")
  assert.ok(Number.parseInt(result.plan.meals[0].foods[0].quantity) > 150)
  assert.ok(validateAndCalculateDiet(result.plan, 1, target).isValid)
})

await run("five-meal synthetic high-demand fixture preserves unknown foods and all calorie/macro limits", async () => {
  const names = getMealCountByGoal(["perder-peso", "ganhar-massa"]).names
  const seeds = [
    [[53, 55], [488, 100], [182, 100], [448, 180]],
    [[129, 180], [488, 90], [448, 90]],
    [[3, 230], [410, 130], [567, 90], [260, 10], [100, 80], [129, 100]],
    [[179, 100], [7, 35], [448, 180], [557, 15]],
    [[3, 180], [301, 100], [129, 100], [260, 10]],
  ]
  const unknown = { name: "Alimento sintético de teste externo", quantity: "100g", calories: 100, protein: 4, carbs: 12, fats: 4 }
  const plan = { meals: names.map((name, i) => ({ name, foods: [...seeds[i].map(([row, grams]) => catalogItem(row, grams)), ...(i === 1 ? [unknown] : [])] })) }
  const desiredGrams = [[65, 100, 160, 220], [300, 80, 120], [250, 110, 120, 13, 100, 200], [165, 50, 230, 20], [240, 100, 110, 12]]
  const target = sumFoods([...seeds.flatMap((items, i) => items.map(([row], j) => catalogItem(row, desiredGrams[i][j]))), unknown])
  const original = structuredClone(plan)
  const distribution = getMealCountByGoal(["perder-peso", "ganhar-massa"]).distribution
  const result = balanceDietPortions(plan, names, target, balanceProfile, distribution)
  assert.equal(result.status, "balanced")
  assert.deepEqual(plan, original)
  assert.equal(result.plan.meals[1].foods.at(-1).name, unknown.name)
  assert.deepEqual(result.plan.meals[1].foods.at(-1), unknown)
  assert.deepEqual(result.plan.meals.map(m => m.foods.length), plan.meals.map(m => m.foods.length))
  const validation = validateAndCalculateDiet(result.plan, names.length, target)
  assert.ok(validation.isValid, validation.errors.join("; "))
  for (const k of ["calories", "protein", "carbs", "fats"]) assert.ok(withinNutritionTarget(validation.totals[k], target[k]))
})

await run("catalog bread and oats remain limited in the same meal", async () => {
  for (const foods of [[catalogItem(53, 40), catalogItem(52, 40)], [catalogItem(7, 35), catalogItem(7, 35)]]) {
    const plan = { meals: [{ name: "Almoço", foods }] }
    assert.match(balanceDietPortions(plan, ["Almoço"], sumFoods(foods), balanceProfile).errors[0], /acima do limite/)
  }
})

await run("catalog IDs and explicit gram weights recognize AI items without changing unknown foods", async () => {
  const rice = { ...catalogItem(3, 150), name: "taco-3", quantity: "1 porção (150 g)" }
  const bread = { ...catalogItem(53, 50), quantity: "50g (1 unidade)" }
  const egg = { ...catalogItem(488, 100), name: "Ovo de galinha cozido", quantity: "2 unidades (100g)" }
  const unknown = { name: "Item de teste fora da tabela", quantity: "100g", calories: 100, protein: 4, carbs: 12, fats: 4 }
  const plan = { meals: [{ name: "Almoço", foods: [rice, bread, egg, unknown] }] }
  const target = sumFoods(plan.meals[0].foods)
  const result = balanceDietPortions(plan, ["Almoço"], target, balanceProfile)
  assert.equal(result.status, "reference_only")
  assert.equal(result.matched, 3)
  assert.deepEqual(result.diagnostics.referenceIds, ["taco-3", "taco-53", "taco-488"])
  assert.equal(result.diagnostics.unmatched[0].reason, "unknown")
  assert.equal(result.plan.meals[0].foods[0].name, catalogItem(3, 150).name)
  assert.deepEqual(result.plan.meals[0].foods[3], unknown)
  assert.match(referenceFoodPrompt(balanceProfile), /taco-3 \| Arroz branco tipo 1 cozido/)
})

await run("diet route accepts a four-percent difference and persists actual totals without rewriting them", async () => {
  const names = getMealCountByGoal(quizData.goal).names
  const totals = { calories: 2100, protein: 154, carbs: 214, fats: 70 }
  const candidate = { meals: names.map(name => ({
    name, foods: [{ name: "Item sintético de teste", quantity: "100g",
      ...Object.fromEntries(Object.keys(totals).map(key => [key, totals[key] * 1.04 / names.length])) }],
  })) }
  reset({ ...existing, quizData: balanceProfile }, { dietCandidate: candidate })
  const response = await generate(req({ userId: "u1", scope: "diet" }))
  assert.equal(response.status, 200, await response.clone().text())
  assert.equal(state.models.length, 1)
  assert.ok(state.data.finalResults.macrosMatch && state.data.finalResults.valuesMatch)
  assert.equal(state.data.finalResults.actualMacros.calories, 2184)
  assert.equal(state.data.finalResults.scientificTarget, 2100)
  assert.deepEqual(state.data.workoutPlan, oldWorkout)
  assert.match(state.prompts[0], /±5%/)
})

await run("reproduces the live QA target and balances a synthetic five-meal selection of identified foods", async () => {
  // Numerical regression fixture only, not a real dietary prescription.
  const names = getMealCountByGoal(["perder-peso", "ganhar-massa"]).names
  const seeds = [
    [[53, 55], [488, 100], [182, 150], [448, 180]],
    [[129, 180], [488, 60], [448, 90]],
    [[3, 230], [410, 100], [567, 120], [260, 15], [100, 80], [129, 100]],
    [[179, 160], [7, 50], [448, 180], [557, 20]],
    [[3, 250], [301, 80], [129, 150], [260, 15]],
  ]
  const plan = { meals: names.map((name, i) => ({
    name, foods: seeds[i].map(([row, grams]) => ({ ...catalogItem(row, grams), name: `taco-${row}` })),
  })) }
  const target = { calories: 3111, protein: 165, carbs: 410, fats: 90 }
  const result = balanceDietPortions(plan, names, target, balanceProfile, getMealCountByGoal(["perder-peso","ganhar-massa"]).distribution)
  assert.equal(result.status, "balanced", JSON.stringify(result))
  assert.equal(result.matched, 21)
  assert.ok(validateAndCalculateDiet(result.plan, names.length, target).isValid)
  assert.ok(result.plan.meals.every(meal => meal.foods.length <= getMealFoodLimit(meal.name) && !mealCompositionErrors(meal).length))
  assert.ok(result.plan.meals.every(meal => meal.foods.every(food => !/^taco-/.test(food.name))))
})

await run("practical rice limit is enforced even when original numerical totals match", async () => {
  const plan = { meals: [{ name: "Almoço", foods: [catalogItem(3, 400)] }] }
  const target = sumFoods(plan.meals[0].foods)
  const result = balanceDietPortions(plan, ["Almoço"], target, balanceProfile)
  assert.equal(result.status, "infeasible")
  assert.ok(result.errors.some(e => e.includes("300g")))
  // Reference math is still valid for historical read-only plans.
  assert.ok(validateAndCalculateDiet(plan, 1, target).isValid)
  // Solver may correct an oversized seed while maintaining approved totals.
  const corrected = balanceDietPortions(plan, ["Almoço"], sumFoods([catalogItem(3, 230)]), balanceProfile)
  assert.equal(corrected.status, "balanced", JSON.stringify(corrected))
  assert.ok(!mealCompositionErrors(corrected.plan.meals[0]).length)
})
await run("solver counts catalog and uncatalogued rice together without altering external foods", async () => {
  const external = { ...catalogItem(1, 100), name: "Arroz parboilizado cozido" }
  delete external.catalogId
  const plan = { meals: [{ name: "Jantar", foods: [catalogItem(3, 150), external] }] }
  const target = sumFoods([catalogItem(3, 240), external])
  const result = balanceDietPortions(plan, ["Jantar"], target, balanceProfile)
  assert.equal(result.status, "infeasible")
  assert.deepEqual(result.plan.meals[0].foods[1], external)
})
await run("generation and goal update reject oversized external rice even when daily targets match", async () => {
  const makeCandidate = grams => ({ names, totals }) => {
    const rice = { ...catalogItem(3, grams), name: "Arroz parboilizado cozido" }
    delete rice.catalogId
    const candidate = { meals: names.map((name, i) => ({
      name,
      foods: i === 2 ? [rice] : [{ name: "Item sintético " + i, quantity: "100g",
        ...Object.fromEntries(Object.keys(totals).map(k => [k, (totals[k] - rice[k]) / (names.length - 1)])) }],
    })) }
    assert.ok(validateAndCalculateDiet(structuredClone(candidate), names.length, totals).isValid)
    return candidate
  }
  for (const [route, body] of [[generate, { userId: "u1", scope: "diet" }], [goal, input]]) {
    reset(existing, { dietCandidate: makeCandidate(400) })
    const rejected = await route(req(body))
    assert.equal(rejected.status, 422)
    assert.match(JSON.stringify(await rejected.json()), /300g/)
    assert.deepEqual(state.data.dietPlan, oldDiet)
    assert.match(state.prompts[0], /300g/)
    reset(existing, { dietCandidate: makeCandidate(300) })
    const accepted = await route(req(body))
    assert.equal(accepted.status, 200, await accepted.clone().text())
    assert.equal(state.data.dietPlan.meals[2].foods[0].quantity, "300g")
  }
})

await run("workout creation saves six principal exercises plus optional core and treadmill; no treadmill without equipment",async()=>{
  const exercise=(name,sets=3,reps="8-12")=>({name,sets,reps,rest:"60s",description:"Teste"})
  const workoutCandidate={days:Array.from({length:3},(_,i)=>({day:"Dia "+(i+1),title:"Treino",focus:"Grupo",duration:"30 minutos",
    exercises:[...Array.from({length:6},(_,j)=>exercise("Exercício "+j)),exercise("Prancha",2,"20 segundos"),exercise("Esteira",1,"5 min")]}))}
  reset({quizData:{...quizData,equipment:["gym"]}},{workoutCandidate})
  const approved=await generate(req({userId:"u1",scope:"workout"}))
  assert.equal(approved.status,200,await approved.clone().text())
  assert.equal(state.data.workoutPlan.days[0].exercises.length,8)
  assert.match(state.prompts[0],/exercícios PRINCIPAIS/)
  reset({...existing,quizData:{...quizData,equipment:["bodyweight"]}},{workoutCandidate})
  const blocked=await generate(req({userId:"u1",scope:"workout"}))
  assert.equal(blocked.status,422)
  assert.deepEqual(state.data.workoutPlan,oldWorkout)
})

await run("chicken allergy keeps the reference catalog and permits a verified five-meal candidate", async () => {
  // Synthetic route regression, not a dietary prescription.
  const profile={...balanceProfile,goal:["perder-peso","ganhar-massa"],currentWeight:"75",targetWeight:"80",allergies:"sim",allergyDetails:"frango"}
  const names=getMealCountByGoal(profile.goal).names
  const seeds=[
    [[533,120],[488,100],[182,150],[448,180]],
    [[129,180],[488,60],[448,90]],
    [[3,230],[301,140],[567,120],[260,15],[100,80],[129,100]],
    [[179,160],[7,50],[448,180],[557,20]],
    [[3,250],[377,80],[129,150],[260,15]],
  ]
  const candidate={meals:names.map((name,i)=>({ name, foods:seeds[i].map(([row,grams])=>catalogItem(row,grams)), alternatives:[{name:"Caldo de galinha"}]}))}
  const {allowedFoodsForProfile,foodRestrictionProfile,restrictedDietErrors}=await localImport("catalog.mts")
  assert.equal(foodRestrictionProfile(profile).unresolved.length,0)
  const catalog=allowedFoodsForProfile(profile)
  assert.ok(catalog.length>0)
  assert.ok(catalog.some(food=>food.category==="fish"))
  assert.ok(!catalog.some(food=>food.category==="chicken"||food.category==="mixed"))
  const target={calories:3111,protein:165,carbs:410,fats:90}
  const result=balanceDietPortions(candidate,names,target,profile,getMealCountByGoal(profile.goal).distribution)
  assert.equal(result.status,"balanced",JSON.stringify(result))
  assert.equal(restrictedDietErrors(result.plan,profile).length,0)
  assert.ok(validateAndCalculateDiet(result.plan,names.length,target).isValid)
  const selection={meals:names.map((name,i)=>({name,foods:seeds[i].map(([row,grams])=>({id:"taco-"+row,grams}))}))}
  reset({...existing,quizData:profile},{dietCandidate:selection})
  const response=await generate(req({userId:"u1",scope:"diet"}))
  assert.equal(response.status,200,await response.clone().text())
  assert.ok(state.data.dietPlan.meals.every(meal=>meal.alternatives.length===0))
  assert.ok(state.data.dietPlan.meals.flatMap(meal=>meal.foods).every(food=>catalog.some(entry=>entry.id===food.catalogId)))
  assert.match(state.data.dietPlan.generalNotes,/contaminação cruzada/)
  assert.doesNotMatch(state.prompts[0],/taco-410 \| Peito de frango/)
  assert.equal(state.formats[0].type,"json_schema")
  const ids=state.formats[0].json_schema.schema.properties.meals.items.properties.foods.items.properties.id.enum
  assert.ok(ids.includes("taco-301"))
  assert.ok(!ids.includes("taco-410"))
  assert.deepEqual(state.data.workoutPlan,oldWorkout)
  // Reject conflicting names, restricted IDs, guessed nutrients, invalid amounts.
  for(const invalid of [
    {...selection.meals[0].foods[0],id:"taco-410"},
    {...selection.meals[0].foods[0],name:"Frango"},
    {...selection.meals[0].foods[0],calories:0},
    {...selection.meals[0].foods[0],grams:9999},
  ]){
    const bad=structuredClone(selection)
    bad.meals[0].foods[0]=invalid
    assert.throws(()=>materializeRestrictedDietSelection(bad,profile,names,{}))
    reset({...existing,quizData:profile},{dietCandidate:bad})
    const rejected=await generate(req({userId:"u1",scope:"diet"}))
    assert.equal(rejected.status,422)
    assert.match((await rejected.json()).dietFailureMessage,/restrições/)
    assert.deepEqual(state.data.dietPlan,oldDiet)
    assert.deepEqual(state.data.workoutPlan,oldWorkout)
  }
})

await run("vegan catalog is mandatory, includes verified plant choices and rejects animal entries",async()=>{
  const {allowedFoodsForProfile}=await localImport("catalog.mts")
  const profile={...balanceProfile,diet:"vegano"}
  const catalog=allowedFoodsForProfile(profile)
  assert.ok(catalog.length>0)
  assert.ok(catalog.every(f=>f.category==="plant"))
  assert.ok(catalog.some(f=>f.row===584))
  assert.ok(!allowedFoodsForProfile({...profile,allergyDetails:"soja"}).some(f=>[582,584].includes(f.row)))
  const names=getMealCountByGoal(profile.goal).names
  // Fixture for identity/normalization and numeric arithmetic only, not a prescription.
  const rows=[7,182,584,179,561]
  const selection={meals:names.map((name,i)=>({name,foods:[{id:"taco-"+rows[i],grams:30}]}))}
  const normalized=materializeRestrictedDietSelection(selection,profile,names,{})
  assert.ok(normalized.meals.flatMap(m=>m.foods).every(f=>catalog.some(c=>c.id===f.catalogId)))
  const target=sumFoods(normalized.meals.flatMap(m=>m.foods))
  assert.equal(validateAndCalculateDiet(normalized,names.length,target).isValid,true)
  const bad=structuredClone(selection)
  bad.meals[0].foods[0].id="taco-410"
  reset({...existing,quizData:profile},{dietCandidate:bad})
  const denied=await generate(req({userId:"u1",scope:"diet"}))
  assert.equal(denied.status,422)
  assert.equal(state.formats[0].type,"json_schema")
  const ids=state.formats[0].json_schema.schema.properties.meals.items.properties.foods.items.properties.id.enum
  assert.ok(ids.includes("taco-584"))
  assert.ok(!ids.includes("taco-410")&&!ids.includes("taco-448")&&!ids.includes("taco-488"))
  assert.deepEqual(state.data.dietPlan,oldDiet)
  assert.deepEqual(state.data.workoutPlan,oldWorkout)
})

await run("ordinary diet retries malformed gram references in catalog ID-only format",async()=>{
  const profile={...balanceProfile,goal:["perder-peso","ganhar-massa"],currentWeight:"75",targetWeight:"80"}
  const names=getMealCountByGoal(profile.goal).names
  const seeds=[
    [[533,120],[488,100],[182,150],[448,180]],
    [[129,180],[488,60],[448,90]],
    [[3,230],[301,140],[567,120],[260,15],[100,80],[129,100]],
    [[179,160],[7,50],[448,180],[557,20]],
    [[3,250],[377,80],[129,150],[260,15]],
  ]
  const good={meals:names.map((name,i)=>({name,foods:seeds[i].map(([row,grams])=>({id:"taco-"+row,grams}))}))}
  reset({...existing,quizData:profile},{dietCandidate:()=>state.formats.length===1
    ? {meals:names.map(name=>({name,foods:[{...catalogItem(7,30),quantity:"1 colher"}]}))}
    : good})
  const response=await generate(req({userId:"u1",scope:"diet"}))
  assert.equal(response.status,200,await response.clone().text())
  assert.deepEqual(state.formats.map(f=>f.type),["json_object","json_schema"])
  assert.ok(state.data.dietPlan.meals.flatMap(m=>m.foods).every(f=>f.catalogId))
  assert.deepEqual(state.data.workoutPlan,oldWorkout)
})

await run("restriction screen handles chicken derivatives, multiple structured restrictions, and ambiguous input", async()=>{
  const {allowedFoodsForProfile,foodRestrictionProfile,restrictedDietErrors}=await localImport("catalog.mts")
  const profile={...balanceProfile,allergies:"sim",allergyDetails:"Alergia/restrição a frango e derivados"}
  assert.equal(foodRestrictionProfile(profile).unresolved.length,0)
  assert.equal(allowedFoodsForProfile(profile).some(food=>food.category==="chicken"),false)
  const more={...profile,foodRestrictions:["leite e derivados","ovos"]}
  assert.equal(foodRestrictionProfile(more).unresolved.length,0)
  assert.ok(!allowedFoodsForProfile(more).some(food=>["chicken","egg","dairy","mixed"].includes(food.category)))
  assert.ok(restrictedDietErrors({meals:[{foods:[{name:"Caldo de galinha",quantity:"100g"}]}]},profile).length)
  const counterfeit={...catalogItem(410,100),name:"Filé de merluza assado"}
  assert.ok(restrictedDietErrors({meals:[{foods:[counterfeit]}]},profile).length)
  for(const quiz of [{...balanceProfile,allergies:"sim"},{...balanceProfile,allergyDetails:"substância indefinida"}]){
    assert.ok(foodRestrictionProfile(quiz).unresolved.length)
    reset({...existing,quizData:quiz})
    const r=await generate(req({userId:"u1",scope:"diet"}))
    assert.equal(r.status,422)
    assert.equal(state.models.length,0)
    assert.deepEqual(state.data.dietPlan,oldDiet)
  }
})

await run("a manual addition cannot bypass the chicken allergy even when AI would approve",async()=>{
  const profile={...creditProfile,allergies:"sim",allergyDetails:"frango"}
  reset({...existing,quizData:profile},{adjustmentResponse:{canAdd:true,food:catalogItem(410,100)}})
  for(const foodName of ["Frango","Caldo de galinha","Salsicha de frango"]){
    const r=await add(req({...riceRequest,foodName,mealFoods:[]}))
    assert.equal((await r.json()).canAdd,false)
  }
  assert.equal(state.prompts.length,0)
  const r=await add(req({...riceRequest,mealFoods:[]}))
  assert.equal((await r.json()).canAdd,true)
  assert.equal(state.prompts.length,0)
})

await run("four requests across two pairs 24s apart run exactly one model batch per UID",async()=>{
  reset({quizData})
  let release; state.modelGate=new Promise(resolve=>{release=resolve})
  const originalNow=Date.now; const base=originalNow(); let elapsed=0
  Date.now=()=>base+elapsed
  const first=generate(req({userId:"u1",scope:"both",autoInitial:true}))
  try {
    for(let i=0;state.prompts.length<2&&i<200;i++) await new Promise(resolve=>setImmediate(resolve))
    assert.equal(state.prompts.length,2)
    elapsed=36
    const second=await generate(req({userId:"u1",scope:"both",autoInitial:true}))
    assert.equal(second.status,409)
    assert.equal((await second.json()).code,"GENERATION_IN_PROGRESS")
    elapsed=24000
    const third=await generate(req({userId:"u1",scope:"both",autoInitial:true}))
    elapsed+=42
    const fourth=await generate(req({userId:"u1",scope:"workout",forceRegenerate:true}))
    for(const response of [third,fourth]) {
      assert.equal(response.status,409)
      assert.equal((await response.json()).code,"GENERATION_IN_PROGRESS")
    }
    assert.equal(state.prompts.length,2); assert.equal(state.writes.length,0)
    release()
    assert.equal((await first).status,200)
    assert.equal(state.writes.length,1)
    assert.equal(state.locks.get("u1").owner,null)
    const late=await generate(req({userId:"u1",scope:"both",autoInitial:true}))
    assert.equal(late.status,200)
    assert.equal((await late.json()).alreadyChecked,true)
    assert.equal(state.prompts.length,2)
  } finally { release(); await first; Date.now=originalNow }
})
await run("partial 422 and provider failure release only the owned generation lease",async()=>{
  reset({quizData},{invalidDiet:true})
  const partial=await generate(req({userId:"u1",scope:"both"}))
  assert.equal(partial.status,422); assert.ok(state.data.workoutPlan)
  assert.equal(state.locks.get("u1").owner,null)
  const attempts=state.prompts.length
  const late=await generate(req({userId:"u1",scope:"both",autoInitial:true}))
  assert.equal(late.status,200); assert.equal((await late.json()).alreadyChecked,true)
  assert.equal(state.prompts.length,attempts)
  state.invalidDiet=false
  const retry=await generate(req({userId:"u1",scope:"diet",forceRegenerate:true}))
  assert.equal(retry.status,200); assert.equal(state.locks.get("u1").owner,null)
  reset({quizData},{throwModel:true})
  assert.equal((await generate(req({userId:"u1",scope:"diet"}))).status,422)
  assert.equal(state.locks.get("u1").owner,null)
})
await run("lease stolen or expired during generation cannot publish or clear successor",async()=>{
  reset({quizData})
  let release;state.modelGate=new Promise(resolve=>{release=resolve})
  const generation=generate(req({userId:"u1",scope:"workout"}))
  try {
    for(let i=0;state.prompts.length<1&&i<200;i++)await new Promise(resolve=>setImmediate(resolve))
    assert.equal(state.prompts.length,1)
    const successor={owner:"new-attempt",scope:"diet",expiresAt:Date.now()+60_000}
    state.locks.set("u1",successor)
    release()
    const result=await generation
    assert.equal(result.status,409)
    assert.equal((await result.json()).code,"PLAN_CHANGED")
    assert.deepEqual(state.locks.get("u1"),successor)
    assert.equal(state.writes.length,0)
  } finally {release();await generation}
})
await run("request cancellation releases lease and never publishes stale plans",async()=>{
  reset({quizData})
  const cancelled=new AbortController();cancelled.abort()
  const before=await generate(req({userId:"u1",scope:"workout"},true,cancelled.signal))
  assert.equal(before.status,500);assert.equal(state.prompts.length,0);assert.equal(state.locks.has("u1"),false)
  const controller=new AbortController()
  let release;state.modelGate=new Promise(resolve=>{release=resolve})
  const active=generate(req({userId:"u1",scope:"workout"},true,controller.signal))
  try {
    for(let i=0;state.prompts.length<1&&i<200;i++)await new Promise(resolve=>setImmediate(resolve))
    assert.equal(state.prompts.length,1)
    controller.abort();release()
    assert.equal((await active).status,500)
    assert.equal(state.writes.length,0)
    assert.equal(state.locks.get("u1").owner,null)
  } finally {release(); await active}
})

// Hal uses the same model/validation/transaction route as regular generation,
// with a separately prepared, one-use server confirmation and immutable inputs.
const halUser = (time="15-30") => {
  const q={...quizData,workoutTime:time,trainingDays:"3",trainingDaysPerWeek:3,trainingWeekdays:[0,2,6],equipment:["gym"],experience:"intermediario",foodPreferences:{fruits:["banana"]},keepFixture:{source:"quiz"}}
  const workout={days:Array.from({length:3},(_,i)=>({day:"Dia "+(i+1),title:"Treino",focus:"Grupo",duration:time,exercises:Array.from({length:6},(_,j)=>({name:"Exercício "+j,sets:3,reps:"8-12",rest:"60s",description:"Teste"}))}))}
  const keys=workoutDayOptions(workout.days).map(d=>d.key)
  return {subscriptionStatus:"active",subscriptionExpiresAt:"2099-01-01T00:00:00Z",plan:"trial",quizData:q,dietPlan:oldDiet,workoutPlan:workout,plans:{dietPlan:oldDiet,workoutPlan:workout},workoutWeekV1:{version:1,slots:[keys[1],null,keys[0],null,null,null,keys[2]]},scientificCalculations:{finalCalories:2100},finalResults:{actualMacros:{protein:130}},manualDietAdjustments:{addedFoods:[{name:"fixture"}],removedFoods:[]},loadProgressEnabled:true,loadProgressFixture:{history:[{kg:20}]}}
}
const halReq=(body,token="test-user")=>new Request("https://example.invalid/api/hal/workout-time",{method:"POST",headers:token?{authorization:"Bearer "+token}:{},body:JSON.stringify(body)})
const confirmHal=(challenge,extra={})=>req({userId:"u1",scope:"workout",halWorkoutTimeChange:challenge,...extra})
async function challenge(option) {
  const res=await prepareHal(halReq({option}))
  assert.equal(res.status,200,await res.clone().text())
  const {confirmation}=await res.json()
  return {option,confirmation}
}
await run("Hal prepares only for authenticated, verified active account and exact canonical option",async()=>{
  reset(halUser())
  assert.equal((await prepareHal(halReq({option:"30-45"},""))).status,401)
  assert.equal((await prepareHal(halReq({option:"30-45"},"test-unverified"))).status,403)
  for(const bad of [{option:"45min"},{option:"30-45",userId:"u2"},{option:"30-45",quizData:{goal:"other"}}])assert.equal((await prepareHal(halReq(bad))).status,400)
  assert.equal((await prepareHal(halReq({option:"15-30"}))).status,409)
  assert.equal(state.prompts.length,0);assert.equal(state.writes.length,0);assert.equal(state.halChanges.size,0)
  for(const overrides of [{subscriptionStatus:"expired"},{subscriptionExpiresAt:"2001-01-01"},{blocked:true},{workoutPlan:null,plans:{}},{quizData:{}}]){
    reset({...halUser(),...overrides});const res=await prepareHal(halReq({option:"30-45"}));assert.ok([403,409].includes(res.status));assert.equal(state.prompts.length,0)
  }
  const q=halUser();q.quizData.trainingDaysPerWeek=5;reset(q);assert.equal((await prepareHal(halReq({option:"30-45"}))).status,409)
})
await run("Hal cancel invalidates prepared token without generating or changing profile",async()=>{
  const original=halUser();reset(original)
  const token=await challenge("30-45")
  assert.equal(state.writes.length,0);assert.deepEqual(state.data,original)
  assert.equal((await prepareHal(halReq({cancelConfirmation:token.confirmation}))).status,200)
  assert.equal((await generate(confirmHal(token))).status,409)
  assert.equal(state.prompts.length,0);assert.deepEqual(state.data,original)
})
await run("Hal rejects forged, expired, stale, wrong scope, unverified and profile-overriding confirmations",async()=>{
  const original=halUser();reset(original)
  const token=await challenge("30-45")
  for(const extras of [{scope:"both"},{scope:"diet"},{quizData:{goal:["perder-peso"]}},{autoInitial:true},{userId:"u2"}])assert.equal((await generate(confirmHal(token,extras))).status,extras.userId?403:400)
  assert.equal((await generate(new Request("https://example.invalid/api/generate-plans-on-demand",{method:"POST",headers:{authorization:"Bearer test-unverified"},body:JSON.stringify({userId:"u1",scope:"workout",halWorkoutTimeChange:token})}))).status,403)
  assert.equal((await generate(confirmHal({...token,option:"45-60"}))).status,409)
  assert.equal((await generate(confirmHal({...token,confirmation:"b".repeat(32)}))).status,409)
  state.halChanges.get("u1").expiresAt=Date.now()-1
  assert.equal((await generate(confirmHal(token))).status,409)
  reset(original);const valid=await challenge("30-45")
  state.data.quizData.targetWeight="80"
  assert.equal((await generate(confirmHal(valid))).status,409)
  assert.equal(state.prompts.length,0);assert.equal(state.writes.length,0)
})
for(const [option,count] of Object.entries({"15-30":6,"30-45":6,"45-60":7,"60+":8}))await run("Hal confirms "+option+" and publishes only new workout + one quiz field",async()=>{
  const original=halUser(option==="15-30"?"30-45":"15-30")
  const generated=structuredClone(original.workoutPlan)
  generated.days.forEach(day=>{day.duration=option;while(day.exercises.length<count){const n=day.exercises.length;day.exercises.push({...day.exercises[0],name:"Exercício "+n})}})
  reset(original,{workoutCandidate:generated})
  const token=await challenge(option)
  assert.deepEqual(state.data,original);assert.equal(state.prompts.length,0)
  const res=await generate(confirmHal(token));const out=await res.json()
  assert.equal(res.status,200,JSON.stringify(out));assert.deepEqual(out.plansStatus,{diet:"not_requested",workout:"saved"})
  assert.equal(state.prompts.length,1);assert.match(state.prompts[0],new RegExp("Tempo disponível: "+option.replace("+","\\+")))
  assert.deepEqual(state.data.quizData,{...original.quizData,workoutTime:option})
  const persisted=structuredClone(generated);persisted.days.forEach(d=>d.exercises.forEach(e=>e.sets=String(e.sets)))
  assert.deepEqual(state.data.workoutPlan,persisted);assert.deepEqual(state.data.plans.workoutPlan,persisted)
  for(const key of ["dietPlan","scientificCalculations","finalResults","manualDietAdjustments","workoutWeekV1","loadProgressEnabled","loadProgressFixture","subscriptionStatus"])assert.deepEqual(state.data[key],original[key],key)
  assert.deepEqual(state.data.plans.dietPlan,original.plans.dietPlan)
  assert.equal(state.writes.length,1);assert.equal(state.writes[0].quizData.workoutTime,option)
  assert.equal((await generate(confirmHal(token))).status,409);assert.equal(state.prompts.length,1)
  assert.equal((await prepareHal(halReq({option:original.quizData.workoutTime}))).status,429)
})
await run("Hal invalid new workout preserves existing plan and quiz; attempt is consumed and cannot replay",async()=>{
  const original=halUser();reset(original,{invalidWorkout:true})
  const token=await challenge("30-45");const res=await generate(confirmHal(token))
  assert.equal(res.status,422);assert.deepEqual(state.data.quizData,original.quizData);assert.deepEqual(state.data.workoutPlan,original.workoutPlan)
  assert.deepEqual(state.data.dietPlan,original.dietPlan);assert.deepEqual(state.data.workoutWeekV1,original.workoutWeekV1)
  assert.ok(state.prompts.length>0);const count=state.prompts.length
  assert.equal((await generate(confirmHal(token))).status,409);assert.equal(state.prompts.length,count)
})
await run("Hal concurrent submit is fenced by shared generation lease and publishes once",async()=>{
  const original=halUser();reset(original)
  const token=await challenge("30-45")
  let release;state.modelGate=new Promise(resolve=>{release=resolve})
  const first=generate(confirmHal(token))
  for(let i=0;i<100&&!state.prompts.length;i++)await new Promise(r=>setTimeout(r,1))
  assert.equal(state.prompts.length,1)
  const duplicate=await generate(confirmHal(token));assert.equal(duplicate.status,409);assert.equal((await duplicate.json()).code,"GENERATION_IN_PROGRESS")
  release();assert.equal((await first).status,200);assert.equal(state.writes.length,1);assert.equal(state.prompts.length,1)
})
await run("Hal concurrent profile edit during generation fences publication",async()=>{
  const original=halUser();reset(original)
  const token=await challenge("30-45")
  let release;state.modelGate=new Promise(resolve=>{release=resolve})
  const first=generate(confirmHal(token))
  for(let i=0;i<100&&!state.prompts.length;i++)await new Promise(r=>setTimeout(r,1))
  state.data.quizData.targetWeight="80";release()
  assert.equal((await first).status,409);assert.equal(state.data.quizData.workoutTime,original.quizData.workoutTime)
  assert.deepEqual(state.data.workoutPlan,original.workoutPlan);assert.equal(state.writes.length,0)
})
await run("Hal access revoked between preparation and publication prevents workout/quiz changes",async()=>{
  const original=halUser();reset(original)
  const token=await challenge("30-45")
  let release;state.modelGate=new Promise(resolve=>{release=resolve})
  const first=generate(confirmHal(token))
  for(let i=0;i<100&&!state.prompts.length;i++)await new Promise(r=>setTimeout(r,1))
  state.data.subscriptionStatus="expired";release()
  assert.equal((await first).status,403)
  assert.deepEqual(state.data.quizData,original.quizData);assert.deepEqual(state.data.workoutPlan,original.workoutPlan);assert.equal(state.writes.length,0)
})
await run("Hal prepared confirmation is isolated by authenticated UID even if another active account has identical quiz",async()=>{
  const users=new Map([["first",halUser()],["second",halUser()]])
  const changes=new Map();const mockDb={collection:name=>({doc:uid=>({name,uid})}),runTransaction:async fn=>fn({
    get:async ref=>({data:()=>structuredClone(ref.name==="users"?users.get(ref.uid):changes.get(ref.uid))}),
    set:(ref,value)=>changes.set(ref.uid,structuredClone(value)),
  })}
  const now=Date.now()
  const first=await prepareHalWorkoutTime(mockDb,"first","30-45",()=>now)
  await assert.rejects(consumeHalWorkoutTime(mockDb,"second",first,()=>now),e=>e.status===409)
  await cancelHalWorkoutTime(mockDb,"second",first.confirmation)
  assert.equal(changes.has("second"),false)
  const read=await consumeHalWorkoutTime(mockDb,"first",first,()=>now)
  assert.equal(read.data().quizData.workoutTime,"15-30")
  await assert.rejects(consumeHalWorkoutTime(mockDb,"first",first,()=>now),e=>e.status===409)
})
