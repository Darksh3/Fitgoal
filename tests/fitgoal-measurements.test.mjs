import assert from "node:assert/strict"
import test, { after } from "node:test"
import { mkdtemp, readFile, writeFile, copyFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

import {
  emptyMeasurements, formatMeasurementDate, measurementContextFromRecords, parseDeclaredBodyFat,
  relevantProgressProfile, sanitizeMeasurementRecord, validateMeasurementInput, validMeasurementId,
} from "../lib/measurement-history.ts"

const today = "2026-12-30"
test("measurements validate dates, units, explicit positive numeric fields and discard unrelated data", () => {
  const invalid = [{ date:"2026-12-31", weight:"75" }, {date:"2026-02-30", weight:"75"}, {date:today}, {date:today, weight:-1}, {date:today, waist:" 80cm "}, {date:today, weight:true}, {date:today, weight:"1e3"}]
  for (const item of invalid) assert.equal(validateMeasurementInput(item, today).success, false)
  assert.deepEqual(validateMeasurementInput({date:today,weight:"74,5",waist:79,unknown:12,uid:"u2"},today), {
    success:true, values:{...emptyMeasurements(today), weight:"74.5", waist:"79"},
  })
  assert.equal(sanitizeMeasurementRecord("old",{date:today,weight:"",calf:"oops",waist:"81"},today).calf,"")
  assert.equal(formatMeasurementDate("2020-01-02"),"02/01/2020")
  assert.equal(validMeasurementId("../other"),false)
})

test("numeric changes reflect distinct dated records, ignore invalid or future records and tolerate missing fields", () => {
  const record = (id,date,values)=>({...emptyMeasurements(date), id, ...values})
  const rows=[
    record("same-date","2026-12-30",{waist:"83",weight:"74"}),
    record("same-date-older","2026-12-30",{waist:"99",leftArm:"38"}),
    record("middle","2026-12-20",{waist:"84"}),
    record("early","2026-12-10",{waist:"85",weight:"75",leftArm:"37"}),
    record("future","2026-12-31",{waist:"60"}),
    record("invalid","2026-12-09",{weight:"wrong"}),
  ]
  const context = measurementContextFromRecords(rows,today)
  assert.equal(context.status,"available")
  assert.equal(context.records.length,3)
  assert.deepEqual(context.trends.find(t=>t.field==="waist"),{field:"waist",unit:"cm",first:{date:"2026-12-10",value:85},latest:{date:today,value:83},change:-2,days:20})
  assert.equal(context.trends.find(t=>t.field==="weight").unit,"kg")
  assert.equal(context.records[0].values.leftArm,38)
  assert.equal(measurementContextFromRecords(rows,today,"2026-12-29").trends.length,0)
  assert.equal(measurementContextFromRecords([],today).status,"no_records")
})

test("declared BF values are distinct from quiz range, not clinical measurements; minors' optional BF numbers withheld",()=>{
  const result = relevantProgressProfile({quizData:{age:"26",currentBF:"18",targetBF:"0,13",bodyFat:21},personalData:{
    medicalConditions:"teste", allergies:"alergia",email:"never-send@example.invalid",phone:"0",
  }})
  assert.equal(result.bodyFat.currentPercent,18)
  assert.equal(result.bodyFat.targetPercent,13)
  assert.equal(result.restrictionsFromProfile.allergies,"alergia")
  assert(!JSON.stringify(result).includes("never-send"))
  assert.equal(relevantProgressProfile({quizData:{age:16,currentBF:18,targetBF:12}}).bodyFat.currentPercent,null)
  assert.equal(parseDeclaredBodyFat("12%"),null)
  assert.equal(parseDeclaredBodyFat(101),null)
})

const root = fileURLToPath(new URL("../", import.meta.url))
const temp = await mkdtemp(join(tmpdir(), "fitgoal-measurements-test-"))
after(() => rm(temp, {recursive:true,force:true}))
await copyFile(join(root,"lib/measurement-history.ts"),join(temp,"history.mts"))
const transform = async (src,dst,changes)=>{
  let source = await readFile(join(root,src),"utf8")
  for (const [from,to] of changes) source=source.replaceAll(from,to)
  await writeFile(join(temp,dst),source)
}
await writeFile(join(temp,"mock.mjs"),`
export const state = { records:new Map(), requests:[], counter:0 }
export const auth = { verifyIdToken: async token => { if(!["u1","u2"].includes(token)) throw Error("unauthorized"); return {uid:token} } }
export const FieldValue = {serverTimestamp:()=>"timestamp"}
const snap=(key)=>({id:key.split("/").at(-1),key,exists:state.records.has(key),data:()=>structuredClone(state.records.get(key))})
const doc=(key)=>({key,get:async()=>snap(key),collection:name=>collection(key+"/"+name)})
function collection(path) {
  state.requests.push(path)
  let cursor=null; let limit=Infinity
  const obj = {
    doc:id=>doc(path+"/"+id),
    add:async value=>{const id="new"+(++state.counter);state.records.set(path+"/"+id,structuredClone(value));return{id}},
    orderBy(){return obj},
    startAfter(prev){ cursor=prev.id; return obj },
    limit(n){limit=n; return obj},
    async get(){
      let docs=[...state.records.keys()].filter(key=>key.startsWith(path+"/")&&!key.slice(path.length+1).includes("/")).map(snap).sort((a,b)=>String(b.data().date).localeCompare(String(a.data().date)))
      if(cursor)docs=docs.slice(docs.findIndex(d=>d.id===cursor)+1)
      return {docs:docs.slice(0,limit)}
    },
  }
  return obj
}
export const adminDb = {
   collection,
   async runTransaction(fn){
     return fn({get:async r=>snap(r.key),delete:r=>state.records.delete(r.key),update:(r,v)=>state.records.set(r.key,{...state.records.get(r.key),...v})})
   },
}
`)
await transform("lib/require-user.ts","auth.mts",[["@/lib/firebaseAdmin","./mock.mjs"]])
await transform("app/api/measurements/route.ts","api.mts",[
  ["@/lib/measurement-history","./history.mts"],["@/lib/require-user","./auth.mts"],["@/lib/firebase-admin","./mock.mjs"],["firebase-admin/firestore","./mock.mjs"],
])
await transform("lib/measurement-history-server.ts","history-server.mts",[["@/lib/measurement-history","./history.mts"]])
const load=path=>import(pathToFileURL(join(temp,path)).href)
const api=await load("api.mts")
const {readMeasurementContext}=await load("history-server.mts")
const {state,adminDb}=await load("mock.mjs")
const request=(method,token,body,query="")=>new Request("https://fitgoal.invalid/api/measurements"+query,{method,headers:{...(token?{Authorization:"Bearer "+token}:{}),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})})

test("CRUD uses authenticated owner, validates input and cannot mutate another user's record",async()=>{
  state.records=new Map([["users/u2/measurements/other",{date:"2020-12-10",weight:"60"}]])
  assert.equal((await api.GET(request("GET",null))).status,401)
  assert.equal((await api.POST(request("POST","u1",{measurements:{date:"2100-01-01",weight:"70"}}))).status,400)
  const created=await api.POST(request("POST","u1",{measurements:{date:"2020-12-10",weight:"75",uid:"u2"}}))
  assert.equal(created.status,201)
  const {id}=await created.json()
  assert(state.records.has("users/u1/measurements/"+id))
  assert.equal((await api.PATCH(request("PATCH","u1",{id:"other",uid:"u2",measurements:{date:"2020-12-10",weight:999}}))).status,404)
  assert.equal((await api.DELETE(request("DELETE","u1",{id:"other",uid:"u2"}))).status,404)
  assert.equal(state.records.get("users/u2/measurements/other").weight,"60")
  const edited=await api.PATCH(request("PATCH","u1",{id,measurements:{date:"2020-12-15",weight:"74"}}))
  assert.equal(edited.status,200)
  const list=await api.GET(request("GET","u1"))
  assert.equal(list.headers.get("cache-control"),"private, no-store")
  assert.deepEqual((await list.json()).records.map(r=>[r.id,r.weight]),[[id,"74"]])
  const context=await readMeasurementContext(adminDb,"u1")
  assert.equal(context.records[0].values.weight,74)
  assert.equal((await api.DELETE(request("DELETE","u1",{id}))).status,200)
  assert.equal((await readMeasurementContext(adminDb,"u1")).status,"no_records")
  assert.equal((await api.PATCH(request("PATCH","u1",{id,measurements:{date:"2020-12-15",weight:"74"}}))).status,404)
  assert.equal((await readMeasurementContext(null,"u1")).status,"unavailable")
})

test("history pagination and cursor are owner-scoped",async()=>{
  state.records=new Map([["users/u2/measurements/xyz",{date:"2020-11-01",weight:"65"}]])
  for(let i=0;i<55;i++)state.records.set("users/u1/measurements/a"+i,{date:"2020-12-01",weight:"70"})
  const page=await (await api.GET(request("GET","u1"))).json()
  assert.equal(page.records.length,50)
  assert(page.nextCursor)
  const next=await (await api.GET(request("GET","u1",null,"?cursor="+page.nextCursor))).json()
  assert.equal(next.records.length,5)
  assert.equal(next.nextCursor,null)
  assert.equal((await api.GET(request("GET","u1",null,"?cursor=xyz"))).status,409)
})
