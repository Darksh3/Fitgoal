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
await copy("lib/plan-optimization-rules.ts", "rules.mts")
await copy("lib/calorieCalculator.ts", "calorie-calculator.mts")
await copy("tests/fixtures/fitgoal-route-mocks.mjs", "mocks.mts")
await transform("lib/require-user.ts", "auth.mts", [["@/lib/firebaseAdmin", "./mocks.mts"]])
const commonImports = [
  ['from "openai"', 'from "./mocks.mts"'],
  ["@/lib/require-user", "./auth.mts"],
  ["@/lib/firebaseAdmin", "./mocks.mts"],
  ["@/lib/plan-optimization-rules", "./rules.mts"],
]
await transform("app/api/generate-plans-on-demand/route.ts", "generate.mts", [
  ...commonImports, ["@/lib/calorieCalculator", "./calorie-calculator.mts"],
])
await transform("app/api/update-goal-plan/route.ts", "goal.mts", [
  ...commonImports, ['from "next/server"', 'from "./mocks.mts"'],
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
await transform("app/api/add-food-to-meal/route.ts", "add.mts", adjustmentImports)
const localImport = name => import(pathToFileURL(join(temp, name)).href)
const { POST: generate } = await localImport("generate.mts")
const { POST: goal } = await localImport("goal.mts")
const { POST: substitute } = await localImport("substitute.mts")
const { POST: add } = await localImport("add.mts")
const { state, reset } = await localImport("mocks.mts")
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
await run("only diet leaves workout and its mirror untouched",async()=>{reset(existing);const r=await generate(req({userId:"u1",scope:"diet"}));assert.equal(r.status,200,await r.clone().text());assert.equal((await r.json()).plansStatus.workout,"not_requested");assert.equal(state.prompts.length,1);assert.deepEqual(state.data.workoutPlan,oldWorkout);assert.deepEqual(state.data.plans.workoutPlan,oldWorkout)})
await run("only workout leaves diet and scientific metadata untouched",async()=>{reset({...existing,scientificCalculations:{old:true}});const r=await generate(req({userId:"u1",scope:"workout"}));assert.equal(r.status,200,await r.clone().text());assert.equal((await r.json()).plansStatus.diet,"not_requested");assert.equal(state.prompts.length,1);assert.deepEqual(state.data.dietPlan,oldDiet);assert.deepEqual(state.data.scientificCalculations,{old:true})})
await run("invalid diet preserves both old plans on partial both generation",async()=>{reset(existing,{invalidDiet:true});const r=await generate(req({userId:"u1"}));assert.equal(r.status,422,await r.clone().text());assert.deepEqual((await r.json()).plansStatus,{diet:"preserved",workout:"preserved"});assert.deepEqual(state.data.dietPlan,oldDiet);assert.deepEqual(state.data.workoutPlan,oldWorkout)})
await run("new account gets valid workout despite diet failure, then isolated diet can complete",async()=>{reset({quizData},{invalidDiet:true});const r=await generate(req({userId:"u1"}));assert.equal(r.status,422);assert.equal((await r.json()).plansReady,false);assert.ok(state.data.workoutPlan?.days.length);assert.equal(state.data.dietPlan,undefined);state.invalidDiet=false;const r2=await generate(req({userId:"u1",scope:"diet"}));assert.equal(r2.status,200,await r2.clone().text());assert.equal((await r2.json()).plansReady,true)})
await run("concurrent quiz modification rejects publication",async()=>{reset(existing,{mutateBeforeCommit:true});const r=await generate(req({userId:"u1",scope:"diet"}));assert.equal(r.status,500);assert.equal(state.writes.length,0);assert.deepEqual(state.data.dietPlan,oldDiet)})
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
await run("substitution retains user preference context and validated original reported quantities", async () => {
  reset({ ...existing, quizData: { ...quizData, diet: "vegano", allergyDetails: "alergia-teste" } }, { adjustmentResponse: { substitutes: [syntheticFood] } })
  const r = await substitute(req(replacement))
  assert.equal(r.status, 200, await r.clone().text())
  assert.deepEqual((await r.json()).substitution.substitutes[0], syntheticFood)
  assert.match(state.prompts[0], /vegano/)
  assert.match(state.prompts[0], /alergia-teste/)
})
await run("meal replacement derives meal totals from foods rather than trusting invented summary", async () => {
  reset(existing, { adjustmentResponse: { meal: { time: "12:00", foods: [syntheticFood], totalCalories: 999 } } })
  const r = await substitute(req({ ...replacement, type: "meal" }))
  assert.equal(r.status, 200, await r.clone().text())
  const { newMeal } = (await r.json()).substitution
  assert.equal(newMeal.totalCalories, syntheticFood.calories)
  assert.equal(newMeal.totalProtein, syntheticFood.protein)
})
await run("diet generation and goal update allow variable food counts up to five, reject six", async () => {
  for (const [route, body] of [[generate, { userId: "u1", scope: "diet" }], [goal, input]]) {
    reset(existing, { foodCounts: [3, 5, 4] })
    const accepted = await route(req(body))
    assert.equal(accepted.status, 200, await accepted.clone().text())
    assert.deepEqual(state.data.dietPlan.meals.slice(0, 3).map(meal => meal.foods.length), [3, 5, 4])
    reset(existing, { foodCounts: [6] })
    const rejected = await route(req(body))
    assert.equal(rejected.status, 422, await rejected.clone().text())
    assert.deepEqual(state.data.dietPlan, oldDiet)
  }
})
await run("meal substitution accepts five foods and rejects six", async () => {
  for (const count of [5, 6]) {
    const foods = Array.from({ length: count }, (_, i) => ({ ...syntheticFood, name: "Alimento sintético " + (i + 1) }))
    reset(existing, { adjustmentResponse: { meal: { time: "12:00", foods } } })
    const r = await substitute(req({ ...replacement, type: "meal", targetMacros: { calories: 100 * count, protein: 10 * count, carbs: 15 * count, fats: 0 } }))
    assert.equal(r.status, count === 5 ? 200 : 422)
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
