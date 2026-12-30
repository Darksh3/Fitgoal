import test from "node:test"
import assert from "node:assert/strict"
import {measureAIResponse,aggregateUsage,saoPauloDay} from "../lib/ai-cost-metrics.ts"
import {readFileSync} from "node:fs"

test("uses actual model, cached prompt tokens and integer nanodollars",()=>{
  const r=measureAIResponse("gpt-4o",{model:"gpt-4o-mini-2024-07-18",usage:{prompt_tokens:1000,completion_tokens:200,prompt_tokens_details:{cached_tokens:400}}})
  assert.equal(r.nanoUsd,600*150+400*75+200*600)
  assert.equal(r.cachedTokens,400);assert.equal(r.unpricedCalls,0)
})
test("uses AI SDK total usage; image/reasoning tokens are included in provider totals rather than double counted",()=>{
  const r=measureAIResponse("gpt-5.1",{response:{modelId:"gpt-5.1-2025-11-13"},totalUsage:{inputTokens:1200,outputTokens:400,cachedInputTokens:200,reasoningTokens:100}})
  assert.equal(r.nanoUsd,1000*1250+200*125+400*10000)
})
test("unknown pricing and failed calls are not counted as free usage",()=>{
  assert.equal(measureAIResponse("future",{usage:{inputTokens:200,outputTokens:10}}).unpricedCalls,1)
  const r=measureAIResponse("gpt-4o",null,true)
  assert.equal(r.unpricedCalls,1);assert.equal(r.failedCalls,1);assert.equal(r.missingUsage,1)
  assert.equal(measureAIResponse("gpt-4o",{service_tier:"priority",usage:{inputTokens:200,outputTokens:10}}).unpricedCalls,1)
})
test("missing/invalid cache information uses undiscounted estimate and marks it",()=>{
  const r=measureAIResponse("gpt-4o",{usage:{inputTokens:100,outputTokens:2,cachedInputTokens:200}})
  assert.equal(r.unknownCacheCalls,1);assert.equal(r.nanoUsd,270000)
})
test("aggregates a user transitioning trial to paid without double-counting account",()=>{
  const a=measureAIResponse("gpt-4o-mini",{usage:{inputTokens:100,outputTokens:50,cachedInputTokens:0}})
  const b=measureAIResponse("gpt-4o-mini",{usage:{inputTokens:10,outputTokens:3,cachedInputTokens:0}})
  const report=aggregateUsage([{...a,uid:"u",day:"2026-12-30",feature:"iza_chat",cohort:"trial"},{...b,uid:"u",day:"2026-12-31",feature:"diet_generation",cohort:"paid"}])
  assert.equal(report.activeUsers,1);assert.equal(report.total.calls,2);assert.equal(report.total.nanoUsd,a.nanoUsd+b.nanoUsd);assert.equal(report.users[0].cohorts.length,2)
  assert.equal(report.cohorts.length,2);assert.equal(report.days.length,2)
})
test("Brazilian calendar day is independent of server timezone",()=>{
  assert.equal(saoPauloDay(Date.parse("2026-12-31T02:59:00Z")),"2026-12-30")
  assert.equal(saoPauloDay(Date.parse("2026-12-31T03:00:00Z")),"2026-12-31")
})
test("all known model call sites are wrapped and exercise substitution uses authenticated identity",()=>{
  for(const route of ["compare-progress","analyze-photo","analyze-photos-batch","chat","add-food-to-meal","substitute-food","substitute-exercise","generate-plans-on-demand","apply-optimization","update-goal-plan"]){
    const s=readFileSync(new URL("../app/api/"+route+"/route.ts",import.meta.url),"utf8")
    const modelCalls=s.match(/(?:generateText|chat\.completions\.create)\(\{/g)??[]
    const meteredCalls=s.match(/meterAI\([^\n]*=> (?:generateText|openai\.chat\.completions\.create)\(\{/g)??[]
    assert.ok(modelCalls.length>0,route);assert.equal(modelCalls.length,meteredCalls.length,route)
  }
  const ex=readFileSync(new URL("../app/api/substitute-exercise/route.ts",import.meta.url),"utf8")
  assert.ok(ex.indexOf("requireUser(request, claimedUserId)")<ex.indexOf("meterAI(identity.uid"))
  const admin=readFileSync(new URL("../app/api/admin/ai-costs/route.ts",import.meta.url),"utf8")
  assert.ok(admin.indexOf("await isAdminRequest()")<admin.indexOf("db.collection(usageCollection())"))
})
test("legal pricing is derived from checkout and legacy login route remains",()=>{
  const policy=readFileSync(new URL("../app/politica-assinatura/page.tsx",import.meta.url),"utf8")
  assert.match(policy,/Object.values\(PLAN_CATALOG\)/);assert.match(policy,/pagamento único não renova/);assert.match(policy,/exige autorização expressa/)
  const legacy=readFileSync(new URL("../app/auth/page.tsx",import.meta.url),"utf8")
  assert.match(legacy,/redirect\("\/login"\)/)
})

test("meter preserves provider responses and errors; only technical usage is written",async()=>{
  const {mkdtemp,writeFile,rm,copyFile}=await import("node:fs/promises")
  const {tmpdir}=await import("node:os")
  const {join}=await import("node:path")
  const {pathToFileURL}=await import("node:url")
  const dir=await mkdtemp(join(tmpdir(),"fg-meter-"))
  try{
    const source=readFileSync(new URL("../lib/ai-cost-meter.ts",import.meta.url),"utf8")
      .replace('import "server-only"','').replace('from "next/server"','from "./mock.mjs"')
      .replace('from "firebase-admin/firestore"','from "./mock.mjs"').replace('from "@/lib/firebaseAdmin"','from "./mock.mjs"')
      .replace('from "@/lib/admin-metrics"','from "./admin-metrics.mts"').replace('from "@/lib/ai-cost-metrics"','from "./ai-cost-metrics.mts"')
    await writeFile(join(dir,"meter.mts"),source)
    await copyFile(new URL("../lib/ai-cost-metrics.ts",import.meta.url),join(dir,"ai-cost-metrics.mts"))
    await copyFile(new URL("../lib/admin-metrics.ts",import.meta.url),join(dir,"admin-metrics.mts"))
    await writeFile(join(dir,"mock.mjs"),`
      export const tasks=[],writes=[]
      export const after=task=>tasks.push(task)
      export const FieldValue={increment:value=>({increment:value}),serverTimestamp:()=>({server:true})}
      export const adminDb={collection:collection=>({doc:id=>({set:async(data,options)=>writes.push({collection,id,data,options})})})}
    `)
    const {meterAI,usageCollection}=await import(pathToFileURL(join(dir,"meter.mts")))
    const {writes,tasks}=await import(pathToFileURL(join(dir,"mock.mjs")))
    const original={text:"not persisted",usage:{inputTokens:20,outputTokens:10,cachedInputTokens:0}}
    const user={subscriptionStatus:"active",subscriptionExpiresAt:"2030-01-01",plan:"trial",email:"private@example.invalid"}
    assert.equal(await meterAI("u1","iza_chat","gpt-4o-mini",user,async()=>original),original)
    await assert.rejects(meterAI("u1","iza_chat","gpt-4o-mini",user,async()=>{throw Error("provider failure")}),/provider failure/)
    for(const task of tasks)await task()
    assert.equal(writes.length,2);assert.equal(writes[0].collection,usageCollection())
    assert.equal(writes[0].data.cohort,"trial");assert.equal(writes[0].data.calls.increment,1)
    assert.equal(writes[1].data.unpricedCalls.increment,1)
    assert.doesNotMatch(JSON.stringify(writes),/not persisted|private@example|provider failure/)
  }finally{await rm(dir,{recursive:true,force:true})}
})
