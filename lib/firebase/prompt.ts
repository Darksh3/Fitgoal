import "server-only"
import { adminDb } from "@/lib/firebaseAdmin"
import { Timestamp, type Firestore } from "firebase-admin/firestore"
import type { PromptTemplate, PromptFixture, PromptTestResult, PromptUsageLog, AuditLog } from "@/lib/schemas/prompt"

function database(): Firestore {
  if (!adminDb) throw new Error("Banco indisponível.")
  return adminDb
}
function clean<T>(data:T):T {
  return Object.fromEntries(Object.entries(data as object).filter(([,v])=>v!==undefined)) as T
}
function serial<T>(data:T):T {
  // Return plain data through React server actions, including timestamps.
  return JSON.parse(JSON.stringify(data)) as T
}
async function create<T extends {id:string}>(collection:string,data:Omit<T,"id">):Promise<T>{
  const ref=database().collection(collection).doc()
  const record=clean({...data,id:ref.id}) as T
  await ref.create(record)
  return serial(record)
}
export async function createPromptTemplate(data:Omit<PromptTemplate,"id">){
  const db=database()
  const keyRef=db.collection("prompt-template-keys").doc(encodeURIComponent(data.key))
  const ref=db.collection("prompt-templates").doc()
  const template=clean({...data,id:ref.id})
  await db.runTransaction(async tx=>{
    const existing=await tx.get(keyRef)
    const prior=await tx.get(db.collection("prompt-templates").where("key","==",data.key).limit(1))
    if(existing.exists||!prior.empty)throw new Error("Identificador já existente.")
    tx.create(keyRef,{id:ref.id,key:data.key})
    tx.create(ref,template)
  })
  return serial(template)
}
export async function getPromptTemplate(id:string):Promise<PromptTemplate|null>{
  const snap=await database().collection("prompt-templates").doc(id).get()
  return snap.exists?serial({...snap.data(),id:snap.id} as PromptTemplate):null
}
export async function getPromptByKey(key:string,status:"published"|"draft"="published"):Promise<PromptTemplate|null>{
  const snap=await database().collection("prompt-templates").where("key","==",key).get()
  const records=snap.docs.map(d=>({...d.data(),id:d.id} as PromptTemplate)).filter(d=>d.status===status).sort((a,b)=>b.version-a.version)
  return records[0]?serial(records[0]):null
}
export async function listPromptTemplates(category?:string,status?:string){
  const snap=await database().collection("prompt-templates").limit(1000).get()
  return serial(snap.docs.map(d=>({...d.data(),id:d.id} as PromptTemplate)).filter(d=>(!category||d.category===category)&&(!status||d.status===status)))
}
export async function updatePromptTemplate(id:string,updates:Partial<PromptTemplate>){
  const db=database(),ref=db.collection("prompt-templates").doc(id)
  await db.runTransaction(async tx=>{
    const snap=await tx.get(ref)
    if(!snap.exists||snap.data()?.status!=="draft"||updates.key&&updates.key!==snap.data()?.key)throw new Error("Somente rascunhos podem ser alterados.")
    const {name,category,description,template_text,variables_schema_json,tags}=updates
    tx.update(ref,clean({name,category,description,template_text,variables_schema_json,tags,updated_at:Timestamp.now()}))
  })
}
export async function publishPromptTemplate(id:string,publishedBy:string){
  const db=database(),ref=db.collection("prompt-templates").doc(id)
  await db.runTransaction(async tx=>{
    const snap=await tx.get(ref)
    if(!snap.exists||snap.data()?.status!=="draft")throw new Error("Somente rascunhos podem ser publicados.")
    tx.update(ref,{status:"published",published_at:Timestamp.now(),published_by:publishedBy})
  })
}
export async function createPromptFixture(data:Omit<PromptFixture,"id">){return create<PromptFixture>("prompt-fixtures",data)}
export async function getFixturesByPromptKey(promptKey:string){
  const snap=await database().collection("prompt-fixtures").where("prompt_key","==",promptKey).limit(200).get()
  return serial(snap.docs.map(d=>({...d.data(),id:d.id} as PromptFixture)))
}
export async function savePromptTestResult(data:Omit<PromptTestResult,"id">){return create<PromptTestResult>("prompt-test-results",data)}
export async function logPromptUsage(data:Omit<PromptUsageLog,"id">){return create<PromptUsageLog>("prompt-usage-logs",data)}
export async function getPromptUsageLogs(promptKey:string,days=7){
  const snap=await database().collection("prompt-usage-logs").where("prompt_key","==",promptKey).limit(1000).get()
  const start=Date.now()-days*86400000
  return serial(snap.docs.map(d=>({...d.data(),id:d.id} as PromptUsageLog)).filter(d=>d.created_at?.toMillis?.()>=start))
}
export async function createAuditLog(data:Omit<AuditLog,"id">){return create<AuditLog>("audit-logs",data)}
export async function getAuditLogsByEntity(entityType:string,entityId:string){
  const snap=await database().collection("audit-logs").where("entity_id","==",entityId).limit(200).get()
  return serial(snap.docs.map(d=>({...d.data(),id:d.id} as AuditLog)).filter(d=>d.entity_type===entityType).sort((a,b)=>(b.created_at?.toMillis?.()||0)-(a.created_at?.toMillis?.()||0)))
}
