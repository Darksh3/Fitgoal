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
await copy("lib/calorieCalculator.ts", "calorie.mts")
await copy("lib/verified-food-catalog.ts", "catalog.mts")
await copy("lib/diet-linear-solver.ts", "solver.mts")
await transform("lib/diet-feedback-receipt.ts","receipt.mts",[["@/lib/plan-optimization-rules","./rules.mts"]])
await copy("lib/workout-feedback-contract.ts", "workout-feedback.mts")
await copy("lib/measurement-history.ts", "measurement-history.mts")
await copy("lib/workout-load-progress.ts", "workout-load-progress.mts")
await transform("lib/workout-load-progress-server.ts", "workout-load-progress-server.mts", [["@/lib/workout-load-progress", "./workout-load-progress.mts"], ["@/lib/measurement-history", "./measurement-history.mts"]])
await transform("lib/measurement-history-server.ts", "measurement-history-server.mts", [["@/lib/measurement-history", "./measurement-history.mts"]])
await transform("lib/plan-feedback-audit.ts", "audit.mts", [
  ["@/lib/plan-optimization-rules", "./rules.mts"],
  ["@/lib/client-plan-view", "./view.mts"],
  ["@/lib/calorieCalculator", "./calorie.mts"], ["@/lib/diet-feedback-receipt", "./receipt.mts"],
])
await writeFile(join(temp, "mock.mjs"), `
export const state = { records: new Map(), calls: [], writes: [], proposals: [], auditDecisions: [], auditCalls: [], analysis: null, previousPhoto: null, photoContents: [], photoReads: [], rawAnalysisText: null }
export const NextResponse = Response
export const FieldValue = { serverTimestamp: () => "2026-12-27T12:00:00.000Z", delete: () => null }
export const adminAuth = { verifyIdToken: async token => {
  if (token === "test-reviewer") return { uid: "reviewer", nutritionReviewer: true }
  if (token !== "test-user") throw Error("unauthorized")
  return { uid: "u1" }
} }
export const auth = adminAuth
export const progressPhotoId = ref => typeof ref === "string" && ref.startsWith("https://example.invalid/") ? ref : null
export const readProgressPhoto = async (uid, ref) => { state.photoReads.push(ref); return uid === "u1" && progressPhotoId(ref) && !ref.includes("other-owner") ? { bytes:ref, contentType:"image/png" } : null }
const snap = key => ({ exists: state.records.has(key), data: () => structuredClone(state.records.get(key)) })
const ref = key => ({
  key, get: async () => snap(key), collection: name => {
    const path = key+"/"+name+"/"
    return { doc: id => ref(path+id), orderBy() { return this }, limit() { return this },
      get: async () => ({ docs: [...state.records.entries()].filter(([item]) => item.startsWith(path)).map(([item, value]) => ({
        id: item.slice(path.length), data: () => structuredClone(value),
      })).sort((a, b) => String(b.data().date).localeCompare(String(a.data().date))) }) }
  }
})
export const adminDb = {
  collection(name) {
    return { doc: id => ref(name+"/"+id),
      where() { return this }, orderBy() { return this }, limit() { return this },
      get: async () => state.previousPhoto && name === "progressPhotos" ? { empty: false, docs: [{data: () => structuredClone(state.previousPhoto)}] } : { empty: true, docs: [] },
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
export const meterAI = async (_uid,_feature,_model,_user,invoke) => await invoke()
export const openai = model => model
export const generateText = async cfg => {
  state.calls.push(cfg.messages[0].content[0].text)
  state.photoContents.push(cfg.messages[0].content)
  return { text: state.rawAnalysisText ?? JSON.stringify(state.analysis) }
}
export default class OpenAI {
  static APIConnectionTimeoutError = class extends Error {}
  static APIConnectionError = class extends Error {}
  static APIError = class extends Error {}
  chat = { completions: { create: async cfg => {
    const ctx=JSON.parse(cfg.messages.at(-1).content)
    if(ctx.auditKind==="dietQuality"){
      state.auditCalls.push(ctx)
      const decision=state.auditDecisions.shift()
      const model=typeof decision==="function"?decision(ctx):decision??{better:true,rationale:"A proposta sintética melhora a distribuição conforme o feedback.",checks:{objective:true,preferences:true,mealCoherence:true,feedback:true},coverage:ctx.feedback.map((_,index)=>({index,status:"contemplada",changedMeals:ctx.changedMeals,reason:"Alteração de teste vinculada às refeições."}))}
      return {choices:[{finish_reason:"stop",message:{content:JSON.stringify(model)}}]}
    }
    state.calls.push(cfg.messages.at(-1).content)
    const item = state.proposals.shift()
    const proposal = typeof item === "function" ? item(ctx) : item
    return { choices: [{ finish_reason: "stop", message: { content: JSON.stringify(proposal) } }] }
  } } }
}
`)
await transform("lib/require-user.ts", "require-user.mts", [["@/lib/firebaseAdmin", "./mock.mjs"]])
const replacements = [
  ["@/lib/ai-cost-meter","./mock.mjs"],
  ["@/lib/measurement-history-server", "./measurement-history-server.mts"],
  ["@/lib/workout-load-progress-server", "./workout-load-progress-server.mts"],
  ["@/lib/workout-load-progress", "./workout-load-progress.mts"],
  ["@/lib/measurement-history", "./measurement-history.mts"],
  ["@/lib/require-user", "./require-user.mts"], ["@/lib/progress-photo-storage", "./mock.mjs"],
  ["next/server", "./mock.mjs"], ["@/lib/firebase-admin", "./mock.mjs"],
  ["firebase-admin/firestore", "./mock.mjs"], ["@/lib/plan-optimization-rules", "./rules.mts"],
  ["@/lib/verified-food-catalog", "./catalog.mts"], ["@/lib/diet-linear-solver", "./solver.mts"], ["@/lib/diet-feedback-receipt", "./receipt.mts"], ["@/lib/workout-feedback-contract", "./workout-feedback.mts"],
  ["@/lib/plan-feedback-audit", "./audit.mts"], ['from "openai"', 'from "./mock.mjs"'],
  ["@ai-sdk/openai", "./mock.mjs"], ['from "ai"', 'from "./mock.mjs"'],
]
await transform("app/api/analyze-photos-batch/route.ts", "photo.mts", replacements)
await transform("app/api/analyze-photo/route.ts", "single.mts", replacements)
await transform("app/api/compare-progress/route.ts", "compare.mts", replacements)
await transform("app/api/apply-optimization/route.ts", "optimize.mts", replacements)
const load = file => import(pathToFileURL(join(temp, file)).href)
const { state } = await load("mock.mjs")
const { buildDietFeedbackAudit, buildWorkoutFeedbackAudit, hasActiveDietOverlay, parseNutritionStrategy, validateRecompositionMacroTarget, needsPhaseReview, activeReviewedPhase } = await load("audit.mts")
const { POST: analyze } = await load("photo.mts")
const { POST: analyzeSingle } = await load("single.mts")
const { POST: compareProgress } = await load("compare.mts")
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
  state.calls = []; state.writes = []; state.proposals = []; state.auditDecisions=[];state.auditCalls=[]; state.analysis = analysis; state.previousPhoto = null; state.photoContents = []; state.photoReads = []; state.rawAnalysisText = null
}
const req = (body, token="test-user") => new Request("https://fitgoal.test/api", {method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(body)})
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
  assert.deepEqual(result.analysis,{...analysis,composicaoCorporal:{faixaGorduraVisual:null,percentualGorduraEstimado:"Sem medida registrada"}})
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
test("batch photo analysis accepts one to four distinct angles and preserves each photo in the history", async () => {
  const current = ["front", "back", "side-left", "side-right"].map(type => ({ photoType:type, photoUrl:`https://example.invalid/current-${type}.png` }))
  const labels = ["Frente", "Costas", "Lado esquerdo", "Lado direito"]
  for (const count of [1, 2, 3, 4]) {
    reset()
    const selected = count === 1 ? [current[3]] : current.slice(0, count)
    const response = await analyze(req({userId:"u1",photos:selected}))
    assert.equal(response.status,200,await response.clone().text())
    const stored = state.records.get("progressPhotos/new")
    assert.deepEqual(stored.photos,selected)
    assert.equal(stored.batchPhotoCount,count)
    assert.match(state.calls[0],/indique as limitações dos ângulos faltantes/)
    const expected = selected.flatMap(photo => [{type:"text",text:`Foto atual — ${labels[current.indexOf(photo)]}`},{type:"image",image:photo.photoUrl}])
    assert.deepEqual(state.photoContents[0].slice(1),expected)
  }
})
test("photo history compares only matching known angles, never opposite or unlabeled legacy sides", async () => {
  const make = (prefix, type) => ({ photoType:type, photoUrl:`https://example.invalid/${prefix}-${type}.png` })
  const old = ["front","side","side-left"].map(type => make("previous",type))
  const current = ["front","side-left","side-right"].map(type => make("current",type))
  reset()
  state.previousPhoto = {createdAt:"2020-12-27T12:00:00Z",photos:old,analysis}
  const response = await analyze(req({userId:"u1",photos:current}))
  assert.equal(response.status,200,await response.clone().text())
  const sent = state.photoContents[0].slice(1)
  assert.deepEqual(sent.filter(entry => entry.type === "image").map(entry => entry.image),[old[0].photoUrl,old[2].photoUrl,...current.map(photo => photo.photoUrl)])
  assert.deepEqual(sent.filter(entry => entry.type === "text").map(entry => entry.text),["Foto anterior — Frente","Foto anterior — Lado esquerdo","Foto atual — Frente","Foto atual — Lado esquerdo","Foto atual — Lado direito"])
  assert.match(state.calls[0],/Não compare laterais opostas/)
  // Legacy clients may still send a lateral without identifying its side; do
  // not infer it matches the old lateral or either side in previous photos.
  reset()
  state.previousPhoto = {createdAt:"2020-12-27T12:00:00Z",photos:old,analysis}
  const legacy = make("current","side")
  const legacyResponse = await analyze(req({userId:"u1",photos:[legacy]}))
  assert.equal(legacyResponse.status,200,await legacyResponse.clone().text())
  assert.deepEqual(state.photoContents[0].slice(1),[{type:"text",text:"Foto atual — Lateral (registro antigo; lado não identificado)"},{type:"image",image:legacy.photoUrl}])
  assert.deepEqual(state.records.get("progressPhotos/new").photos,[legacy])
  reset()
  state.previousPhoto = {createdAt:"2020-12-27T12:00:00Z",photos:old,analysis}
  const right = make("current","side-right")
  const opposing = await analyze(req({userId:"u1",photos:[right]}))
  assert.equal(opposing.status,200,await opposing.clone().text())
  assert.deepEqual(state.photoContents[0].slice(1),[{type:"text",text:"Foto atual — Lado direito"},{type:"image",image:right.photoUrl}])
  assert.match(state.calls[0],/Não existem fotografias anteriores comparáveis/)
})
test("single photo route distinguishes both sides and accepts legacy history labels", async () => {
  for (const [photoType,label] of [["side-left","Lado esquerdo"],["side-right","Lado direito"],["side","Lateral (registro antigo; lado não identificado)"]]) {
    reset()
    const response = await analyzeSingle(req({userId:"u1",photoType,photoUrl:"https://example.invalid/single.png"}))
    assert.equal(response.status,200,await response.clone().text())
    assert.ok(state.calls[0].includes(label))
    assert.match(state.calls[0],/Uma foto é suficiente/)
    assert.equal(state.records.get("progressPhotos/new").photoType,photoType)
  }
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
test("optimizer rejects implausibly unbalanced meal distribution and retries using actual validation feedback", async () => {
  reset(); state.proposals=[ok(badDistribution),ok(redistribute)]
  const r=await preview(); assert.equal(r.status,200,await r.clone().text())
  assert.equal(state.calls.length,2)
  assert.match(state.calls[1],/ficou desequilibrada/)
  assert.deepEqual(JSON.parse(state.calls[0]).flexibleEnergyPerMeal,{min:100,max:1000})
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
  assert.equal(denied.status,409,await denied.clone().text())
  assert.equal((await denied.json()).code,"STALE_DIET_EDITS")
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

// Adult numeric fixtures; not a real person's recommended diet.
const qRecomp={...quizData,goal:["perder-peso","ganhar-massa"],trainingDays:1}
const targetChange={calories:2000,protein:100,carbs:228,fats:76.4444}
const macroStrategy={phase:"recomposicao",rationale:"Os objetivos combinados justificam reavaliar a distribuição registrada, sem alterar energia.",monitoring:"Conferir desempenho e adesão relatados em próximas avaliações.",macroTargets:targetChange,macroRationale:"A distribuição do plano sintético pode se aproximar da outra composição com energia estável."}
const cutStrategy={phase:"cutting",rationale:"Proposta fictícia a discutir conforme evolução documentada e objetivo de longo prazo.",monitoring:"Reavaliar adesão e desempenho com dados comparáveis.",macroTargets:null,macroRationale:null}
function recompFixture(strategy=macroStrategy) {
  const names=["Café da Manhã","Lanche da Manhã","Almoço","Lanche da Tarde","Jantar"]
  const source=structuredClone(dietPlan)
  source.meals=names.map((name,i)=>({name,time:"12:00",foods:[food("Base sintética "+i,400,20,44,16)],totalCalories:400}))
  source.meals[2].foods=[food("Porção sintética A",128,2.5,20.1,3.7556),food("Porção sintética B",272,17.5,23.9,12.2444)]
  const feedback={...analysis,ajustes:{necessario:true,treino:{status:"adequado",sugestoes:[]},dieta:{status:"ajuste necessário",sugestoes:[]}}}
  reset({quizData:qRecomp,dietPlan:source,plans:{dietPlan:source,workoutPlan}},
    {nutritionStrategy:strategy,userQuizData:qRecomp,analysis:feedback})
  return source
}

test("nutrition strategy metadata is validated and energy-neutral macro changes remain within the existing envelope",()=>{
  const s=parseNutritionStrategy(macroStrategy)
  assert.deepEqual(validateRecompositionMacroTarget(s,qRecomp,scientificCalculations),targetChange)
  for(const patch of [{calories:1800},{protein:140},{carbs:200},{fats:50}]) {
    assert.equal(validateRecompositionMacroTarget(parseNutritionStrategy({...macroStrategy,macroTargets:{...targetChange,...patch}}),qRecomp,scientificCalculations),null)
  }
  assert.equal(validateRecompositionMacroTarget(s,{...qRecomp,age:17},scientificCalculations),null)
  assert.equal(validateRecompositionMacroTarget(s,{...qRecomp,healthConditions:["condition"]},scientificCalculations),null)
  assert.equal(validateRecompositionMacroTarget(s,{...qRecomp,phase:"cutting"},scientificCalculations),null)
  assert.equal(validateRecompositionMacroTarget(s,{...qRecomp,goal:"ganhar-massa"},scientificCalculations),null)
  assert.equal(validateRecompositionMacroTarget(s,qRecomp,{...scientificCalculations,targetSource:"nutrition-professional-review"}),null)
  assert.equal(parseNutritionStrategy({...macroStrategy,phase:"invalid"}),null)
})

test("batch distinguishes recomposition from phases and persists only valid strategy metadata",async()=>{
  recompFixture()
  state.analysis={...analysis,nutritionStrategy:macroStrategy}
  const r=await analyze(req({userId:"u1",photos:[{photoType:"front",photoUrl:"https://example.invalid/test.png"}]}))
  assert.equal(r.status,200,await r.clone().text())
  const out=await r.json()
  assert.deepEqual(out.nutritionStrategy.macroTargets,targetChange)
  assert.equal(out.phaseNeedsReview,false)
  assert.equal(out.analysis.nutritionStrategy,undefined)
  assert.match(state.calls[0],/Modo do quiz: recomposicao/)
  assert.match(state.calls[0],/300g/)
  assert.match(state.calls[0],/Cuscuz de milho cozido com sal/)
  assert.match(state.calls[0],/mais de 60 minutos/)
  state.analysis={...analysis,nutritionStrategy:cutStrategy}
  const phase=await analyze(req({userId:"u1",photos:[{photoType:"front",photoUrl:"https://example.invalid/test.png"}]}))
  assert.equal(phase.status,200)
  assert.equal((await phase.json()).phaseNeedsReview,true)
})

test("recomposition target is previewed, requires real food adjustments, and changes recorded macros only after confirmation",async()=>{
  const old=recompFixture()
  const invalidLayout=old.meals.map((m,i)=>m.foods.map((f,j)=>"m"+i+"f"+j))
  state.proposals=[ok(invalidLayout),ok(invalidLayout)]
  assert.equal((await preview()).status,422)
  assert.equal(state.writes.length,0)
  state.proposals=[ok([["m0f0"],["m1f0"],[{foodId:"taco-3",grams:100},"m2f1"],["m3f0"],["m4f0"]])]
  const r=await preview(); assert.equal(r.status,200,await r.clone().text())
  const proposed=await r.json()
  assert.match(proposed.changes.join("\n"),/Ajuste das metas de recomposição/)
  assert.equal(state.records.get("users/u1").scientificCalculations.carbs,220)
  assert.equal(state.writes.length,0)
  const confirmed=await apply(proposed.proposalToken)
  assert.equal(confirmed.status,200,await confirmed.clone().text())
  const saved=state.records.get("users/u1")
  assert.equal(saved.scientificCalculations.finalCalories,2000)
  assert.equal(saved.scientificCalculations.carbs,228)
  assert.equal(saved.finalResults.actualMacros.carbs,228)
  assert.equal(saved.scientificCalculations.targetSource,"recomposition-macro-adjustment")
  assert.deepEqual(saved.quizData,qRecomp)
  assert.deepEqual(saved.workoutPlan,workoutPlan)
})

test("phase acceptance requests review without applying any new diet or targets; only a reviewer can approve the exact requested phase",async()=>{
  const old=recompFixture(cutStrategy)
  const initial=structuredClone(state.records.get("users/u1"))
  const accepted=await optimize(req({action:"requestNutritionReview",area:"dieta",photoId:"p1",acceptPhase:true}))
  assert.equal(accepted.status,200,await accepted.clone().text())
  const pending=state.records.get("progressPhotos/p1").nutritionTargetRequest
  assert.equal(pending.status,"pending")
  assert.equal(pending.phase,"cutting")
  assert.deepEqual(state.records.get("users/u1"),initial)
  assert.equal((await preview()).status,422)
  assert.deepEqual(state.records.get("users/u1").dietPlan,old)
  const request={action:"approveNutritionTarget",area:"dieta",photoId:"p1",reviewed:true,rationale:"Avaliação sintética individual documentada.",reviewedPhase:"cutting",target:numbers}
  assert.equal((await optimize(req(request))).status,403)
  assert.equal((await optimize(req({...request,reviewedPhase:"bulking"},"test-reviewer"))).status,400)
  const approved=await optimize(req(request,"test-reviewer"))
  assert.equal(approved.status,200,await approved.clone().text())
  assert.equal(state.records.get("progressPhotos/p1").nutritionTargetRequest.status,"approved")
  assert.deepEqual(state.records.get("users/u1"),initial)
  assert.equal(needsPhaseReview(parseNutritionStrategy(cutStrategy),qRecomp),true)
  const current={nutritionPhaseStrategy:{phase:"cutting",target:numbers},
    scientificCalculations:{...scientificCalculations,targetSource:"nutrition-professional-review"}}
  assert.equal(activeReviewedPhase(current),"cutting")
  assert.equal(needsPhaseReview(parseNutritionStrategy(cutStrategy),qRecomp,current),false)
  assert.equal(activeReviewedPhase({...current,scientificCalculations}),null)
})

test("reviewed phase is persisted only on confirmation of a valid signed diet preview, preserving the long-term quiz goal",async()=>{
  const source=recompFixture(cutStrategy)
  const ratios=[.2,.1,.3,.2,.2]
  source.meals.forEach((m,i)=>{
    const fraction=ratios[i]
    m.foods=[food("Porção sintética "+i,2000*fraction,100*fraction,220*fraction,80*fraction)]
    m.totalCalories=2000*fraction
  })
  const user=state.records.get("users/u1")
  user.dietPlan=structuredClone(source); user.plans.dietPlan=structuredClone(source)
  state.records.get("progressPhotos/p1").currentPlansSnapshot.dietPlan=structuredClone(source)
  assert.equal((await optimize(req({action:"requestNutritionReview",area:"dieta",photoId:"p1",acceptPhase:true}))).status,200)
  const approved=await optimize(req({action:"approveNutritionTarget",area:"dieta",photoId:"p1",reviewed:true,rationale:"Avaliação sintética individual documentada.",reviewedPhase:"cutting",target:numbers},"test-reviewer"))
  assert.equal(approved.status,200,await approved.clone().text())
  state.proposals=[ok(source.meals.map((m,i)=>["m"+i+"f0"]))]
  const r=await preview(); assert.equal(r.status,200,await r.clone().text())
  const proposed=await r.json()
  assert.match(proposed.changes.join("\n"),/Fase revisada: cutting/)
  assert.equal(state.records.get("users/u1").nutritionPhaseStrategy,undefined)
  const confirmed=await apply(proposed.proposalToken)
  assert.equal(confirmed.status,200,await confirmed.clone().text())
  const saved=state.records.get("users/u1")
  assert.equal(saved.nutritionPhaseStrategy.phase,"cutting")
  assert.deepEqual(saved.nutritionPhaseStrategy.target,numbers)
  assert.deepEqual(saved.quizData,qRecomp)
  assert.deepEqual(saved.workoutPlan,workoutPlan)
  assert.equal(state.records.get("progressPhotos/p1").nutritionTargetRequest.status,"applied")
  assert.equal(activeReviewedPhase(saved),"cutting")
})

test("photo prompt reserves visual strengths/areas for the physique and uses the registered quiz reference, not AI percentage",async()=>{
  reset({quizData:{...quizData,bodyFat:18}})
  state.analysis={...analysis,composicaoCorporal:{percentualGorduraEstimado:"99%",massaMuscular:"Observação fictícia.",observacoes:"Observação fictícia."}}
  const r=await analyze(req({userId:"u1",photos:[{photoType:"front",photoUrl:"https://example.invalid/test.png"}]}))
  assert.equal(r.status,200,await r.clone().text())
  assert.match(state.calls[0],/SOMENTE observações do físico/)
  assert.equal((await r.json()).analysis.composicaoCorporal.percentualGorduraEstimado,"16–20% (referência do quiz, não medida)")
})
test("a saved edited meal with gram strings and outdated totals can be corrected only against the original registered target",async()=>{
  const changed=structuredClone(dietPlan)
  // Synthetic fixture: previous valid 2000, current 1920. Missing item and stale
  // generation totals are explicit; the correction uses a source catalog ID.
  changed.meals[1].foods[1]={...changed.meals[1].foods[1],calories:0,protein:"0g",carbs:"0g",fats:"0g"}
  const resultFlags={...generated,valuesMatch:false,macrosMatch:false}
  reset({dietPlan:changed,plans:{dietPlan:changed,workoutPlan},finalResults:resultFlags})
  const u=state.records.get("users/u1"), p=state.records.get("progressPhotos/p1")
  p.currentPlansSnapshot.realDietTotals=buildDietFeedbackAudit(u).realDietTotals
  // No-op or changes that remain outside the original target still fail.
  state.proposals=[ok(originalLayout),ok(originalLayout)]
  const rejected=await preview()
  assert.equal(rejected.status,422,await rejected.clone().text());assert.equal(state.calls.length,2)
  assert.equal(state.writes.length,0)
  assert.match(state.calls[0],/"editedPlanRepair":true/)
  // Replacing the edited source with a catalogued item must restore the
  // original target, not merely mark the historic totals as valid.
  const {verifiedFoodCatalog,foodFromCatalog}=await load("catalog.mts")
  const source=verifiedFoodCatalog.find(f=>f.name==="Peito de frango grelhado") || verifiedFoodCatalog.find(f=>/frango.*grelhado/i.test(f.name))
  assert.ok(source)
  state.proposals=[];state.calls=[]
  state.proposals=[ctx=>{
    assert.equal(ctx.editedPlanRepair,true)
    let best=null
    for(let grams=1;grams<=200;grams++){
      try{
        const f=foodFromCatalog(source,grams)
        const total={calories:1920+f.calories,protein:80+f.protein,carbs:220+f.carbs,fats:80+f.fats}
        if(Object.keys(numbers).every(k=>Math.abs(total[k]-numbers[k])<=numbers[k]*.05)) {best={foodId:source.id,grams};break}
      }catch{}
    }
    assert.ok(best,"synthetic fixture requires compatible catalog source")
    return ok([originalLayout[0],["m1f0",best],...originalLayout.slice(2)])
  }]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  const proposed=await r.json();assert.match(proposed.changes.join(" "),/dieta editada foi recalculada/)
  assert.equal(state.writes.length,0)
  const confirmed=await apply(proposed.proposalToken);assert.equal(confirmed.status,200,await confirmed.clone().text())
  const saved=state.records.get("users/u1")
  assert.equal(saved.finalResults.valuesMatch,true);assert.equal(saved.finalResults.macrosMatch,true)
  assert.deepEqual(saved.scientificCalculations,scientificCalculations)
  assert.deepEqual(saved.plans.dietPlan,saved.dietPlan)
  assert.deepEqual(saved.workoutPlan,workoutPlan)
})
test("edited diet recovery does not accept a missing snapshot or invalid unit",async()=>{
  for(const invalidUnit of [false,true]){
    const changed=structuredClone(dietPlan)
    changed.meals[1].foods[0].protein=invalidUnit?"5kcal":"5g"
    changed.meals[1].foods[1]={...changed.meals[1].foods[1],calories:0,protein:"0g"}
    reset({dietPlan:changed,plans:{dietPlan:changed,workoutPlan},finalResults:{...generated,valuesMatch:false,macrosMatch:false}})
    if(invalidUnit) state.records.get("progressPhotos/p1").currentPlansSnapshot.realDietTotals=buildDietFeedbackAudit(state.records.get("users/u1")).realDietTotals
    const r=await preview();assert.equal(r.status,422,await r.clone().text());assert.equal(state.calls.length,0);assert.equal(state.writes.length,0)
  }
})
test("session-volume feedback cannot select exercise substitutions and reports real session totals",async()=>{
  const workout={days:[{title:"Push",exercises:["Supino Reto","Desenvolvimento com Halteres","Flexão de Braços","Tríceps Polia","Elevação Lateral","Peck Deck","Tríceps Francês","Crucifixo com halteres"].map((name,i)=>({name,sets:[5,5,4,4,3,4,3,3][i],reps:"8-12",rest:"60s",description:"Execução controlada"}))}]}
  const q={...quizData,trainingDays:1,equipment:"academia"}
  const suggestion="Reduzir o número total de séries por sessão no Push de aproximadamente 31 para algo em torno de 25–28, diminuindo 1 série em alguns exercícios isoladores."
  const a={...analysis,ajustes:{...analysis.ajustes,treino:{status:"ajuste necessário",sugestoes:[suggestion]}}}
  reset({quizData:q,workoutPlan:workout,plans:{dietPlan,workoutPlan:workout}},{userQuizData:q,analysis:a})
  state.proposals=[ctx=>{
    assert.equal(ctx.recommendations[0].reduceSessionVolume,true)
    assert.equal(ctx.options.replace.length,0)
    assert.equal(ctx.options.add.length,0)
    const selected=ctx.options.reduce.filter(row=>ctx.recommendations[0].primary.includes(row[0])).slice(0,3)
    assert.equal(selected.length,3)
    return {reviews:[{id:"r1",choices:selected.map(row=>({id:row[0],reason:"Redução de séries."})),reason:"Redução da sessão."}]}
  },ctx=>({reviews:[{id:"r1",accepted:ctx.changes.map(c=>c.id),complete:true,reason:"Redução confirmada."}]})]
  const r=await optimize(req({area:"treino",action:"preview",photoId:"p1"}));assert.equal(r.status,200,await r.clone().text())
  const proposed=await r.json();assert.match(proposed.changes.join(" "),/Push: 31 → 28 séries/)
  const confirmed=await optimize(req({area:"treino",action:"apply",photoId:"p1",proposalToken:proposed.proposalToken}))
  assert.equal(confirmed.status,200,await confirmed.clone().text())
  assert.deepEqual(state.records.get("users/u1").workoutPlan.days[0].exercises.map(e=>e.name),workout.days[0].exercises.map(e=>e.name))
})

test("core and treadmill can be added outside eight main slots, with no forced removal, and signed preview applies",async()=>{
  const names=["Supino Reto","Desenvolvimento com Halteres","Flexão de Braços","Tríceps Polia","Elevação Lateral","Peck Deck","Tríceps Testa","Crucifixo reto"]
  const exercise=(name,sets=3,reps="8-12")=>({name,sets,reps,rest:"60s",description:"Teste controlado"})
  const workout={days:[{title:"Push",exercises:names.map(n=>exercise(n))},{title:"Lower",exercises:["Agachamento","Leg Press","Cadeira Extensora","Cadeira Flexora","Elevação de Panturrilha","Stiff com Halteres","Afundo","Cadeira abdutora","Prancha","Abdominal na máquina"].map(n=>exercise(n))}]}
  const q={...quizData,trainingDays:2,workoutTime:"45-60",equipment:["gym"]}
  const feedback={...analysis,ajustes:{...analysis.ajustes,treino:{status:"ajuste necessário",sugestoes:["Incluir exercícios de core em pelo menos mais um dia além do Lower (acrescentar prancha no dia Push).","Incluir 20 minutos de esteira no Push, se houver equipamento."]}}}
  reset({quizData:q,workoutPlan:workout,plans:{dietPlan,workoutPlan:workout}},{userQuizData:q,analysis:feedback})
  state.proposals=[
    ctx=>{
      const [core,cardio]=ctx.recommendations
      assert.deepEqual(core.coreDays,{min:2,max:2})
      assert.deepEqual(core.scope,[0])
      const plank=ctx.options.add.find(row=>row[1]===0&&row[2]==="core-prancha"&&core.primary.includes(row[0]))
      const treadmill=ctx.options.add.find(row=>row[1]===0&&row[2]==="cardio-esteira"&&row[5]===20&&cardio.primary.includes(row[0]))
      assert.ok(plank);assert.ok(treadmill);assert.equal(treadmill[4],1)
      assert.equal(core.support.length,0);assert.equal(cardio.support.length,0)
      return {reviews:[{id:core.id,choices:[{id:plank[0],reason:"Mais um dia de core."}]},{id:cardio.id,choices:[{id:treadmill[0],reason:"Complemento de esteira."}]}]}
    },
    ctx=>({reviews:ctx.recommendations.map(rec=>({id:rec.id,accepted:ctx.changes.filter(c=>c.recommendation===rec.id).map(c=>c.id),complete:true,reason:"Complemento no dia existente."}))})
  ]
  const r=await optimize(req({area:"treino",action:"preview",photoId:"p1"}))
  assert.equal(r.status,200,await r.clone().text())
  const proposed=await r.json()
  assert.equal(state.writes.length,0)
  const committed=await optimize(req({area:"treino",action:"apply",photoId:"p1",proposalToken:proposed.proposalToken}))
  assert.equal(committed.status,200,await committed.clone().text())
  const saved=state.records.get("users/u1")
  const exercises=saved.workoutPlan.days[0].exercises
  assert.deepEqual(exercises.slice(0,8),workout.days[0].exercises)
  assert.ok(exercises.some(e=>e.name==="Prancha frontal"&&String(e.reps).includes("segundos")))
  assert.ok(exercises.some(e=>e.name==="Esteira"&&Number(e.sets)===1&&e.reps==="20 min"))
  assert.deepEqual(saved.workoutPlan.days[1],workout.days[1])
  assert.deepEqual(saved.dietPlan,dietPlan)
  assert.equal(saved.workoutPlan.days.length,2)
  const audit=buildWorkoutFeedbackAudit(saved.workoutPlan,q.workoutTime)
  assert.equal(audit.days[0].withinExerciseCountRange,true)
  assert.equal(audit.days[0].principalExerciseCount,8)
  assert.equal(audit.days[0].treadmillCount,1)
  assert.equal(audit.days[0].treadmillMinutes,20)
})

test("optimizer can rebuild all meals with a large redistribution without changing daily nutrition or the workout",async()=>{
  reset()
  const fullLayout=[["m0f0","m1f0"],["m2f0"],["m0f1","m1f1","m2f1","m3f1"],["m3f0"]]
  state.proposals=[ok(fullLayout)]
  const r=await preview(); assert.equal(r.status,200,await r.clone().text())
  const proposed=await r.json(); assert.equal(state.writes.length,0)
  const confirmed=await apply(proposed.proposalToken); assert.equal(confirmed.status,200,await confirmed.clone().text())
  const saved=state.records.get("users/u1")
  assert.deepEqual(saved.dietPlan.meals.map(m=>m.totalCalories),[840,420,320,420])
  assert.deepEqual(saved.finalResults.actualMacros,numbers)
  assert.deepEqual(saved.scientificCalculations,scientificCalculations)
  assert.deepEqual(saved.workoutPlan,workoutPlan)
})
test("existing treadmill duration can be revised without removing any main exercise or changing its mode",async()=>{
  const names=["Supino Reto","Desenvolvimento com Halteres","Flexão de Braços","Tríceps Polia","Elevação Lateral","Peck Deck"]
  const exercises=names.map(name=>({name,sets:3,reps:"8-12",rest:"60s",description:"Teste"}))
  exercises.push({name:"Esteira",sets:1,reps:"10 min",rest:"0s",description:"Caminhada confortável"})
  const workout={days:[{title:"Push",exercises}]}
  const q={...quizData,trainingDays:1,workoutTime:"15-30",equipment:["gym"]}
  const feedback={...analysis,ajustes:{...analysis.ajustes,treino:{status:"ajuste necessário",sugestoes:["Aumentar a duração da esteira no Push para 20 minutos."]}}}
  reset({quizData:q,workoutPlan:workout,plans:{dietPlan,workoutPlan:workout}},{userQuizData:q,analysis:feedback})
  state.proposals=[ctx=>{
    const rec=ctx.recommendations[0]
    const row=ctx.options.replace.find(row=>row[2]==="cardio-esteira"&&row[4]===20&&rec.primary.includes(row[0]))
    assert.ok(row)
    return {reviews:[{id:rec.id,choices:[{id:row[0],reason:"Ajustar duração."}]}]}
  },ctx=>({reviews:ctx.recommendations.map(rec=>({id:rec.id,accepted:ctx.changes.filter(c=>c.recommendation===rec.id).map(c=>c.id),complete:true,reason:"Duração confirmada."}))})]
  const r=await optimize(req({area:"treino",action:"preview",photoId:"p1"}));assert.equal(r.status,200,await r.clone().text())
  const proposed=await r.json()
  assert.match(proposed.changes.join(" "),/10 min.*20 min/)
  const confirmed=await optimize(req({area:"treino",action:"apply",photoId:"p1",proposalToken:proposed.proposalToken}));assert.equal(confirmed.status,200,await confirmed.clone().text())
  const saved=state.records.get("users/u1").workoutPlan.days[0].exercises
  assert.deepEqual(saved,[...exercises.slice(0,-1),{...exercises.at(-1),reps:"20 min"}])
})

test("diet retry distinguishes repeated portions, supplies exact rejected layout, and permits an explicit portion reference", async()=>{
  reset()
  const duplicate=[["m0f0","m0f1"],["m1f0","m0f1"],...originalLayout.slice(2)]
  state.proposals=[ok(duplicate),ctx=>{
    assert.match(ctx.previousValidationError,/m0f1 já utilizada em Refeição 1/)
    assert.deepEqual(ctx.rejectedLayout,duplicate)
    assert.equal(ctx.calculatedLedger,null)
    assert.deepEqual(ctx.acceptedDailyRanges.protein,{target:100,min:92,max:108})
    return ok(redistribute.map(row=>row.map(portionId=>({portionId}))))
  }]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  assert.equal(state.calls.length,2);assert.equal(state.writes.length,0)
  const result=await r.json();assert.equal((await apply(result.proposalToken)).status,200)
  assert.deepEqual(state.records.get("users/u1").finalResults.actualMacros,numbers)
})

test("diet retry distinguishes unknown portion IDs from permitted catalog IDs without silently inventing grams", async()=>{
  reset()
  const invalid=[["m0f0","taco-3"],...originalLayout.slice(1)]
  state.proposals=[ok(invalid),ctx=>{
    assert.match(ctx.previousValidationError,/porção registrada desconhecida/)
    assert.match(ctx.previousValidationError,/objeto foodId\/grams/)
    assert.deepEqual(ctx.rejectedLayout,invalid)
    return ok(redistribute)
  }]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  assert.equal(state.calls.length,2);assert.equal(state.writes.length,0)
})

test("diet macro retry receives the previous actual calculated totals and a meal-by-meal ledger",async()=>{
  reset()
  const missing=[["m0f0"],...originalLayout.slice(1)]
  state.proposals=[ok(missing),ctx=>{
    assert.match(ctx.previousValidationError,/Proteína fora da meta/)
    assert.deepEqual(ctx.rejectedLayout,missing)
    assert.deepEqual(ctx.calculatedLedger.totals,{calories:1920,protein:80,carbs:220,fats:80})
    assert.deepEqual(ctx.calculatedLedger.requiredChangeToTarget,{calories:80,protein:20,carbs:0,fats:0})
    assert.equal(ctx.calculatedLedger.meals[0].items[0].calories,420)
    assert.equal(ctx.calculatedLedger.meals.length,4)
    return ok(redistribute)
  }]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  assert.equal(state.calls.length,2);assert.equal(state.writes.length,0)
  const result=await r.json();assert.equal((await apply(result.proposalToken)).status,200)
  assert.deepEqual(state.records.get("users/u1").finalResults.actualMacros,numbers)
})

test("bounded catalog gram fitting corrects protein overshoot and fat shortfall without a second AI call or changing ingredients",async()=>{
  const {verifiedFoodCatalog,foodFromCatalog}=await load("catalog.mts")
  const chicken=verifiedFoodCatalog.find(f=>f.id==="taco-410")
  const oil=verifiedFoodCatalog.find(f=>f.id==="taco-260")
  const plan=structuredClone(dietPlan)
  plan.meals[0].foods[1]=foodFromCatalog(chicken,100)
  plan.meals[0].totalCalories=579
  plan.meals[1].foods[1]=foodFromCatalog(oil,30)
  plan.meals[1].totalCalories=685
  const total={calories:2264.2,protein:92,carbs:220,fats:112.5}
  Object.assign(plan,{totalDailyCalories:"2264 kcal",totalProtein:"92g",totalCarbs:"220g",totalFats:"112.5g"})
  const c={...scientificCalculations,finalCalories:2264.2,protein:92,carbs:220,fats:112.5}
  const f={...generated,scientificTarget:2264.2,actualMacros:total,actualGenerated:"2264 kcal"}
  reset({dietPlan:plan,plans:{dietPlan:plan,workoutPlan},scientificCalculations:c,finalResults:f})
  state.proposals=[ok([["m0f0",{foodId:"taco-410",grams:130}],["m1f0",{foodId:"taco-260",grams:20}],...originalLayout.slice(2)])]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  assert.equal(state.calls.length,1);assert.equal(state.writes.length,0)
  const proposed=await r.json()
  assert.match(proposed.changes.join(" "),/ajustados matematicamente/)
  const committed=await apply(proposed.proposalToken);assert.equal(committed.status,200,await committed.clone().text())
  const saved=state.records.get("users/u1"), selected=saved.dietPlan.meals[0].foods[1]
  assert.equal(selected.catalogId,chicken.id)
  const grams=Number(selected.quantity.replace("g",""))
  assert.ok(grams>=98&&grams<130)
  assert.deepEqual(selected,foodFromCatalog(chicken,grams))
  const adjustedOil=saved.dietPlan.meals[1].foods[1], oilGrams=Number(adjustedOil.quantity.replace("g",""))
  assert.ok(oilGrams>20&&oilGrams<=25)
  assert.deepEqual(adjustedOil,foodFromCatalog(oil,oilGrams))
  assert.deepEqual(saved.dietPlan.meals.slice(2),plan.meals.slice(2))
  assert.deepEqual(saved.workoutPlan,workoutPlan)
  assert.deepEqual(saved.scientificCalculations,c)
  for(const key of Object.keys(total)) assert.ok(Math.abs(saved.finalResults.actualMacros[key]-total[key])<=total[key]*.08)
})

test("feedback proposal accepts 5–8% only after independent quality review and reuses a signed validation on the next photo",async()=>{
  reset()
  const layout=[["m0f0",{foodId:"taco-410",grams:80}],...originalLayout.slice(1)]
  state.proposals=[ok(layout)]
  state.auditDecisions=[ctx=>{
    assert.deepEqual(ctx.changedMeals,[0])
    assert.equal(ctx.totalsBefore.protein,100)
    assert.ok(Math.abs(ctx.totalsAfter.protein-105.6)<.001)
    assert.equal(ctx.approvedMealTarget.protein,100)
    return {better:true,rationale:"Mudança sintética conferida com a recomendação.",checks:{objective:true,preferences:true,mealCoherence:true,feedback:true},coverage:[{index:0,status:"contemplada",changedMeals:[0],reason:"A nova composição foi conferida."}]}
  }]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  assert.equal(state.auditCalls.length,1);assert.equal(state.writes.length,0)
  const proposed=await r.json()
  assert.match(proposed.changes.join(" "),/Auditoria de pertinência/)
  const applied=await apply(proposed.proposalToken);assert.equal(applied.status,200,await applied.clone().text())
  const saved=structuredClone(state.records.get("users/u1"))
  assert.equal(saved.finalResults.actualMacros.protein,105.6)
  assert.equal(saved.finalResults.optimizationReceipt.tolerance,.08)
  assert.deepEqual(saved.scientificCalculations,scientificCalculations)
  assert.equal(buildDietFeedbackAudit(saved,saved.dietPlan,"u1").targetTolerancePercent,8)
  assert.equal(buildDietFeedbackAudit(saved,saved.dietPlan,"u1").matchesTargets.protein,true)

  // A subsequent assessment must not treat 105.6 as the new target. A
  // 120g choice, even after the bounded fit's 25% reduction, exceeds 108g.
  reset(saved)
  const tooFar=[["m0f0",{foodId:"taco-410",grams:120}],...originalLayout.slice(1)]
  state.proposals=[ctx=>{assert.deepEqual(ctx.acceptedDailyRanges.protein,{target:100,min:92,max:108});return ok(tooFar)},ok(tooFar)]
  const denied=await preview()
  assert.equal(denied.status,422,await denied.clone().text())
  assert.equal(state.calls.length,2);assert.equal(state.auditCalls.length,0);assert.equal(state.writes.length,0)
  // A client-writable marker cannot manufacture proof or transfer it.
  const tampered=structuredClone(saved)
  tampered.finalResults.optimizationReceipt.signature="0".repeat(64)
  reset(tampered)
  assert.equal((await preview()).status,422)
  assert.equal(state.calls.length,0)
  assert.equal(buildDietFeedbackAudit(saved,saved.dietPlan,"other-user").targetTolerancePercent,5)
})

test("a numerically valid diet that is not a relevant improvement is rejected before creating any preview",async()=>{
  reset()
  state.proposals=[ok(redistribute),ok(redistribute)]
  state.auditDecisions=[{better:false,rationale:"A mudança não atende ao objetivo."},{better:false,rationale:"A segunda proposta também não melhora."}]
  const r=await preview()
  assert.equal(r.status,422,await r.clone().text())
  assert.match((await r.json()).error,/auditoria de qualidade/)
  assert.equal(state.auditCalls.length,2);assert.equal(state.writes.length,0)
  assert.deepEqual(state.records.get("users/u1").dietPlan,dietPlan)
})

test("quality audit cannot claim an unchanged meal as evidence; partial coverage is explicitly reported",async()=>{
  reset({}, {analysis:{...analysis,ajustes:{...analysis.ajustes,dieta:{status:"ajuste necessário",sugestoes:["Redistribuir uma porção entre refeições.","Melhorar a variedade do cardápio."]}}}})
  state.proposals=[ok(redistribute),{supported:false,layout:[]}]
  state.auditDecisions=[{better:true,rationale:"A redistribuição é pertinente mas não muda a variedade.",checks:{objective:true,preferences:true,mealCoherence:true,feedback:true},coverage:[
    {index:0,status:"contemplada",changedMeals:[1,2],reason:"A porção foi movida do almoço para o lanche."},
    {index:1,status:"não aplicada",changedMeals:[],reason:"A variedade permaneceu a mesma."}
  ]}]
  const result=await preview();assert.equal(result.status,200,await result.clone().text())
  const body=await result.json();assert.equal(body.partial,true)
  assert.match(body.changes.join(" "),/Sugestão 2 — NÃO APLICADA/)
  assert.equal(state.writes.length,0)
  reset();state.proposals=[ok(redistribute),ok(redistribute)]
  const fabricated={better:true,rationale:"A proposta alega uma alteração não demonstrada.",checks:{objective:true,preferences:true,mealCoherence:true,feedback:true},coverage:[{index:0,status:"contemplada",changedMeals:[0],reason:"A primeira refeição supostamente mudou."}]}
  state.auditDecisions=[fabricated,fabricated]
  assert.equal((await preview()).status,422)
  assert.equal(state.writes.length,0)
})

test("weight goal discussion is separately recorded without modifying the user goal; repeated autonomous macro-target shifts are blocked",async()=>{
  recompFixture()
  const weightGoalReview={recommended:true,rationale:"O objetivo combinado merece uma conversa sobre o prazo registrado e os dados de evolução.",discussion:"Rever a meta em conjunto com histórico e indicadores não visuais."}
  state.analysis={...analysis,nutritionStrategy:{...macroStrategy,macroTargets:null,macroRationale:null,weightGoalReview}}
  const userBefore=structuredClone(state.records.get("users/u1"))
  const r=await analyze(req({userId:"u1",photos:[{photoType:"front",photoUrl:"https://example.invalid/test.png"}]}))
  assert.equal(r.status,200,await r.clone().text())
  const out=await r.json();assert.deepEqual(out.nutritionStrategy.weightGoalReview,weightGoalReview)
  assert.deepEqual(parseNutritionStrategy(out.nutritionStrategy).weightGoalReview,weightGoalReview)
  assert.deepEqual(state.records.get("users/u1"),userBefore)
  assert.match(state.calls[0],/meta de peso e o prazo/)
  assert.equal(validateRecompositionMacroTarget(parseNutritionStrategy(macroStrategy),qRecomp,{...scientificCalculations,targetSource:"recomposition-macro-adjustment"}),null)
})

// Reproduce the reported failure: the existing meal is already at capacity.
// Split numeric fixture A into four independent portions with the same sum.
function fullBreakfastFixture() {
  const plan=structuredClone(dietPlan)
  plan.meals[0].foods=[...Array.from({length:4},(_,i)=>food(`Base sintética ${i}`,105,1.25,13.75,5)),plan.meals[0].foods[1]]
  reset({dietPlan:plan,plans:{dietPlan:plan,workoutPlan}})
  return plan
}
test("a full breakfast is resized in place after an overflow, without a sixth item or another photo analysis",async()=>{
  const original=fullBreakfastFixture()
  const rejected={supported:true,edits:[{op:"add",mealIndex:0,foodId:"taco-410",grams:80}],partial:false}
  state.proposals=[ctx=>{
    assert.deepEqual(ctx.meals.map(m=>m.maxFoods),[5,6,5,6])
    assert.equal(ctx.meals[0].currentFoodCount,5)
    assert.equal(ctx.meals[0].freeSlots,0)
    assert.deepEqual(ctx.meals[0].portionIds,["m0f0","m0f1","m0f2","m0f3","m0f4"])
    return rejected
  },ctx=>{
    assert.match(ctx.previousValidationError,/Café da Manhã.*6 alimentos propostos; máximo 5/)
    assert.equal(ctx.rejectedLayout[0].length,6)
    return {supported:true,edits:[{op:"replace",portionId:"m0f4",foodId:"taco-410",grams:80}],partial:false}
  }]
  const response=await preview();assert.equal(response.status,200,await response.clone().text())
  assert.equal(state.calls.length,2);assert.equal(state.auditCalls.length,1);assert.equal(state.writes.length,0)
  assert.equal(state.auditCalls[0].after[0].foods.length,5)
  const {proposalToken}=await response.json()
  assert.equal((await apply(proposalToken)).status,200)
  const saved=state.records.get("users/u1")
  assert.equal(saved.dietPlan.meals[0].foods.length,5)
  assert.equal(saved.dietPlan.meals[0].foods[4].catalogId,"taco-410")
  assert.deepEqual(saved.dietPlan.meals[0].foods.slice(0,4),original.meals[0].foods.slice(0,4))
  assert.deepEqual(saved.dietPlan.meals.slice(1),original.meals.slice(1))
  assert.deepEqual(saved.scientificCalculations,scientificCalculations)
  assert.deepEqual(saved.workoutPlan,workoutPlan)
})
test("portion edit move preserves the exact recorded food and is independently audited",async()=>{
  reset()
  state.proposals=[{supported:true,edits:[{op:"move",portionId:"m1f1",mealIndex:2}],partial:false}]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  assert.equal(state.calls.length,1);assert.equal(state.auditCalls.length,1)
  assert.equal((await apply((await r.json()).proposalToken)).status,200)
  const saved=state.records.get("users/u1")
  assert.deepEqual(saved.dietPlan.meals[2].foods.at(-1),dietPlan.meals[1].foods[1])
  assert.deepEqual(saved.finalResults.actualMacros,numbers)
})
test("portion edits reject duplicate source changes and attempts to exceed meal capacity",async()=>{
  for(const edits of [
    [{op:"remove",portionId:"m0f4"},{op:"replace",portionId:"m0f4",foodId:"taco-410",grams:80}],
    [{op:"move",portionId:"m0f4",mealIndex:10}],
    [{op:"add",mealIndex:0,foodId:"taco-410",grams:80}],
  ]) {
    fullBreakfastFixture()
    const proposal={supported:true,edits,partial:false}
    state.proposals=[proposal,proposal]
    const r=await preview();assert.equal(r.status,422,await r.clone().text())
    assert.equal(state.auditCalls.length,0);assert.equal(state.writes.length,0)
  }
})
test("photo audit calculates percentage differences and the separate feedback margin from recorded values",()=>{
  const plan=structuredClone(dietPlan)
  // Reproduce the arithmetic from the screenshot using an aggregate test fixture,
  // not a nutritional recommendation or a proposed meal.
  plan.meals=[{name:"Fixture",foods:[food("Totais de teste",2923.5,154.3,350.2,97.7)]}]
  reset({dietPlan:plan,scientificCalculations:{...scientificCalculations,finalCalories:3111,protein:165,carbs:410,fats:90}})
  const audit=buildDietFeedbackAudit(state.records.get("users/u1"))
  assert.deepEqual(audit.differencesFromTargetPercent,{calories:-6,protein:-6.5,carbs:-14.6,fats:8.6})
  assert.deepEqual(audit.matchesFeedbackTargets,{calories:true,protein:true,carbs:false,fats:false})
  assert.match(audit.comparisonSummary,/Carboidratos: 350,2 de 410 g \(-14,6%\)/)
})

test("feedback spends existing credit across meals only once and preserves the actual catalog values",async()=>{
  const {verifiedFoodCatalog,foodFromCatalog}=await load("catalog.mts")
  const plan=structuredClone(dietPlan)
  // Numeric accounting fixture: credit already reflects previous changes.
  // The recorded balance is intentionally larger than the gap to exercise capping.
  plan.meals[0].macroCredit={calories:15,protein:1,carbs:10,fats:1}
  plan.meals[1].macroCredit={calories:80,protein:10,carbs:40,fats:20}
  const target={calories:2040,protein:104,carbs:220,fats:82}
  const c={...scientificCalculations,finalCalories:target.calories,protein:target.protein,carbs:target.carbs,fats:target.fats}
  reset({dietPlan:plan,plans:{dietPlan:plan,workoutPlan},scientificCalculations:c,finalResults:{...generated,scientificTarget:target.calories}})
  state.proposals=[ctx=>{
    assert.deepEqual(ctx.macroCreditBudget.balanceToTarget,{calories:40,protein:4,carbs:0,fats:2})
    assert.deepEqual(ctx.macroCreditBudget.existingCreditIncludedInBalance,{calories:40,protein:4,carbs:0,fats:2})
    assert.equal(ctx.macroCreditBudget.existingCreditByMeal[1].credit.calories,25)
    return {supported:true,edits:[{op:"replace",portionId:"m0f1",foodId:"taco-410",grams:75}],partial:false}
  }]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  assert.equal(state.calls.length,1);assert.equal(state.auditCalls.length,1);assert.equal(state.writes.length,0)
  assert.deepEqual(state.auditCalls[0].creditMovement[0].released,{calories:80,protein:20,carbs:0,fats:0})
  assert.deepEqual(state.auditCalls[0].creditMovement[0].added,{calories:119.25,protein:24,carbs:0,fats:1.875})
  const out=await r.json();assert.match(out.changes.join(" "),/Créditos de macros/)
  assert.equal((await apply(out.proposalToken)).status,200)
  const saved=state.records.get("users/u1")
  assert.deepEqual(saved.dietPlan.meals[0].foods[1],foodFromCatalog(verifiedFoodCatalog.find(f=>f.id==="taco-410"),75))
  assert.deepEqual(saved.dietPlan.meals[0].macroCredit,{calories:0,protein:0,carbs:0,fats:0})
  assert.deepEqual(saved.dietPlan.meals[1].macroCredit,{calories:.75,protein:0,carbs:0,fats:.125})
  assert.deepEqual(saved.finalResults.actualMacros,{calories:2039.3,protein:104,carbs:220,fats:81.9})
  assert.deepEqual(saved.scientificCalculations,c)
  assert.deepEqual(saved.dietPlan,saved.plans.dietPlan)
  assert.deepEqual(saved.workoutPlan,workoutPlan)
})

test("a moved food releases and spends equal macros, and impossible historical credit cannot increase the daily target",async()=>{
  const plan=structuredClone(dietPlan)
  plan.meals[1].macroCredit={calories:9999,protein:9999,carbs:9999,fats:9999}
  reset({dietPlan:plan,plans:{dietPlan:plan,workoutPlan}})
  state.proposals=[ctx=>{
    assert.deepEqual(ctx.macroCreditBudget.existingCreditIncludedInBalance,{calories:0,protein:0,carbs:0,fats:0})
    return {supported:true,edits:[{op:"move",portionId:"m1f1",mealIndex:2}],partial:false}
  }]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  const ledger=state.auditCalls[0].creditMovement
  assert.deepEqual(ledger[1].released,ledger[2].added)
  assert.equal((await apply((await r.json()).proposalToken)).status,200)
  const saved=state.records.get("users/u1")
  assert.deepEqual(saved.finalResults.actualMacros,numbers)
  assert.deepEqual(saved.dietPlan.meals[1].macroCredit,{calories:0,protein:0,carbs:0,fats:0})
  assert.equal(saved.dietPlan.meals[2].macroCredit,undefined)
  assert.deepEqual(saved.scientificCalculations,scientificCalculations)
})

test("newly released credit is limited to the real remaining macro gap rather than the whole replaced food",async()=>{
  reset()
  state.proposals=[{supported:true,edits:[{op:"replace",portionId:"m0f1",foodId:"taco-410",grams:60}],partial:false}]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  assert.equal((await apply((await r.json()).proposalToken)).status,200)
  const saved=state.records.get("users/u1")
  assert.deepEqual(saved.dietPlan.meals[0].macroCredit,{calories:0,protein:.8,carbs:0,fats:0})
  assert.equal(saved.finalResults.actualMacros.protein,99.2)
  assert.equal(saved.finalResults.actualMacros.calories,2015.4)
  assert.deepEqual(saved.scientificCalculations,scientificCalculations)
})

test("a stored credit cannot authorize a proposal beyond the ordinary feedback target band",async()=>{
  const plan=structuredClone(dietPlan)
  plan.meals[0].macroCredit={calories:3000,protein:200,carbs:300,fats:100}
  reset({dietPlan:plan,plans:{dietPlan:plan,workoutPlan}})
  const proposal={supported:true,edits:[{op:"replace",portionId:"m0f1",foodId:"taco-410",grams:120}],partial:false}
  state.proposals=[proposal,proposal]
  const r=await preview();assert.equal(r.status,422,await r.clone().text())
  assert.equal(state.auditCalls.length,0);assert.equal(state.writes.length,0)
  assert.deepEqual(state.records.get("users/u1").dietPlan,plan)
})

test("feedback can resize a measured registered food without a catalog ID, with real proportional nutrients and confirmation",async()=>{
  reset()
  state.proposals=[ctx=>{
    const registered=ctx.portions.find(p=>p.id==="m0f1")
    assert.equal(registered.resizable.grams,100)
    assert.deepEqual(registered.resizable.per100g,{calories:80,protein:20,carbs:0,fats:0})
    return {supported:true,partial:false,edits:[{op:"resize",portionId:"m0f1",grams:110}]}
  }]
  const before=structuredClone(state.records.get("users/u1"))
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  const proposed=await r.json()
  assert.equal(state.writes.length,0)
  assert.deepEqual(state.records.get("users/u1"),before)
  const confirmed=await apply(proposed.proposalToken);assert.equal(confirmed.status,200,await confirmed.clone().text())
  const saved=state.records.get("users/u1")
  assert.deepEqual(saved.dietPlan.meals[0].foods[1],{name:"Alimento sintético B0",quantity:"110g",calories:88,protein:22,carbs:0,fats:0})
  assert.deepEqual(saved.scientificCalculations,before.scientificCalculations)
  assert.deepEqual(saved.dietPlan.meals[1].foods,before.dietPlan.meals[1].foods)
})

test("feedback rebalances real existing portions across the day when a model-selected resize alone cannot fit",async()=>{
  reset()
  state.proposals=[{supported:true,partial:false,edits:[{op:"resize",portionId:"m0f1",grams:220}]}]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  const result=await r.json()
  assert.match(result.changes.join(" "),/ajustados matematicamente/)
  assert.equal(state.calls.length,1)
  assert.equal(state.auditCalls.length,1)
  assert.equal(state.writes.length,0)
  const confirmed=await apply(result.proposalToken);assert.equal(confirmed.status,200,await confirmed.clone().text())
  const saved=state.records.get("users/u1")
  assert.ok(parseInt(saved.dietPlan.meals[0].foods[1].quantity)>100)
  for(const [key,value] of Object.entries(numbers)) assert.ok(Math.abs(saved.finalResults.actualMacros[key]-value)<=value*.08+.01,key)
  assert.ok(saved.dietPlan.meals.flatMap(m=>m.foods).every(f=>f.name.startsWith("Alimento sintético")))
})

test("resize cannot alter an unmeasured household portion or inject nutrient values",async()=>{
  const plan=structuredClone(dietPlan)
  plan.meals[0].foods[1].quantity="1 unidade"
  reset({dietPlan:plan,plans:{dietPlan:plan,workoutPlan}})
  state.proposals=Array.from({length:2},()=>({supported:true,partial:false,edits:[{op:"resize",portionId:"m0f1",grams:120}]}))
  assert.equal((await preview()).status,422);assert.equal(state.writes.length,0)
  reset()
  state.proposals=Array.from({length:2},()=>({supported:true,partial:false,edits:[{op:"resize",portionId:"m0f1",grams:120,protein:1}]}))
  assert.equal((await preview()).status,422);assert.equal(state.writes.length,0)
})

test("resize above the verified range is corrected and audited before a signed preview",async()=>{
  reset()
  // The synthetic B0 food's exact registered range ends at 300g.
  state.proposals=[{supported:true,partial:false,edits:[{op:"resize",portionId:"m0f1",grams:350.5}]}]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  const body=await r.json()
  assert.match(body.changes.join(" "),/peso solicitado ajustado para o limite verificável/)
  assert.equal(state.calls.length,1);assert.equal(state.auditCalls.length,1);assert.equal(state.writes.length,0)
  assert.equal((await apply(body.proposalToken)).status,200)
  const saved=state.records.get("users/u1")
  const f=saved.dietPlan.meals[0].foods[1]
  const grams=parseInt(f.quantity)
  assert.ok(grams>100 && grams<=300)
  assert.equal(f.protein,grams*.2)
  for(const [key,value] of Object.entries(numbers)) assert.ok(Math.abs(saved.finalResults.actualMacros[key]-value)<=value*.08+.01,key)
})

test("exact catalog household serving can be replaced by a new measured portion without guessing its old weight",async()=>{
  const {verifiedFoodCatalog,foodFromCatalog}=await load("catalog.mts")
  const known=verifiedFoodCatalog.find(f=>f.row===182)
  const plan=structuredClone(dietPlan)
  plan.meals[0].foods[0]={...foodFromCatalog(known,100),quantity:"1 unidade"}
  const total=Object.fromEntries(Object.keys(numbers).map(k=>[k,Number(plan.meals.flatMap(m=>m.foods).reduce((s,f)=>s+f[k],0).toFixed(1))]))
  const c={...scientificCalculations,finalCalories:total.calories,protein:total.protein,carbs:total.carbs,fats:total.fats}
  reset({dietPlan:plan,plans:{dietPlan:plan,workoutPlan},scientificCalculations:c,finalResults:{...generated,scientificTarget:total.calories,actualMacros:total}})
  state.proposals=[ctx=>{
    const p=ctx.portions.find(f=>f.id==="m0f0")
    assert.equal(p.resizable,null);assert.equal(p.exactWeighedReplacement,known.id)
    return {supported:true,partial:false,edits:[{op:"resize",portionId:p.id,grams:110}]}
  }]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  const body=await r.json()
  assert.match(body.changes.join(" "),/o peso anterior não foi estimado/)
  assert.equal(state.calls.length,1);assert.equal(state.writes.length,0)
  assert.equal((await apply(body.proposalToken)).status,200)
  assert.deepEqual(state.records.get("users/u1").dietPlan.meals[0].foods[0],foodFromCatalog(known,110))
})

test("energy-neutral recomposition revision may use the feedback-only eight percent margin, not arbitrary new targets",()=>{
  const expanded={...macroStrategy,macroTargets:{calories:2000,protein:100,carbs:233.2,fats:74.13}}
  assert.deepEqual(validateRecompositionMacroTarget(parseNutritionStrategy(expanded),qRecomp,scientificCalculations),expanded.macroTargets)
  const excessive={...expanded,macroTargets:{calories:2000,protein:100,carbs:240,fats:71.11}}
  assert.equal(validateRecompositionMacroTarget(parseNutritionStrategy(excessive),qRecomp,scientificCalculations),null)
})

// Regression: a manually emptied snack is known zero, not missing data.
// Synthetic plan/measurements are exclusively for exercising the route.
test("photo feedback repairs a deleted snack, recalculates actuals and confirms atomically", async()=>{
  const {verifiedFoodCatalog,foodFromCatalog}=await load("catalog.mts")
  const entries=[[53,65],[488,100],[182,150],[448,100]]
  const snack=entries.map(([row,g])=>foodFromCatalog(verifiedFoodCatalog.find(f=>f.row===row),g))
  const complete=structuredClone(dietPlan)
  complete.meals[2].foods=snack
  const target=Object.fromEntries(Object.keys(numbers).map(k=>[k,Number((complete.meals.flatMap(m=>m.foods).reduce((a,f)=>a+f[k],0)).toFixed(1))]))
  const changed=structuredClone(complete); changed.meals[2].foods=[];changed.meals[2].totalCalories=0
  changed.meals[0].foods[1].quantity="1 unidade"
  const c={...scientificCalculations,finalCalories:target.calories,protein:target.protein,carbs:target.carbs,fats:target.fats}
  const f={...generated,scientificTarget:target.calories,actualMacros:target,valuesMatch:false,macrosMatch:false}
  reset({dietPlan:changed,plans:{dietPlan:changed,workoutPlan},scientificCalculations:c,finalResults:f})
  const audit=buildDietFeedbackAudit(state.records.get("users/u1"))
  assert.deepEqual(audit.emptyMeals,["Lanche da Tarde"])
  assert.deepEqual(audit.dietPlan.meals[2].actualMacros,{calories:0,protein:0,carbs:0,fats:0})
  assert.deepEqual(audit.realDietTotals,{calories:1500,protein:75,carbs:165,fats:60})
  state.analysis={...analysis,ajustes:{necessario:false,dieta:{status:"adequado",sugestoes:[]},treino:{status:"adequado",sugestoes:[]}}}
  const response=await analyze(req({userId:"u1",photos:[{photoType:"front",photoUrl:"https://example.invalid/test.png"}]}))
  assert.equal(response.status,200,await response.clone().text())
  const body=await response.json();assert.equal(body.analysis.ajustes.dieta.status,"ajuste necessário")
  assert.match(body.analysis.ajustes.dieta.sugestoes[0],/Recompor as refeições vazias: Lanche da Tarde/)
  const savedPhoto=state.records.get("progressPhotos/new")
  state.records.set("progressPhotos/p1",savedPhoto)
  state.proposals=[ctx=>{
    assert.equal(ctx.editedPlanRepair,true);assert.deepEqual(ctx.emptyMeals,[2])
    return ok([["m0f0",{portionId:"m0f1",grams:120}],originalLayout[1],entries.map(([row,grams])=>({foodId:"taco-"+row,grams})),originalLayout[3]])
  }]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  assert.equal(state.writes.length,0)
  const bodyPreview=await r.json()
  assert.match(bodyPreview.changes.join(" "),/porção registrada preservada por não haver peso verificável/)
  assert.equal(state.calls.length,2) // one photo analysis and one proposal
  const applied=await apply(bodyPreview.proposalToken);assert.equal(applied.status,200,await applied.clone().text())
  const saved=state.records.get("users/u1")
  assert.equal(saved.dietPlan.meals[0].foods[1].quantity,"1 unidade")
  assert.deepEqual(saved.finalResults.actualMacros,target)
  assert.deepEqual(saved.scientificCalculations,c)
  assert.equal(saved.dietPlan.meals[2].foods.length,4)
  assert.deepEqual(saved.dietPlan,saved.plans.dietPlan)
})

// Five meals and a missing morning snack: exercise the real failure path
// with TACO-backed synthetic fixtures, not a live customer's diet.
test("edited five-meal diet recovers missing snack and rice mistakenly assigned to breakfast in one proposal",async()=>{
  const {verifiedFoodCatalog,foodFromCatalog}=await load("catalog.mts")
  const {mealCulinaryErrors}=await load("rules.mts")
  const rows=[
    [[533,185],[488,120],[182,130],[7,40]],
    [[52,60],[448,200],[182,150],[461,60]],
    [[3,250],[410,150],[561,130],[109,100],[260,10]],
    [[7,50],[448,200],[182,120],[587,25]],
    [[3,230],[301,180],[577,150],[100,100],[260,10]],
  ]
  const names=["Café da Manhã","Lanche da Manhã","Almoço","Lanche da Tarde","Jantar"]
  const complete={...structuredClone(dietPlan),meals:rows.map((row,i)=>({
    name:names[i],time:"12:00",foods:row.map(([id,g])=>foodFromCatalog(verifiedFoodCatalog.find(f=>f.row===id),g))
  }))}
  const actual=Object.fromEntries(Object.keys(numbers).map(k=>[k,Number(complete.meals.flatMap(m=>m.foods).reduce((a,f)=>a+f[k],0).toFixed(1))]))
  const target={...actual,calories:Math.round(actual.protein*4+actual.carbs*4+actual.fats*9)}
  const changed=structuredClone(complete)
  changed.meals[1].foods=[]
  changed.meals[2].foods[0]=foodFromCatalog(verifiedFoodCatalog.find(f=>f.row===3),100)
  changed.meals[4].foods[0]=foodFromCatalog(verifiedFoodCatalog.find(f=>f.row===3),130)
  const c={...scientificCalculations,finalCalories:target.calories,protein:target.protein,carbs:target.carbs,fats:target.fats}
  const f={...generated,scientificTarget:target.calories,actualMacros:actual,valuesMatch:false,macrosMatch:false}
  const profile={...quizData,goal:"ganhar-massa"}
  reset({quizData:profile,dietPlan:changed,plans:{dietPlan:changed,workoutPlan},scientificCalculations:c,finalResults:f},{userQuizData:profile})
  const u=state.records.get("users/u1"), p=state.records.get("progressPhotos/p1")
  p.currentPlansSnapshot.realDietTotals=buildDietFeedbackAudit(u).realDietTotals
  state.proposals=[ctx=>{
    assert.equal(ctx.editedPlanRepair,true)
    assert.deepEqual(ctx.emptyMeals,[1])
    for(const i of [0,1,3]){
      assert.ok(!ctx.meals[i].compatibleFoodIds.includes("taco-3"))
      assert.ok(!ctx.meals[i].compatibleFoodIds.includes("taco-561"))
      assert.ok(ctx.meals[i].compatibleFoodIds.includes("taco-533"))
      assert.ok(!ctx.meals[i].compatiblePortionIds.includes("m2f0"))
    }
    assert.ok(ctx.meals[2].compatibleFoodIds.includes("taco-3"))
    assert.ok(ctx.meals[4].compatibleFoodIds.includes("taco-561"))
    const layout=changed.meals.map((m,i)=>m.foods.map((_,j)=>"m"+i+"f"+j))
    layout[0][0]={foodId:"taco-3",grams:165} // intentionally wrong
    layout[1]=rows[1].map(([id,g])=>({foodId:"taco-"+id,grams:g}))
    layout[1][2]={foodId:"taco-561",grams:180} // another incompatible simple side
    layout[2][0]={portionId:"m2f0",grams:250}
    layout[4][0]={portionId:"m4f0",grams:230}
    return ok(layout)
  }]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  const proposed=await r.json()
  assert.match(proposed.changes.join(" "),/Café da Manhã: seleção incompatível/)
  assert.match(proposed.changes.join(" "),/Lanche da Manhã: seleção incompatível/)
  assert.equal(state.calls.length,1);assert.equal(state.auditCalls.length,1);assert.equal(state.writes.length,0)
  assert.equal((await apply(proposed.proposalToken)).status,200)
  const saved=state.records.get("users/u1")
  assert.equal(saved.dietPlan.meals.length,5);assert.equal(saved.dietPlan.meals[1].foods.length,4)
  assert.ok(saved.dietPlan.meals[0].foods.every(f=>!f.name.toLowerCase().startsWith("arroz")))
  assert.ok(saved.dietPlan.meals.every(m=>mealCulinaryErrors(m).length===0))
  assert.deepEqual(saved.scientificCalculations,c)
  for(const [key,value] of Object.entries(target)) assert.ok(Math.abs(saved.finalResults.actualMacros[key]-value)<=value*.08+.1,key)
  assert.deepEqual(saved.dietPlan,saved.plans.dietPlan)
})

test("culinary correction never introduces a food outside a restrictive or unavailable catalog",async()=>{
  const plan=structuredClone(dietPlan)
  const restriction={...quizData,dietaryRestrictions:["restricted-test"]}
  reset({quizData:restriction,dietPlan:plan,plans:{dietPlan:plan,workoutPlan}},{userQuizData:restriction})
  const invalid=ok([["m0f0",{foodId:"taco-3",grams:100}],...originalLayout.slice(1)])
  state.proposals=[invalid,invalid]
  assert.equal((await preview()).status,422)
  assert.equal(state.auditCalls.length,0);assert.equal(state.writes.length,0)
})

test("body-fat visual range is separate from quiz and persisted only for eligible adult multi-angle analysis",async()=>{
  const photos=["front","side-right"].map(type=>({photoType:type,photoUrl:`https://example.invalid/${type}.png`}))
  for (const [q,views,range,expected] of [
    [{...quizData,bodyFat:17},photos,{min:15,max:25},{min:15,max:25}],
    [{...quizData,bodyFat:17},photos,{min:18,max:19},null],
    [{...quizData,bodyFat:17},photos.slice(0,1),{min:15,max:25},null],
    [{...quizData,age:17,bodyFat:17},photos,{min:15,max:25},null],
    [{...quizData,healthConditions:["condition"]},photos,{min:15,max:25},null],
  ]){
    reset({quizData:q})
    state.analysis={...analysis,composicaoCorporal:{percentualGorduraEstimado:"99%",faixaGorduraVisual:range}}
    const r=await analyze(req({userId:"u1",photos:views}))
    assert.equal(r.status,200,await r.clone().text())
    const out=await r.json()
    assert.deepEqual(out.analysis.composicaoCorporal.faixaGorduraVisual,expected)
    assert.equal(out.analysis.composicaoCorporal.percentualGorduraEstimado,q.bodyFat?"16–20% (referência do quiz, não medida)":"Sem medida registrada")
    assert.deepEqual(state.records.get("users/u1").scientificCalculations,scientificCalculations)
  }
})

test("manual overlays are counted once and incorporated only after confirmation", async()=>{
  const {verifiedFoodCatalog,foodFromCatalog}=await load("catalog.mts")
  const known=foodFromCatalog(verifiedFoodCatalog.find(f=>f.row===488),100)
  const plan=structuredClone(dietPlan)
  plan.meals[0].foods[1]=known
  const target=Object.fromEntries(Object.keys(numbers).map(k=>[k,Number(plan.meals.flatMap(m=>m.foods).reduce((total,f)=>total+f[k],0).toFixed(1))]))
  const c={...scientificCalculations,finalCalories:target.calories,protein:target.protein,carbs:target.carbs,fats:target.fats}
  const f={...generated,scientificTarget:target.calories,actualMacros:target,valuesMatch:false,macrosMatch:false}
  const overlay={removedFoods:[{mealIndex:0,foodIndex:1,name:known.name,calories:known.calories}],addedFoods:[{mealIndex:0,name:"Adição manual de teste",calories:40,protein:10,carbs:0,fats:0}]}
  reset({dietPlan:plan,plans:{dietPlan:plan,workoutPlan},scientificCalculations:c,finalResults:f,manualDietAdjustments:overlay})
  const u=state.records.get("users/u1"), p=state.records.get("progressPhotos/p1")
  p.currentPlansSnapshot.realDietTotals=buildDietFeedbackAudit(u).realDietTotals
  p.currentPlansSnapshot.manualDietAdjustments=overlay
  state.proposals=[ctx=>{
    assert.equal(ctx.editedPlanRepair,true)
    assert.equal(ctx.portions[1].food.__unmeasuredManual,true)
    assert.equal(ctx.originalMealTotals.calories,target.calories-known.calories+40)
    return ok([["m0f0",{foodId:known.catalogId,grams:100}],...originalLayout.slice(1)])
  }]
  const r=await preview();assert.equal(r.status,200,await r.clone().text())
  assert.deepEqual(state.records.get("users/u1").manualDietAdjustments,overlay)
  const confirmed=await apply((await r.json()).proposalToken);assert.equal(confirmed.status,200,await confirmed.clone().text())
  const saved=state.records.get("users/u1")
  assert.deepEqual(saved.manualDietAdjustments,{addedFoods:[],removedFoods:[]})
  assert.deepEqual(saved.lastOptimization.previousPlans.manualDietAdjustments,overlay)
  assert.deepEqual(saved.finalResults.actualMacros,target)
})

test("a calorie gap from manual edits does not itself authorize new macros; documented evolution is independent",async()=>{
  const {hasRecordedEvolution}=await load("audit.mts")
  const priorDate="2026-12-01T11:00:00Z", assessed=Date.parse("2026-12-27T11:00:00Z")
  assert.equal(hasRecordedEvolution(qRecomp,{date:priorDate,recordedWeight:{value:74,unit:"kg"}},assessed),true)
  assert.equal(hasRecordedEvolution(qRecomp,{date:priorDate,recordedWeight:{value:75,unit:"kg"}},assessed),false)
  assert.equal(hasRecordedEvolution(qRecomp,{date:priorDate,recordedWeight:{value:74,unit:"lbs"}},assessed),false)
  const old=recompFixture()
  const u=state.records.get("users/u1")
  u.dietPlan.meals[1].foods=[]
  u.plans.dietPlan=structuredClone(u.dietPlan)
  u.finalResults.valuesMatch=false;u.finalResults.macrosMatch=false
  state.analysis={...analysis,nutritionStrategy:macroStrategy}
  const r=await analyze(req({userId:"u1",photos:[{photoType:"front",photoUrl:"https://example.invalid/test.png"}]}))
  assert.equal(r.status,200,await r.clone().text())
  assert.equal((await r.json()).nutritionStrategy.macroTargets,null)
  assert.deepEqual(u.scientificCalculations,scientificCalculations)
})

test("photo analysis rejects missing auth, another user's UID, unowned photos, external links, and duplicate angles", async () => {
  reset()
  const photo={photoType:"front",photoUrl:"https://example.invalid/test.png"}
  const rejected=[await analyze(req({userId:"u1",photos:[photo]}, "invalid")),
    await analyze(req({userId:"u2",photos:[photo]})),
    await analyze(req({userId:"u1",photos:[{...photo,photoUrl:"https://example.invalid/other-owner.png"}]})),
    await analyze(req({userId:"u1",photos:[{...photo,photoUrl:"https://external.invalid/a.png"}]})),
    await analyze(req({userId:"u1",photos:[photo,photo]}))]
  assert.deepEqual(rejected.map(r=>r.status), [401,403,404,400,400])
  assert.equal(state.calls.length,0)
  assert.equal(state.records.has("progressPhotos/new"),false)
})

test("malformed photo analysis returns failure without storing fabricated results or disclosing the model response", async () => {
  reset()
  state.rawAnalysisText = "invalid response containing sensitive synthetic material"
  const photo = {photoType:"front", photoUrl:"https://example.invalid/test.png"}
  const responses = [
    await analyze(req({userId:"u1",photos:[photo]})),
    await analyzeSingle(req({userId:"u1",...photo}))
  ]
  for (const response of responses) {
    assert.ok(response.status>=400)
    const payload = await response.json()
    assert.notEqual(payload.success, true)
    assert.equal(payload.parseError, true)
    assert.doesNotMatch(JSON.stringify(payload), /sensitive synthetic material|rawResponse/)
  }
  assert.equal(state.records.has("progressPhotos/new"), false)
})

test("comparison fails honestly on invalid response and accepts a well-formed fenced JSON response", async () => {
  reset()
  state.previousPhoto = {userId:"u1", photoType:"front", photoUrl:"https://example.invalid/older.png", createdAt:"2026-11-01T10:00:00Z"}
  const body = {userId:"u1", photoType:"front", currentPhotoUrl:"https://example.invalid/newer.png"}
  for (const raw of ["invalid sensitive synthetic content","{}"]) {
    state.rawAnalysisText=raw
    const response=await compareProgress(req(body))
    assert.equal(response.status,502)
    const payload=await response.json()
    assert.equal(payload.success,false)
    assert.equal(payload.comparison,undefined)
    assert.doesNotMatch(JSON.stringify(payload),/sensitive synthetic content/)
  }
  const sample={evolucaoGeral:"Comparação sintética", melhorias:[],areasQueProgrediriam:[],motivacao:"Mensagem sintética",proximosPassos:[],notaProgresso:"5",tempoDecorrido:"30 dias",recomendacoes:[]}
  state.rawAnalysisText="```json\n"+JSON.stringify(sample)+"\n```"
  const response=await compareProgress(req(body))
  assert.equal(response.status,200)
  assert.deepEqual((await response.json()).comparison,sample)
})

test("previous comparable photo is checked and read once; current reference is excluded from previous images", async () => {
  reset()
  const current={photoType:"front",photoUrl:"https://example.invalid/current.png"}
  const prior={photoType:"front",photoUrl:"https://example.invalid/prior.png"}
  state.previousPhoto={userId:"u1",createdAt:"2026-11-01T10:00:00Z",photos:[current,prior,prior],analysis:{}}
  const response=await analyze(req({userId:"u1",photos:[current]}))
  assert.equal(response.status,200,await response.clone().text())
  assert.deepEqual(state.photoReads,[current.photoUrl,prior.photoUrl])
  assert.deepEqual(state.photoContents[0].filter(c=>c.type==="image").map(c=>c.image),[prior.photoUrl,current.photoUrl])
  assert.deepEqual(state.records.get("progressPhotos/new").previousAnalysis.photos,[prior])
})

test("photo routes use current dated owner measurements and declared BF, not client-supplied history or another owner", async () => {
  reset({ quizData:{...quizData, currentBF:"18,5", targetBF:"15"},
    personalData:{medicalConditions:"condição sintética", allergies:"restrição sintética", email:"private-marker@example.invalid"} })
  state.records.set("users/u1/measurements/m1",{date:"2020-01-01",weight:"76",waist:"82"})
  state.records.set("users/u1/measurements/m2",{date:"2020-01-20",weight:"75",waist:"80"})
  state.records.set("users/u2/measurements/other",{date:"2020-01-20",weight:"111.123",waist:"99"})
  const photo={photoType:"front",photoUrl:"https://example.invalid/test.png"}
  const response=await analyze(req({userId:"u1",photos:[photo],measurementHistory:[{weight:"444.123"}],userQuizData:{currentBF:99}}))
  assert.equal(response.status,200,await response.clone().text())
  const result=await response.json()
  const prompt=state.calls[0]
  assert.match(prompt,/"currentPercent": 18\.5/)
  assert.match(prompt,/"targetPercent": 15/)
  assert.match(prompt,/"waist": 80/)
  assert.match(prompt,/"change": -2/)
  assert.match(prompt,/restrição sintética/)
  assert.doesNotMatch(prompt,/111\.123|444\.123|private-marker/)
  assert.equal(result.analysis.composicaoCorporal.percentualGorduraEstimado,"18,5% (informado em Meus dados, não confirmado)")
  assert.equal(result.analysis.composicaoCorporal.faixaGorduraVisual,null)
  // Correct one historic record and delete another before the next analysis.
  state.records.set("users/u1/measurements/m1",{date:"2020-01-01",weight:"77",waist:"84"})
  state.records.delete("users/u1/measurements/m2")
  const single=await analyzeSingle(req({userId:"u1",...photo}))
  assert.equal(single.status,200,await single.clone().text())
  assert.match(state.calls[1],/"weight": 77/)
  assert.doesNotMatch(state.calls[1],/"waist": 80/)
})

test("photo progress comparison receives dated records only within the comparison window", async () => {
  reset()
  state.previousPhoto={userId:"u1",photoType:"front",photoUrl:"https://example.invalid/old.png",createdAt:"2020-01-20T14:00:00Z"}
  state.records.set("users/u1/measurements/older",{date:"2019-10-01",weight:"88.123"})
  state.records.set("users/u1/measurements/newer",{date:"2020-02-01",weight:"74.123"})
  state.analysis={evolucaoGeral:"Comparação sintética",melhorias:[],areasQueProgrediriam:[],motivacao:"Mensagem sintética",proximosPassos:[],notaProgresso:"5",tempoDecorrido:"30 dias",recomendacoes:[]}
  const response = await compareProgress(req({userId:"u1",photoType:"front",currentPhotoUrl:"https://example.invalid/newer.png"}))
  assert.equal(response.status,200,await response.clone().text())
  assert.match(state.calls[0],/"weight": 74\.123/)
  assert.doesNotMatch(state.calls[0],/88\.123/)
})

test("photo analysis reads only opted-in load records belonging to authenticated owner, not client input or other users",async()=>{
  reset()
  const key="users/u1/workouts/load-progress-v1",data={version:1,enabled:true,exercises:[{key:"supino sintético",name:"Supino Sintético",records:[{date:"2020-01-20",kg:32.25,mode:"dumbbell",reps:10}]}]}
  // Stored keys are normalized (accent-insensitive), unlike display names.
  data.exercises[0].key="supino sintetico"
  state.records.set(key,data)
  state.records.set("users/u2/workouts/load-progress-v1",{version:1,enabled:true,exercises:[{key:"remada privada",name:"Remada Privada",records:[{date:"2020-01-20",kg:999,mode:"machine"}]}]})
  const photo={photoType:"front",photoUrl:"https://example.invalid/test.png"}
  const response=await analyze(req({userId:"u1",photos:[photo],loadProgress:{exercise:"INJETADO",kg:123}}))
  assert.equal(response.status,200,await response.clone().text())
  assert.match(state.calls[0],/"kg": 32\.25/)
  assert.match(state.calls[0],/"mode": "dumbbell"/)
  assert.doesNotMatch(state.calls[0],/Remada Privada|INJETADO/)
  state.records.set(key,{...data,enabled:false})
  const single=await analyzeSingle(req({userId:"u1",...photo}))
  assert.equal(single.status,200,await single.clone().text())
  assert.doesNotMatch(state.calls[1],/"kg": 32\.25|Supino Sintético/)
  assert.match(state.calls[1],/"status": "disabled"/)
  assert.deepEqual(state.records.get(key),{...data,enabled:false})
})
