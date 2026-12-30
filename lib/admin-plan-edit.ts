// Server-only administrative editor. Input is a layout of existing portions
// and catalogue IDs, never arbitrary nutritional values or entitlement fields.
import { dietPlanDigest } from "@/lib/diet-feedback-receipt"
import { effectiveDietForRepair } from "@/lib/plan-feedback-audit"
import { allowedFoodsForProfile, foodFromCatalog, foodRestrictionProfile, restrictedDietErrors, sanitizeRestrictedDiet, restrictionEntries } from "@/lib/verified-food-catalog"
import { explicitFoodWeightGrams, flexibleMealEnergyRange, getMealCountByGoal, getMealFoodLimit, isRicePortion, mealCompositionErrors, mealCulinaryErrors, validateAndCalculateDiet, parseFoodNutrition, withinNutritionTarget, DIET_FEEDBACK_TOLERANCE, NUTRITION_TARGET_TOLERANCE, workoutExerciseKind, countWorkoutExercises, MAX_CORE_COMPLEMENTS, MAX_TREADMILL_COMPLEMENTS, type NutritionTotals } from "@/lib/plan-optimization-rules"
import { isoDate } from "@/lib/admin-metrics"

export type PlanKind="dietPlan"|"workoutPlan"
export class AdminEditError extends Error { status:number; constructor(message:string,status=422){super(message);this.status=status} }
const fail=(message:string,status=422):never=>{throw new AdminEditError(message,status)}
const keys=["calories","protein","carbs","fats"] as const
const copy=<T>(v:T):T=>JSON.parse(JSON.stringify(v))
const same=(a:unknown,b:unknown)=>dietPlanDigest(a)===dietPlanDigest(b)
const vector=(f:(k:typeof keys[number])=>number):NutritionTotals=>Object.fromEntries(keys.map(k=>[k,Number(f(k).toFixed(4))])) as NutritionTotals
const sum=(foods:any[]):NutritionTotals=>vector(k=>foods.reduce((n,f)=>{
  const value=parseFoodNutrition(k==="fats"?f?.fats??f?.fat:f?.[k],k)
  if(value===null)fail("Existem alimentos sem valores nutricionais verificáveis.")
  return n+value!
},0))
const nameKey=(v:unknown)=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()
export function adminPlanRevision(user:any,kind:PlanKind){
  return dietPlanDigest({direct:user[kind]??null,nested:user.plans?.[kind]??null,quiz:user.quizData??null,personalData:user.personalData??null,
    ...(kind==="dietPlan"?{adjustments:user.manualDietAdjustments??null,calculations:user.scientificCalculations??null,results:user.finalResults??null}:{})})
}
function reviewProfile(user:any,kind:PlanKind){
  const q=user.quizData??{}, p=user.personalData??{}, age=Number(q.age)
  const restriction=foodRestrictionProfile(q,{allergies:p.allergies})
  const isFoodOnly=(v:unknown)=>kind==="dietPlan"&&restriction.active&&!restriction.unresolved.length&&typeof q.allergyDetails==="string"&&v===q.allergyDetails
  if(!Number.isFinite(age)||age<18||!Array.isArray(q.healthConditions)||q.healthConditions.some((v:unknown)=>typeof v!=="string"||v.trim()&&!isFoodOnly(v))||restrictionEntries(p.medicalConditions).length)
    fail("Este perfil precisa de revisão profissional antes da edição.")
  if(user.plans!=null&&(typeof user.plans!=="object"||Array.isArray(user.plans)))fail("Estrutura de planos inválida.")
  return q
}
function originalPlan(user:any,kind:PlanKind){
  const direct=user[kind],nested=user.plans?.[kind]
  const field=kind==="dietPlan"?"meals":"days"
  const valid=(v:any)=>Array.isArray(v?.[field])&&v[field].length>0
  if(valid(direct)&&valid(nested)&&!same(direct,nested))fail("As duas versões do plano estão divergentes. Sincronize o plano antes de editá-lo.",409)
  const plan=[direct,nested].find(valid)
  if(!plan)fail("Não existe plano registrado na conta.")
  return plan
}
function dietBase(user:any){
  const q=reviewProfile(user,"dietPlan"),raw=originalPlan(user,"dietPlan"), p=user.personalData??{}
  const restrictions=foodRestrictionProfile(q,{allergies:p.allergies})
  if(restrictions.unresolved.length)fail("Revise as restrições alimentares não identificadas.")
  const allowed=allowedFoodsForProfile(q,{allergies:p.allergies})
  if(!allowed.length)fail("O perfil alimentar não possui catálogo compatível.")
  const c=user.scientificCalculations,f=user.finalResults
  if(!c||!f||f.scientificTarget!==c.finalCalories||!isoDate(c.calculatedAt)||!isoDate(f.generatedAt)||Date.parse(isoDate(c.calculatedAt)!)>Date.parse(isoDate(f.generatedAt)!))fail("Gere um plano com metas nutricionais válidas antes de editar.")
  const full={calories:Number(c.finalCalories),protein:Number(c.protein),carbs:Number(c.carbs),fats:Number(c.fats)}
  if(keys.some(k=>!Number.isFinite(full[k])||full[k]<=0)||Math.abs(full.calories-(4*full.protein+4*full.carbs+9*full.fats))>full.calories*.02||
     !keys.every(k=>typeof f.actualMacros?.[k]==="number"&&withinNutritionTarget(f.actualMacros[k],full[k],DIET_FEEDBACK_TOLERANCE)))fail("Metas e resultados nutricionais registrados precisam de revisão.")
  // Retain the existing daily energy target; never prescribe a reduction or
  // infer an energy target from a photo. Preserve established energy floors.
  if(!Number.isFinite(Number(c.tmb))||Number(c.tmb)<=0||full.calories<Math.round(Number(c.tmb)*1.1))fail("O cálculo energético registrado precisa de revisão profissional.")
  if(!Array.isArray(raw.supplements))fail("Revise a suplementação registrada.")
  const wants=q.wantsSupplement||q.supplement
  if(!["sim","nao"].includes(wants)||(wants==="sim"&&(!q.supplementType||!raw.supplements.length))||(wants==="nao"&&raw.supplements.length)||(restrictions.active&&raw.supplements.length))fail("Revise a suplementação e as restrições registradas.")
  const supplement=sum(raw.supplements)
  const target=vector(k=>full[k]-supplement[k])
  const supplementFields={calories:"supplementCalories",protein:"supplementProtein",carbs:"supplementCarbs",fats:"supplementFats"}
  if(keys.some(k=>target[k]<=0||!Number.isFinite(Number(c[supplementFields[k]]??0))||Math.abs(supplement[k]-Number(c[supplementFields[k]]??0))>.0001))fail("A suplementação diverge das metas registradas.")
  const count=getMealCountByGoal(q.goal).count
  if(raw.meals.length!==count||raw.meals.some((m:any)=>!Array.isArray(m.foods)||m.foods.length>30))fail("Estrutura de refeições inválida.")
  if((user.manualDietAdjustments?.addedFoods??[]).some((f:any)=>!Number.isInteger(f?.mealIndex)||f.mealIndex<0||f.mealIndex>=count))fail("Existe uma edição manual sem refeição identificada.")
  return {q,p,raw,original:effectiveDietForRepair(raw,user.manualDietAdjustments),c,f,full,target,supplement,allowed,count}
}
export function adminDietEditor(user:any){
  try{const base=dietBase(user);return {revision:adminPlanRevision(user,"dietPlan"),editable:true,plan:base.original,target:base.full,catalog:base.allowed.map(({id,name,maxGrams})=>({id,name,maxGrams:maxGrams??500}))}}
  catch(e){return {editable:false,reason:e instanceof AdminEditError?e.message:"Plano precisa de revisão antes de editar."}}
}
function resize(food:any,grams:unknown){
  const old=explicitFoodWeightGrams(food?.quantity)
  if(!old||typeof grams!=="number"||!Number.isSafeInteger(grams)||grams<1||grams>Math.min(500,Math.floor(old*3),isRicePortion(food)?300:500))fail("Informe uma quantidade válida em gramas ou use um alimento do catálogo.")
  if(old===grams)return copy(food)
  const result={...copy(food),quantity:grams+"g",...vector(k=>sum([food])[k]*Number(grams)/old!)}
  delete result.fat
  return result
}
export function editAdminDiet(uid:string,user:any,layout:unknown){
  const b=dietBase(user), candidate=copy(b.original)
  if(!Array.isArray(layout)||layout.length!==b.count)fail("Mantenha as refeições e a ordem do plano.")
  for(let i=0;i<b.count;i++){
    const row=(layout as any[])[i],meal=candidate.meals[i],used=new Set<number>(),ids=new Set<string>()
    if(!Array.isArray(row)||!row.length||row.length>getMealFoodLimit(meal.name))fail("Refeição "+(i+1)+": quantidade de alimentos inválida.")
    meal.foods=row.map((entry:any)=>{
      if(!entry||typeof entry!=="object"||Array.isArray(entry))fail("Alimento inválido.")
      if(Number.isInteger(entry.index)&&Object.keys(entry).every(k=>["index","grams"].includes(k))){
        const original=b.original.meals[i].foods[entry.index]
        if(!original||used.has(entry.index)||original.__unmeasuredManual)fail("Porção registrada inválida ou sem peso. Substitua por uma referência do catálogo.")
        used.add(entry.index)
        return entry.grams===undefined?copy(original):resize(original,entry.grams)
      }
      if(Object.keys(entry).some(k=>!["foodId","grams"].includes(k))||typeof entry.foodId!=="string"||ids.has(entry.foodId))fail("Selecione um alimento permitido, sem duplicar a referência.")
      const entryFood=b.allowed.find(f=>f.id===entry.foodId)
      if(!entryFood)fail("O alimento não pertence ao catálogo permitido ao cliente.")
      ids.add(entry.foodId)
      try{return foodFromCatalog(entryFood!,entry.grams)}catch{fail("Quantidade de alimento inválida. Confira o limite do catálogo.")}
    })
    const errs=[...mealCompositionErrors(meal),...mealCulinaryErrors(meal)]
    if(errs.length)fail(errs.join(" "))
    for(const [term,max] of [["aveia",60],["granola",50],["pao",70]] as const){
      const foods=meal.foods.filter((f:any)=>nameKey(f.name).split(" ").includes(term))
      const weights=foods.map((f:any)=>explicitFoodWeightGrams(f.quantity))
      if(weights.some((n:unknown)=>n===null)||weights.reduce((n:number,v:number)=>n+v,0)>max)fail("O limite da porção por refeição foi ultrapassado.")
    }
    const local=sum(meal.foods), range=flexibleMealEnergyRange(b.target.calories)
    if(local.calories<range.min||local.calories>range.max)fail("Distribua as porções entre as refeições de forma equilibrada.")
    if(!same(meal.foods,b.original.meals[i].foods)){
      if(Array.isArray(meal.alternatives))meal.alternatives=[]
      if(meal.emergencyOption)meal.emergencyOption={swap:"Revisar opção de emergência",notes:"A alternativa anterior não foi validada para esta refeição."}
    }
  }
  if(candidate.meals.every((m:any,i:number)=>same(m.foods,b.original.meals[i].foods)))fail("Nenhum alimento ou quantidade foi alterado.")
  const restrictionErrors=restrictedDietErrors(candidate,b.q,{allergies:b.p.allergies})
  if(restrictionErrors.length)fail(restrictionErrors.join(" "))
  const weight=Number(b.q.currentWeight??b.q.weight),days=Number(b.q.trainingDays??b.q.trainingDaysPerWeek)
  const female=/fem|mulher/i.test(String(b.q.gender??"")),male=/masc|homem/i.test(String(b.q.gender??""))
  if(!Number.isFinite(weight)||weight<=0||!Number.isInteger(days)||days<1||days>7||(!female&&!male))fail("Confira peso, frequência e dados do perfil antes de validar.")
  const floor=Math.max(female?(days>=4?1400:1200):(days>=4?1600:1400),Math.round(Number(b.c.tmb)*1.1))
  const minimums={calories:Math.max(0,floor-b.supplement.calories),protein:Math.max(0,Math.round(weight*(female?1.6:1.8))-b.supplement.protein),carbs:Math.max(0,50-b.supplement.carbs),...(female?{fats:Math.max(0,Math.round(weight*.8)-b.supplement.fats)}:{})}
  const validation=validateAndCalculateDiet(candidate,b.count,b.target,minimums,NUTRITION_TARGET_TOLERANCE)
  if(!validation.isValid||!validation.totals)fail("Plano não validado: "+validation.errors.slice(0,4).join(" "))
  const totals=validation.totals!,actual=vector(k=>Number((totals[k]+b.supplement[k]).toFixed(1)))
  // Reconcile only real nutrient changes; credit is not food. First apply
  // the existing gap, then account for releases/spending and re-cap globally.
  const before=sum(b.original.meals.flatMap((m:any)=>m.foods))
  const remaining=vector(k=>Math.max(0,b.target[k]-before[k]))
  const balances=b.original.meals.map((m:any,i:number)=>{
    const old=sum(m.foods),next=sum(candidate.meals[i].foods)
    return vector(k=>{const prior=Math.min(remaining[k],parseFoodNutrition(m.macroCredit?.[k],k)??0);remaining[k]-=prior;return prior+old[k]-next[k]})
  })
  for(const k of keys){
    let debit=balances.reduce((n:number,m:NutritionTotals)=>n+Math.max(0,-m[k]),0),cap=Math.max(0,b.target[k]-totals[k])
    for(const balance of balances){const credit=Math.max(0,balance[k]),spent=Math.min(credit,debit);debit-=spent;balance[k]=Number(Math.min(cap,credit-spent).toFixed(4));cap-=balance[k]}
  }
  candidate.meals.forEach((m:any,i:number)=>{m.macroCredit=balances[i]})
  sanitizeRestrictedDiet(candidate,b.q,{allergies:b.p.allergies})
  candidate.totalDailyCalories=Math.round(totals.calories)+" kcal"
  candidate.totalProtein=Number(totals.protein.toFixed(1))+"g"
  candidate.totalCarbs=Number(totals.carbs.toFixed(1))+"g"
  candidate.totalFats=Number(totals.fats.toFixed(1))+"g"
  return {plan:candidate,extra:{manualDietAdjustments:{addedFoods:[],removedFoods:[]},finalResults:{...b.f,actualGenerated:Math.round(actual.calories)+" kcal",actualMacros:actual,valuesMatch:true,macrosMatch:true,optimizationReceipt:null,generatedAt:new Date().toISOString()}}}
}

// Only mechanically equivalent, known movements are offered. Alternatives
// require the equipment indicated in the quiz; no fabricated exercise media.
const families=[
  {equipment:"gym",names:["Supino reto","Supino reto com barra","Supino reto com halteres","Supino inclinado com halteres"],choices:[["Supino reto com halteres","Em banco firme, empurre os halteres com controle."],["Supino inclinado com halteres","Em banco inclinado, empurre os halteres com controle."]]},
  {equipment:"gym",names:["Peck Deck","Voador","Cross over","Crossover","Crucifixo com halteres"],choices:[["Peck Deck","Ajuste a máquina e aproxime as alças com controle."],["Cross over","Aproxime os cabos de maneira controlada."]]},
  {equipment:"gym",names:["Puxada na frente","Puxada na polia alta","Puxada frontal","Puxada frontal com pegada aberta","Puxada frontal com pegada neutra"],choices:[["Puxada frontal com pegada aberta","Puxe a barra à frente, em amplitude confortável."],["Puxada frontal com pegada neutra","Puxe o acessório em direção ao peito de forma controlada."]]},
  {equipment:"gym",names:["Remada baixa","Remada baixa na máquina","Remada baixa na polia","Remada curvada com barra"],choices:[["Remada baixa na polia","Puxe o cabo em direção ao abdômen, mantendo o tronco estável."],["Remada baixa na máquina","Ajuste o apoio e puxe as alças de forma controlada."]]},
  {equipment:"gym",names:["Tríceps na polia alta","Tríceps na polia baixa","Tríceps pulley","Tríceps na polia","Tríceps na polia com corda"],choices:[["Tríceps na polia alta","Estenda os cotovelos de maneira controlada."],["Tríceps na polia com corda","Estenda os cotovelos mantendo o tronco estável."]]},
  {equipment:"gym",names:["Rosca direta","Rosca direta com barra","Rosca direta com halteres","Rosca cabo","Rosca Scott"],choices:[["Rosca direta com halteres","Flexione os cotovelos sem balançar o tronco."],["Rosca cabo","Flexione os cotovelos na polia baixa de forma controlada."]]},
  {equipment:"gym",names:["Leg Curl","Mesa flexora","Cadeira flexora","Flexora deitada"],choices:[["Cadeira flexora","Ajuste a máquina e flexione os joelhos de forma controlada."],["Mesa flexora","Ajuste a máquina e flexione os joelhos de forma controlada."]]},
]
function alternatives(ex:any,q:any){
  const equipment=Array.isArray(q.equipment)?q.equipment:[q.equipment]
  if(workoutExerciseKind(ex)!=="principal"||!equipment.some((e:unknown)=>["gym","academia"].includes(String(e))))return []
  const family=families.find(f=>f.names.some(n=>nameKey(n)===nameKey(ex.name)))
  return (family?.choices??[]).filter(([name])=>nameKey(name)!==nameKey(ex.name)).map(([name,description])=>({name,description}))
}
function workoutBase(user:any){
  const q=reviewProfile(user,"workoutPlan"),plan=originalPlan(user,"workoutPlan")
  const expected=Number(q.trainingDays??q.trainingDaysPerWeek)
  if(!Number.isInteger(expected)||expected<1||expected>7||plan.days.length!==expected||(q.trainingDays!=null&&q.trainingDaysPerWeek!=null&&Number(q.trainingDays)!==Number(q.trainingDaysPerWeek))||plan.days.some((d:any)=>!Array.isArray(d.exercises)||!d.exercises.length||d.exercises.length>30))fail("Confira a frequência e a estrutura do treino registrado.")
  return {q,plan}
}
export function adminWorkoutEditor(user:any){
  try{const {q,plan}=workoutBase(user);return {editable:true,revision:adminPlanRevision(user,"workoutPlan"),alternatives:plan.days.map((d:any)=>d.exercises.map((ex:any)=>alternatives(ex,q)))}}
  catch(e){return {editable:false,reason:e instanceof AdminEditError?e.message:"Confira o treino antes de editar."}}
}
const range=(v:unknown,unit:"reps"|"seconds")=>{
  const m=String(v??"").trim().match(unit==="reps"?/^(\d+)(?:\s*[-–a]\s*(\d+))?\s*(?:reps?|repetições)?$/i:/^(\d+)(?:\s*[-–a]\s*(\d+))?\s*(?:s|seg|segundos)?$/i)
  if(!m)return null
  const lo=Number(m[1]),hi=Number(m[2]??m[1])
  return lo>0&&hi>=lo?{lo,hi}:null
}
export function editAdminWorkout(user:any,layout:unknown){
  const {q,plan}=workoutBase(user),next=copy(plan)
  if(!Array.isArray(layout)||layout.length!==plan.days.length)fail("Mantenha os dias registrados.")
  for(let i=0;i<plan.days.length;i++){
    const day=plan.days[i],row=(layout as any[])[i]
    if(!Array.isArray(row)||row.length!==day.exercises.length)fail("Mantenha a estrutura dos exercícios do dia.")
    next.days[i].exercises=row.map((edit:any,j:number)=>{
      const ex=day.exercises[j]
      if(!edit||typeof edit!=="object"||Object.keys(edit).some(k=>!["name","sets","reps","rest"].includes(k)))fail("Edição de exercício inválida.")
      const unchanged=edit.name===ex.name&&String(edit.sets)===String(ex.sets)&&String(edit.reps)===String(ex.reps)&&String(edit.rest)===String(ex.rest)
      if(unchanged)return copy(ex)
      if(workoutExerciseKind(ex)==="treadmill")fail("A edição de cardio requer revisão específica.")
      const sets=Number(edit.sets),prior=Number(ex.sets)
      const timed=/\d\s*(s|seg|segundos)\b/i.test(String(ex.reps)),unit=timed?"seconds":"reps"
      const reps=range(edit.reps,unit),oldReps=range(ex.reps,unit),rest=range(edit.rest,"seconds"),oldRest=range(ex.rest,"seconds")
      if(!Number.isInteger(prior)||!Number.isInteger(sets)||sets<1||sets>Math.min(5,prior)||!reps||!oldReps||reps.hi>Math.min(timed?120:30,oldReps.hi)||!rest||!oldRest||rest.lo<oldRest.lo||rest.hi>600)fail("Use valores mensuráveis, respeitando o volume e o descanso já registrados.")
      const replacement=edit.name===ex.name?null:alternatives(ex,q).find(a=>a.name===edit.name)
      if(edit.name!==ex.name&&!replacement)fail("A substituição não é compatível com o exercício e o equipamento registrados.")
      const fields={sets:typeof ex.sets==="string"?String(sets):sets,reps:timed?String(reps!.lo)+(reps!.hi!==reps!.lo?"-"+reps!.hi:"")+"s":String(reps!.lo)+(reps!.hi!==reps!.lo?"-"+reps!.hi:""),rest:String(rest!.lo)+(rest!.hi!==rest!.lo?"-"+rest!.hi:"")+"s"}
      return replacement?{...replacement,...fields}:{...copy(ex),...fields}
    })
    const counts=countWorkoutExercises(next.days[i].exercises)
    if(counts.core>MAX_CORE_COMPLEMENTS||counts.treadmill>MAX_TREADMILL_COMPLEMENTS)fail("A sessão possui complementos acima do limite.")
    if(new Set(next.days[i].exercises.map((ex:any)=>nameKey(ex.name))).size<new Set(day.exercises.map((ex:any)=>nameKey(ex.name))).size)fail("A substituição duplicou um exercício na sessão.")
  }
  if(same(next,plan))fail("Nenhuma alteração foi feita.")
  return {plan:next,extra:{}}
}
