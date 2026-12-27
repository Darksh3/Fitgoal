import assert from "node:assert/strict"
import test, { after } from "node:test"
import { mkdtemp, readFile, writeFile, copyFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

// Numeric fixtures only. Run the actual photo and optimization routes with
// local Firestore/auth/model stubs; never use real credentials or photos.
const root = fileURLToPath(new URL("../", import.meta.url))
const temp = await mkdtemp(join(tmpdir(), "fitgoal-feedback-test-"))
after(() => rm(temp, { recursive: true, force: true }))
const copy = (source, dest) => copyFile(join(root, source), join(temp, dest))
const transform = async (source, dest, replacements) => {
  let text = await readFile(join(root, source), "utf8")
  for (const [from, to] of replacements) text = text.replaceAll(from, to)
  await writeFile(join(temp, dest), text)
}
await copy("lib/plan-optimization-rules.ts", "rules.mts")
await copy("lib/client-plan-view.ts", "view.mts")
await copy("lib/verified-food-catalog.ts", "catalog.mts")
await copy("lib/workout-feedback-contract.ts", "workout-feedback.mts")
await transform("lib/plan-feedback-audit.ts", "audit.mts", [
  ["@/lib/plan-optimization-rules", "./rules.mts"],
  ["@/lib/client-plan-view", "./view.mts"],
])
await writeFile(join(temp, "mock.mjs"), `
export const state = { records: new Map(), calls: [], writes: [], proposals: [], analysis: null }
export const NextResponse = Response
export const FieldValue = { serverTimestamp: () => "2026-12-27T12:00:00.000Z", delete: () => null }
export const adminAuth = { verifyIdToken: async token => {
  if (token !== "test-user") throw Error("unauthorized")
  return { uid: "u1" }
} }
const snap = key => ({ exists: state.records.has(key), data: () => structuredClone(state.records.get(key)) })
const ref = key => ({
  key, get: async () => snap(key), collection: name => ({ doc: id => ref(key+"/"+name+"/"+id) })
})
export const adminDb = {
  collection(name) {
    return { doc: id => ref(name+"/"+id),
      where() { return this }, orderBy() { return this }, limit() { return this },
      get: async () => ({ empty: true, docs: [] }),
      add: async value => { state.records.set(name+"/new", structuredClone(value)); return { id: "new" } } }
  },
  async runTransaction(fn) {
    const updates = []
    const result = await fn({ get: async r => snap(r.key),
      set: (r,v) => updates.push([r.key, v]),
      update: (r,v) => updates.push([r.key, v]) })
    for (const [key, patch] of updates) {
      let data = state.records.get(key) || {}
      for (const [field, value] of Object.entries(structuredClone(patch))) {
        const parts = field.split(".")
        let target = data
        for (const segment of parts.slice(0,-1)) target = target[segment] ||= {}
        target[parts.at(-1)] = value
      }
      state.records.set(key, data)
      state.writes.push(key)
    }
    return result
  }
}
export const openai = model => model
export const generateText = async cfg => {
  state.calls.push(cfg.messages[0].content[0].text)
  return { text: JSON.stringify(state.analysis) }
}
export default class OpenAI {
  chat = { completions: { create: async cfg => {
    state.calls.push(cfg.messages.at(-1).content)
    const item = state.proposals.shift()
    const proposal = typeof item === "function" ? item(JSON.parse(cfg.messages.at(-1).content)) : item
    return { choices: [{ finish_reason: "stop", message: { content: JSON.stringify(proposal) } }] }
  } } }
}
`)
const replacements = [
  ["next/server", "./mock.mjs"], ["@/lib/firebase-admin", "./mock.mjs"],
  ["firebase-admin/firestore", "./mock.mjs"], ["@/lib/plan-optimization-rules", "./rules.mts"],
  ["@/lib/verified-food-catalog", "./catalog.mts"], ["@/lib/workout-feedback-contract", "./workout-feedback.mts"],
  ["@/lib/plan-feedback-audit", "./audit.mts"], ['from "openai"', 'from "./mock.mjs"'],
  ["@ai-sdk/openai", "./mock.mjs"], ['from "ai"', 'from "./mock.mjs"'],
]
await transform("app/api/analyze-photos-batch/route.ts", "photo.mts", replacements)
await transform("app/api/analyze-photo/route.ts", "single.mts", replacements)
await transform("app/api/apply-optimization/route.ts", "optimize.mts", replacements)
const load = file => import(pathToFileURL(join(temp, file)).href)
const { state } = await load("mock.mjs")
const { buildDietFeedbackAudit, buildWorkoutFeedbackAudit, hasActiveDietOverlay } = await load("audit.mts")
const { POST: analyze } = await load("photo.mts")
const { POST: analyzeSingle } = await load("single.mts")
const { POST: optimize } = await load("optimize.mts")

const food = (name, calories, protein, carbs, fats) => ({ name, quantity: "100g", calories, protein, carbs, fats })
const numbers = { calories: 2000, protein: 100, carbs: 220, fats: 80 }
const meals = Array.from({length: 4}, (_, i) => ({
  name: ["Café da Manhã","Almoço","Lanche da Tarde","Jantar"][i], time: "12:00",
  foods: [food("Alimento sintético A"+i, 420, 5, 55, 20), food("Alimento sintético B"+i, 80, 20, 0, 0)],
  totalCalories: 500,
}))
const dietPlan = { meals, supplements: [], totalDailyCalories: "2000 kcal", totalProtein:"100g",totalCarbs:"220g",totalFats:"80g" }
const quizData = { age: 26, goal:"manter-peso", diet:"nao-sigo", allergies:"nao", healthConditions:[], wantsSupplement:"nao", workoutTime:"60+", weightUnit:"kg", currentWeight:75 }
const scientificCalculations = { finalCalories:2000, protein:100, carbs:220, fats:80, supplementCalories:0, supplementProtein:0, supplementCarbs:0, supplementFats:0, calculatedAt:"2026-12-27T10:00:00Z" }
const generated = { scientificTarget:2000, actualMacros:numbers, actualGenerated:"2000 kcal", valuesMatch:true, macrosMatch:true, generatedAt:"2026-12-27T10:05:00Z" }
const workoutPlan = { days:[{ title:"Push", exercises:Array.from({length:8}, (_,i)=>({name:"Exercício "+i, sets:i===0?"5":3, reps:"8-12"})) }] }
const analysis = { pontosFortes:[], pontosAMelhorar:[], composicaoCorporal:{}, sobreTreino:"", sobreDieta:"", dicas:[], conclusaoGeral:"",
  ajustes:{ necessario:true, dieta:{status:"ajuste necessário",sugestoes:["Redistribuir a porção sintética B do almoço para o lanche da tarde."]}, treino:{status:"adequado",sugestoes:[]} } }
function reset(overrides = {}, photoOverrides = {}) {
  const user = structuredClone({ quizData, dietPlan, workoutPlan, plans:{dietPlan,workoutPlan}, scientificCalculations, finalResults:generated, ...overrides })
  const photo = structuredClone({ userId:"u1", batchAnalysis:true, userQuizData:quizData, analysis, createdAt:"2026-12-27T11:00:00Z",
    currentPlansSnapshot:{dietPlan:user.dietPlan, workoutPlan:user.workoutPlan, scientificCalculations:user.scientificCalculations, finalResults:user.finalResults},
    ...photoOverrides })
  state.records = new Map([["users/u1",user],["progressPhotos/p1",photo]])
  state.calls = []; state.writes = []; state.proposals = []; state.analysis = analysis
}
const req = body => new Request("https://fitgoal.test/api", {method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer test-user"},body:JSON.stringify(body)})
const preview = () => optimize(req({area:"dieta",action:"preview",photoId:"p1"}))
const apply = token => optimize(req({area:"dieta",action:"apply",photoId:"p1",proposalToken:token}))
const ok = layout => ({ supported:true, partial:false, layout })
const originalLayout = [["m0f0","m0f1"],["m1f0","m1f1"],["m2f0","m2f1"],["m3f0","m3f1"]]
const redistribute = [["m0f0","m0f1"],["m1f0"],["m2f0","m2f1","m1f1"],["m3f0","m3f1"]]
const badDistribution = [["m0f1"],["m1f0","m1f1","m0f0"],["m2f0","m2f1"],["m3f0","m3f1"]]
const setKeys = () => { process.env.OPENAI_API_KEY = "test-only"; process.env.FITGOAL_OPTIMIZATION_SECRET = "test-only-not-live-secret-00000000000000" }
setKeys()
after(() => { delete process.env.OPENAI_API_KEY; delete process.env.FITGOAL_OPTIMIZATION_SECRET })

test("audit sums the actual foods and flags outdated stored generation totals", () => {
  reset({ finalResults:{...generated, actualMacros:{calories:3092,protein:170,carbs:340,fats:90}}, scientificCalculations:{...scientificCalculations, finalCalories:3111} })
  const user = state.records.get("users/u1")
  const before = structuredClone(user)
  const audit = buildDietFeedbackAudit(user)
  assert.deepEqual(audit.realDietTotals, numbers)
  assert.equal(audit.generationRecordedMacros.calories,3092)
  assert.equal(audit.generationMatchesCurrent.calories,false)
  assert.equal(audit.matchesTargets.calories,false)
  assert.equal(audit.differencesFromTarget.calories,-1111)
  assert.equal(audit.dietPlan.meals[0].actualMacros.calories,500)
  assert.deepEqual(user,before)
})
test("audit uses the displayed diet mirror and active manual changes without double-counting removed history", () => {
  reset({dietPlan:{meals:[]},manualDietAdjustments:{
    removedFoods:[{mealIndex:0,foodIndex:1, name:meals[0].foods[1].name},{mealIndex:0,foodIndex:-1,calories:80}],
    addedFoods:[{name:"Ajuste",mealIndex:0,calories:40,protein:10,carbs:0,fats:0}]
  }})
  const user=state.records.get("users/u1")
  const audit=buildDietFeedbackAudit(user)
  assert.equal(audit.actualMacros.calories,1960)
  assert.equal(audit.actualMacros.protein,90)
  assert.equal(audit.dietPlan.meals[0].foods.length,2)
  assert.equal(audit.dietPlan.meals[0].actualMacros.protein,15)
  assert.equal(audit.hasActiveManualAdjustments,true)
  assert.equal(hasActiveDietOverlay(dietPlan,{removedFoods:[{mealIndex:0,foodIndex:-1}]}),false)
})
test("audit counts supplements once and reports discrepancy rather than inventing accepted values", () => {
  const withSupplement={...dietPlan,supplements:[{name:"Suplemento sintético",calories:100,protein:25,carbs:0,fat:0}]}
  reset({dietPlan:withSupplement, quizData:{...quizData,wantsSupplement:"sim"}})
  const audit=buildDietFeedbackAudit(state.records.get("users/u1"))
  assert.equal(audit.actualMacros.calories,2100)
  assert.equal(audit.actualMacros.protein,125)
  assert.equal(audit.supplementConflict,false)
  reset({dietPlan:withSupplement})
  assert.equal(buildDietFeedbackAudit(state.records.get("users/u1")).supplementConflict,true)
})
test("audit leaves missing values unknown even if the previous totals were complete", () => {
  const incomplete=structuredClone(dietPlan); delete incomplete.meals[0].foods[0].protein
  reset({dietPlan:incomplete})
  const audit=buildDietFeedbackAudit(state.records.get("users/u1"))
  assert.equal(audit.actualMacros.protein,null)
  assert.equal(audit.matchesTargets.protein,null)
  assert.equal(audit.realDietTotals,null)
})
test("workout audit counts actual exercises and sets using the existing time range", () => {
  const audit=buildWorkoutFeedbackAudit(workoutPlan,"60+")
  assert.deepEqual(audit.prescribedExerciseRange,{min:8,max:12})
  assert.equal(audit.days[0].withinExerciseCountRange,true)
  assert.equal(audit.totalExercises,8)
  assert.equal(audit.totalSets,26)
})
test("photo routes pass recalculated nutrition and actionable guidance without changing the visible JSON schema", async () => {
  reset({ finalResults:{...generated,actualMacros:{...numbers,calories:3092}} })
  const r=await analyze(req({userId:"u1",photos:[{photoType:"front",photoUrl:"https://example.invalid/test.png"}]}))
  assert.equal(r.status,200,await r.clone().text())
  const result=await r.json()
  assert.deepEqual(result.analysis,analysis)
  assert.deepEqual(result.realDietTotals,numbers)
  assert.match(state.calls[0],/DIRETRIZES PARA AJUSTES APLICÁVEIS/)
  assert.match(state.calls[0],/"calories": 2000/)
  assert.match(state.calls[0],/"calories": 3092/)
  assert.deepEqual(state.records.get("progressPhotos/new").currentPlansSnapshot.dietPlan,dietPlan)
  assert.equal(state.records.get("progressPhotos/new").currentPlansSnapshot.realDietTotals.calories,2000)
  const single=await analyzeSingle(req({userId:"u1",photoType:"front",photoUrl:"https://example.invalid/test.png"}))
  assert.equal(single.status,200,await single.clone().text())
  assert.match(state.calls[1],/DIRETRIZES PARA AJUSTES APLICÁVEIS/)
  assert.equal(state.records.get("progressPhotos/new").currentPlansSnapshot.realDietTotals.calories,2000)
})
test("optimization fails closed with missing signing configuration before contacting the model", async () => {
  reset(); delete process.env.FITGOAL_OPTIMIZATION_SECRET
  try {
    const r=await preview(); assert.equal(r.status,503)
    assert.equal(state.calls.length,0); assert.equal(state.writes.length,0)
  } finally { setKeys() }
})
test("optimization previews a concrete redistribution beyond 5% per-meal protein, keeps daily macros and writes only on confirmation", async () => {
  reset(); state.proposals=[ok(redistribute)]
  const r=await preview(); assert.equal(r.status,200,await r.clone().text())
  const proposed=await r.json()
  assert.equal(state.writes.length,0)
  assert.match(proposed.changes.join("\n"),/P 25\.0g.*\nDepois:[\s\S]*P 5\.0g/)
  const confirmed=await apply(proposed.proposalToken)
  assert.equal(confirmed.status,200,await confirmed.clone().text())
  const saved=state.records.get("users/u1")
  assert.equal(saved.dietPlan.meals[1].foods.length,1)
  assert.equal(saved.dietPlan.meals[2].foods.length,3)
  assert.deepEqual(saved.finalResults.actualMacros,numbers)
  assert.deepEqual(saved.scientificCalculations,scientificCalculations)
  assert.deepEqual(saved.workoutPlan,workoutPlan)
  assert.deepEqual(saved.plans.dietPlan,saved.dietPlan)
})
test("optimizer rejects extreme meal energy displacement and retries using actual validation feedback", async () => {
  reset(); state.proposals=[ok(badDistribution),ok(redistribute)]
  const r=await preview(); assert.equal(r.status,200,await r.clone().text())
  assert.equal(state.calls.length,2)
  assert.match(state.calls[1],/altera a energia em excesso/)
  assert.equal(state.writes.length,0)
})
test("optimizer rejects lost nutrients, duplicate portion IDs and no-op layouts without writes", async () => {
  for (const layout of [
    [["m0f0"],...originalLayout.slice(1)],
    [["m0f0","m0f1"],["m1f0","m0f1"],...originalLayout.slice(2)],
    originalLayout,
    badDistribution,
  ]) {
    reset(); state.proposals=[ok(layout),ok(layout)]
    const r=await preview(); assert.equal(r.status,422,await r.clone().text())
    assert.equal(state.calls.length,2); assert.equal(state.writes.length,0)
  }
})
test("optimizer cannot confirm stale or tampered previews and does not overwrite active manual edits", async () => {
  reset(); state.proposals=[ok(redistribute)]
  const r=await preview(); assert.equal(r.status,200,await r.clone().text())
  const {proposalToken}=await r.json()
  const tampered=await apply(proposalToken.slice(0,-5)+"12345")
  assert.equal(tampered.status,400)
  state.records.get("users/u1").manualDietAdjustments={addedFoods:[{name:"Ajuste",mealIndex:0,calories:100,protein:25,carbs:0,fats:0}]}
  const denied=await apply(proposalToken)
  assert.equal(denied.status,422,await denied.clone().text())
  assert.equal(state.writes.length,0)
})
test("original out-of-target diet is rejected before proposing rather than silently changing the goal", async () => {
  reset({scientificCalculations:{...scientificCalculations,finalCalories:2400}, finalResults:{...generated,scientificTarget:2400}})
  const r=await preview(); assert.equal(r.status,422,await r.clone().text())
  assert.equal(state.calls.length,0)
  assert.equal(state.writes.length,0)
})

test("workout previews and confirms a related set reduction without changing frequency, diet or unrelated exercises", async () => {
  const workout = {days:[{title:"Push",exercises:["Supino Reto","Desenvolvimento com Halteres","Flexão de Braços","Tríceps Polia","Elevação Lateral","Tríceps Testa","Crucifixo reto","Elevação frontal"].map(name=>({name,sets:3,reps:"8-12",rest:"60s",description:"Execução controlada"}))}]}
  const q={...quizData,trainingDays:1,equipment:"academia"}
  const photoAnalysis={...analysis,ajustes:{...analysis.ajustes,treino:{status:"ajuste necessário",sugestoes:["Reduzir séries de tríceps no Push."]}}}
  reset({quizData:q,workoutPlan:workout,plans:{dietPlan,workoutPlan:workout}},
    {userQuizData:q,analysis:photoAnalysis})
  state.proposals=[
    ctx=>{
      const rec=ctx.recommendations[0]
      const pick=ctx.options.reduce.find(row=>row[1]==="d0e3" && row[2]===2 && rec.primary.includes(row[0]))
      assert.ok(pick,"Expected compatible reduction from 3 to 2 series")
      return {reviews:[{id:rec.id,choices:[{id:pick[0],reason:"Reduz as séries diretas de tríceps."}],reason:"Redução de volume."}]}
    },
    ctx=>({reviews:[{id:"r1",accepted:ctx.changes.map(c=>c.id),complete:true,reason:"Redução confirmada."}]}),
  ]
  const r=await optimize(req({area:"treino",action:"preview",photoId:"p1"}))
  assert.equal(r.status,200,await r.clone().text())
  const result=await r.json()
  assert.equal(state.writes.length,0)
  const confirmed=await optimize(req({area:"treino",action:"apply",photoId:"p1",proposalToken:result.proposalToken}))
  assert.equal(confirmed.status,200,await confirmed.clone().text())
  const saved=state.records.get("users/u1")
  assert.equal(saved.workoutPlan.days.length,1)
  assert.equal(saved.workoutPlan.days[0].exercises.length,8)
  assert.equal(Number(saved.workoutPlan.days[0].exercises[3].sets),2)
  assert.deepEqual(saved.workoutPlan.days[0].exercises[0],workout.days[0].exercises[0])
  assert.deepEqual(saved.dietPlan,dietPlan)
  assert.deepEqual(saved.plans.workoutPlan,saved.workoutPlan)
})
