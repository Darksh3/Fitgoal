// Synthetic test doubles; never contact external services.
export const state = {
  data: {}, writes: [], prompts: [], models: [], formats: [], invalidDiet: false, dietCandidate: null, foodCounts: null, invalidWorkout: false, workoutCandidate: null, mutateBeforeCommit: false, throwModel: false, adjustmentResponse:null, adjustmentLogs:[], locks: new Map(), halChanges:new Map(), modelGate:null,
}
export function reset(data = {}, options={}) {
  Object.assign(state, {data: structuredClone(data), writes: [], prompts: [], models: [], formats: [], invalidDiet:false, dietCandidate:null, foodCounts:null, invalidWorkout:false, workoutCandidate:null, mutateBeforeCommit:false, throwModel:false, adjustmentResponse:null, adjustmentLogs:[], locks:new Map(),halChanges:new Map(), modelGate:null}, options)
}
export const auth = { async verifyIdToken(token, revocation) {
  if (!["test-user","test-unverified"].includes(token)) throw new Error("invalid token")
  if (!revocation) throw new Error("missing revocation guard")
  return {uid:"u1",email_verified:token!=="test-unverified"}
}}
export const NextResponse = Response
export const admin = { firestore: { FieldValue: { serverTimestamp() { return "test-time" } } } }
export const calculateScientificCaloriesDetails = q => ({ finalCalories: q.calorieGoal, tmb: 1300, tdee: 1900 })
function snap() { return {exists:true, data:()=>structuredClone(state.data)} }
const ref = { get:async()=>snap(), collection: name => ({ add:async payload=>state.adjustmentLogs.push(structuredClone(payload)) }) }
let transactionQueue = Promise.resolve()
export const adminDb = {
 collection:(name)=>({doc(uid){
   if(name==="planGenerationLocks") return {lockUid:uid}
   if(name==="halWorkoutTimeChanges") return {halUid:uid}
   if(name!=="users"||uid!=="u1") throw new Error("wrong ref")
   return ref
 }}),
 async runTransaction(fn) {
   const operation=transactionQueue.then(async()=>{
     const updates=[]
     const lockUpdates=[]
     const halUpdates=[]
     const result=await fn({
       get:async target=>{
         if (target.halUid) return {exists:state.halChanges.has(target.halUid),data:()=>structuredClone(state.halChanges.get(target.halUid))}
         if (target.lockUid) return {exists:state.locks.has(target.lockUid),data:()=>structuredClone(state.locks.get(target.lockUid))}
         if(state.mutateBeforeCommit) state.data.quizData = {...state.data.quizData, concurrentTest:true}
         return snap()
       },
       set:(target,value)=> {
         if(target.halUid){halUpdates.push([target.halUid,structuredClone(value)]);return}
         if(!target.lockUid)throw Error("unexpected set")
         lockUpdates.push([target.lockUid,structuredClone(value)])
       },
       update:(ref,update)=>updates.push(structuredClone(update)),
     })
     for(const [uid,value] of lockUpdates) state.locks.set(uid,value)
     for(const [uid,value] of halUpdates) state.halChanges.set(uid,value)
     for(const update of updates) {
       state.writes.push(update)
       for(const [k,v] of Object.entries(update)) {
         const keys=k.split("."); let obj=state.data
         for(const key of keys.slice(0,-1)) obj=obj[key] ||= {}
         obj[keys.at(-1)]=v
       }
     }
     return result
   })
   transactionQueue=operation.catch(()=>undefined)
   return operation
 }
}
function modelResult(data) { return {choices:[{message:{content:JSON.stringify(data)}}]} }
export default class OpenAI {
 chat = { completions: { create:async (cfg,opt) => {
  const p=cfg.messages.at(-1).content
  state.prompts.push(p)
  state.models.push(cfg.model)
  state.formats.push(cfg.response_format)
  if(state.modelGate) await state.modelGate
  if(state.throwModel || opt?.signal?.aborted) throw new Error("model denied")
  const isGoal=p.includes("METAS NUTRICIONAIS EXCLUSIVAS")
  const isWorkout=!isGoal&&cfg.messages[0].content.includes("treinamento")
  if(isWorkout){
   if(state.invalidWorkout) return modelResult({days:[]})
   if(state.workoutCandidate) return modelResult(state.workoutCandidate)
   const n=+p.match(/Crie EXATAMENTE (\d+) dias/)[1]
   return modelResult({days:Array.from({length:n},(_,i)=>({day:"Dia "+(i+1),title:"Treino",focus:"Grupo",duration:"30 minutos",exercises:Array.from({length:6},(_,j)=>({name:"Exercício "+j,sets:3,reps:"8-12",rest:"60s",description:"Teste"}))}))})
  }
  if(state.invalidDiet) return modelResult({meals:[]})
  if(state.dietCandidate && typeof state.dietCandidate !== "function") return modelResult(state.dietCandidate)
  const re=isGoal?/- Calorias: ([\d.]+) kcal\/dia\n- Proteínas: ([\d.]+)g\n- Carboidratos: ([\d.]+)g\n- Gorduras: ([\d.]+)g/:/   - Calorias: ([\d.]+) kcal\n   - Proteína: ([\d.]+)g\n   - Carboidratos: ([\d.]+)g\n   - Gorduras: ([\d.]+)g/
  const m=p.match(re)
  if(!m) throw new Error("could not parse targets")
  const count=isGoal?5:+p.match(/REFEIÇÕES \((\d+)\):/)[1]
  const [,calories,protein,carbs,fats]=m.map(Number)
  const names=count===4?["Café da Manhã","Almoço","Lanche da Tarde","Jantar"]:["Café da Manhã","Lanche da Manhã","Almoço","Lanche da Tarde","Jantar","Ceia"]
  if(typeof state.dietCandidate === "function") return modelResult(state.dietCandidate({names: names.slice(0, count), totals: {calories, protein, carbs, fats}}))
  return modelResult({meals:Array.from({length:count},(_,i)=>{
   const foodCount=state.foodCounts?.[i] ?? 1
   return {name:names[i],time:"12:00",foods:Array.from({length:foodCount},(_,j)=>({name:"Alimento sintético "+(j+1),quantity:"100g",calories:calories/count/foodCount,protein:protein/count/foodCount,carbs:carbs/count/foodCount,[isGoal?"fat":"fats"]:fats/count/foodCount}))}
  })})
 } } }
}

export const openai = model => model
export async function generateText(cfg) {
  state.prompts.push(cfg.prompt)
  state.models.push(cfg.model)
  state.formats.push(cfg.response_format)
  if (state.throwModel) throw new Error("model denied")
  const response = typeof state.adjustmentResponse === "function" ? state.adjustmentResponse(state.prompts.length) : state.adjustmentResponse
  return { text: typeof response === "string" ? response : JSON.stringify(response) }
}

export async function meterAI(_uid,_feature,_model,_user,invoke){ return await invoke() }
