import test from "node:test"
import assert from "node:assert/strict"
import { acquirePlanGenerationLease, assertPlanGenerationLease, releasePlanGenerationLease, PLAN_GENERATION_LEASE_MS, PlanGenerationConflict } from "../lib/plan-generation-lease.ts"

function mockDatabase(){
  let queue=Promise.resolve()
  const records=new Map()
  const db={
    collection(name){assert.equal(name,"planGenerationLocks");return {doc:uid=>uid}},
    runTransaction(fn){
      const run=queue.then(async()=>{
        const changes=[]
        const result=await fn({
          get:async ref=>({data:()=>structuredClone(records.get(ref))}),
          set:(ref,value)=>changes.push([ref,structuredClone(value)]),
        })
        for(const [key,value] of changes)records.set(key,value)
        return result
      })
      queue=run.catch(()=>undefined)
      return run
    },
  }
  return {db,records}
}
test("transaction serializes same UID across scopes but not unrelated users",async()=>{
  const {db}=mockDatabase()
  const responses=await Promise.all([
    acquirePlanGenerationLease(db,"u1","both"),
    acquirePlanGenerationLease(db,"u1","diet"),
    acquirePlanGenerationLease(db,"u1","workout"),
    acquirePlanGenerationLease(db,"u2","both"),
  ])
  assert.equal(responses.filter(Boolean).length,2)
  assert.equal(responses[1],null);assert.equal(responses[2],null)
  await db.runTransaction(tx=>assertPlanGenerationLease(tx,responses[0]))
  await db.runTransaction(tx=>assertPlanGenerationLease(tx,responses[3]))
  await releasePlanGenerationLease(db,responses[0])
  assert.ok(await acquirePlanGenerationLease(db,"u1","diet"))
})
test("expired lease fenced; old release does not clear successor",async()=>{
  const {db,records}=mockDatabase()
  let time=1000; const clock=()=>time
  const first=await acquirePlanGenerationLease(db,"u1","diet",clock)
  time+=PLAN_GENERATION_LEASE_MS-1
  assert.equal(await acquirePlanGenerationLease(db,"u1","both",clock),null)
  time+=1
  await assert.rejects(db.runTransaction(tx=>assertPlanGenerationLease(tx,first,clock)),PlanGenerationConflict)
  const second=await acquirePlanGenerationLease(db,"u1","both",clock)
  assert.ok(second)
  await assert.rejects(db.runTransaction(tx=>assertPlanGenerationLease(tx,first,clock)),PlanGenerationConflict)
  await releasePlanGenerationLease(db,first)
  assert.equal(records.get("u1").owner,second.owner)
  await db.runTransaction(tx=>assertPlanGenerationLease(tx,second,clock))
  await releasePlanGenerationLease(db,second)
  assert.equal(records.get("u1").owner,null)
})
