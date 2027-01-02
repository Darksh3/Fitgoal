// Deterministic, bounded candidate selection for a specific generation failure:
// high-carbohydrate, unrestricted plans with insufficient carb-bearing foods.
// This does not change nutritional goals or weaken the common validators.
import { balanceDietPortions, materializeRestrictedDietSelection } from "@/lib/diet-portion-balance"
import { allowedFoodsForProfile, foodRestrictionProfile, restrictedDietErrors, type CatalogFood } from "@/lib/verified-food-catalog"
import { dailyDietPracticalityErrors, getExerciseCountRange, hasTreadmillEquipment, mealCompositionErrors, normalizeMealName, parseTreadmillMinutes, validTreadmillMinutes, validWorkoutExerciseCount, validateAndCalculateDiet, workoutExerciseKind, countWorkoutExercises, type NutritionTotals, NUTRITION_TARGET_TOLERANCE } from "@/lib/plan-optimization-rules"

type PreferenceGroups = Record<string, readonly string[]>
type Slot = { rows: readonly number[]; grams: number; nutrient: "protein" | "carbs" | "fats" | "calories" }
const slot=(rows:readonly number[],grams:number,nutrient:Slot["nutrient"]):Slot=>({rows,grams,nutrient})
const hasRecordedHealthCondition=(v:unknown):boolean=>Array.isArray(v)?v.some(hasRecordedHealthCondition):typeof v==="string"?Boolean(v.trim()):v!=null&&v!==false
const norm=(v:unknown)=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()
const isMatch=(food:CatalogFood,pref:string)=>{
  const a=norm(food.name),b=norm(pref)
  if(!b)return false
  // Explicit preference labels are not exclusion rules. Match complete words
  // (including the common accent/plural variants), never fuzzy allergy names.
  const tokens=b.split(" ").filter(x=>!["de","da","do","das","dos","e"].includes(x))
  return tokens.length>0 && tokens.every(x=>a.split(" ").some(t=>t===x||t===x.replace(/s$/,"")||t+"s"===x))
}
const template:Record<string,Slot[]>={
  "cafe da manha":[slot([53,52,54,48],70,"carbs"),slot([488,490,486],100,"protein"),slot([182,179,221],120,"carbs"),slot([7],40,"carbs")],
  "lanche da manha":[slot([448,449],150,"calories"),slot([179,182,221],120,"carbs"),slot([557,587,163],30,"fats")],
  "almoco":[slot([3,1],270,"carbs"),slot([410,408,301,377,371],100,"protein"),slot([561,567,577],100,"carbs"),slot([100,109,70],100,"calories"),slot([260,268,272],11,"fats")],
  "lanche da tarde":[slot([533,62],200,"carbs"),slot([448,449],180,"calories"),slot([221,182,179,225],150,"carbs"),slot([461,469,463],70,"protein")],
  "jantar":[slot([129,88,136,86,3,1],260,"carbs"),slot([301,293,410,377],150,"protein"),slot([109,100,70],100,"calories"),slot([260,268,272],15,"fats"),slot([45,561,567],100,"carbs")],
}
const targetRef={calories:3075,protein:161,carbs:410,fats:88}
type AlternativeOptions={quiz:any;names:readonly string[];times:Record<string,string>;targets:NutritionTotals;minimums:Partial<NutritionTotals>;distribution:readonly number[];preferences:PreferenceGroups;canContinue?:()=>boolean}
export function findVerifiedDietAlternative(o:AlternativeOptions) {
  // Deliberately opt out of substitution for dietary/medical restrictions.
  // Their strict AI/catalog path remains in force; a generic menu must never
  // circumvent an allergy, vegan/vegetarian/keto/mediterranean preference.
  const diet=o.quiz?.diet??o.quiz?.dietPreferences
  const restriction=foodRestrictionProfile(o.quiz)
  if(restriction.active||restriction.unresolved.length||
     o.quiz?.allergies!=="nao"||hasRecordedHealthCondition(o.quiz?.healthConditions)||
     !["nao-sigo","nenhuma","nao","normal","onivora"].includes(diet)||
     o.targets.carbs<350||o.targets.calories<2600||
     ![4,5].includes(o.names.length)||o.names.some(n=>!template[normalizeMealName(n)]))return null
  const allowed=allowedFoodsForProfile(o.quiz),byRow=new Map(allowed.map(x=>[x.row,x]))
  if(!allowed.length)return null
  const groups=Object.values(o.preferences).filter(g=>Array.isArray(g)&&g.length)
  const prefs=groups.flat().filter(x=>typeof x==="string"&&norm(x))
  // Without delegation, do not invent replacements for an unrecognized
  // preference category. Require at least one matching food in every selected
  // group (the positive preferences need not all be used in one day).
  if(!o.quiz.letMadMusclesChoose&&groups.some(g=>!g.some(p=>allowed.some(f=>isMatch(f,p)))))return null
  const scores=(f:CatalogFood)=>prefs.reduce((n,p)=>n+(isMatch(f,p)?1:0),0)
  let best:{plan:any;totals:NutritionTotals;selection:any;coverage:number}|null=null
  // Try a small fixed number of menu variants. No extra paid request and no
  // unbounded search. Existing LP tunes grams inside all original limits.
  for(let attempt=0;attempt<6;attempt++){
    if(o.canContinue&&!o.canContinue())break
    const meals:any[]=[]
    let failed=false
    for(const name of o.names){
      const used=new Set<number>(),foods:any[]=[]
      for(const spec of template[normalizeMealName(name)]){
        const choices=spec.rows.map(row=>byRow.get(row)).filter((x):x is CatalogFood=>Boolean(x)&&!used.has(x!.row))
        // Preserve most-preferred option; rotate equal-ranked foods only.
        const ranked=choices.sort((a,b)=>scores(b)-scores(a))
        if(!ranked.length){failed=true;break}
        const top=ranked.filter(x=>scores(x)===scores(ranked[0]))
        const entry=top[attempt%top.length]
        used.add(entry.row)
        const scale=Math.min(1.35,Math.max(.55,o.targets[spec.nutrient]/targetRef[spec.nutrient]))
        const grams=Math.max(1,Math.min(entry.maxGrams??500,entry.row===1||entry.row===3?300:Infinity,Math.round(spec.grams*scale)))
        foods.push({id:entry.id,grams})
      }
      if(failed)break
      meals.push({name,foods})
    }
    if(failed)continue
    const selected=meals.flatMap(m=>m.foods).map(f=>allowed.find(e=>e.id===f.id)!).filter(Boolean)
    if(!o.quiz.letMadMusclesChoose&&groups.some(g=>!g.some(p=>selected.some(f=>isMatch(f,p)))))continue
    try{
      const selection={meals}
      const candidate=materializeRestrictedDietSelection(selection,o.quiz,o.names,o.times)
      const balance=balanceDietPortions(candidate,o.names,o.targets,o.quiz,o.distribution,o.minimums)
      const plan=balance.plan
      const validation=validateAndCalculateDiet(plan,o.names.length,o.targets,o.minimums)
      if(!validation.isValid||!validation.totals||balance.errors?.length||
         restrictedDietErrors(plan,o.quiz).length||dailyDietPracticalityErrors(plan).length||
         plan.meals.some((meal:any,i:number)=>normalizeMealName(meal.name)!==normalizeMealName(o.names[i])||mealCompositionErrors(meal,o.names[i]).length))continue
      const coverage=prefs.filter(p=>selected.some(f=>isMatch(f,p))).length
      // The retry gets only the exact validated IDs/weights, not generated
      // nutrient values. A local fallback uses the same already-validated plan.
      const validatedSelection={meals:plan.meals.map((m:any)=>({name:m.name,foods:m.foods.map((f:any)=>({id:f.catalogId,grams:Number.parseInt(f.quantity,10)}))}))}
      const result={plan,totals:validation.totals,selection:validatedSelection,coverage}
      if(!best||coverage>best.coverage)best=result
      if(!prefs.length||coverage===prefs.length)return result
    }catch{ /* Incompatible candidate: try a bounded alternate, not a relaxed validator. */ }
  }
  return best
}

export function dietQualityGuidance(targets:NutritionTotals, names:readonly string[], distribution:readonly number[]) {
  const band=(value:number)=>[Number((value*(1-NUTRITION_TARGET_TOLERANCE)).toFixed(1)),Number((value*(1+NUTRITION_TARGET_TOLERANCE)).toFixed(1))]
  const shares=names.map((name,i)=>({name,kcal:Math.round(targets.calories*distribution[i]),protein:Math.round(targets.protein*distribution[i]),carbs:Math.round(targets.carbs*distribution[i]),fat:Math.round(targets.fats*distribution[i])}))
  return `INTERVALOS DIÁRIOS OBRIGATÓRIOS ao somar os alimentos: ${JSON.stringify({calorias:band(targets.calories),proteina:band(targets.protein),carboidratos:band(targets.carbs),gorduras:band(targets.fats)})}. Distribuição aproximada para organizar a seleção (não é uma nova regra rígida por refeição): ${JSON.stringify(shares)}. Não concentre fontes proteicas em todos os itens: escolha fontes suficientes de carboidrato e gordura compatíveis; priorize fontes de carboidrato distribuídas nas refeições. Se carboidratos estão abaixo, substitua parte dos itens proteicos por fontes de carboidrato permitidas, em vez de repetir mais carne. Use peso inteiro em gramas de cada alimento na preparação comestível, inclusive quando acompanhado de medida caseira; nunca só "unidades", "colheres", "xícaras" ou "porção". Para IDs do catálogo use somente o peso e a referência correta, sem inventar macros. Não use lentilha, arroz, feijão ou grão-de-bico simples em lanches/café/ceia; preserve as preferências quando compatíveis. Ao selecionar, some os nutrientes e confira os quatro intervalos antes de enviar. Se inviável, altere a seleção de alimentos em vez de depender do ajuste de peso do servidor.`
}

export function workoutValidationIssues(candidate:any, requestedDays:number, workoutTime:string, equipment:unknown) {
  const issues:string[]=[]
  if(!Array.isArray(candidate?.days))return ["days_not_array"]
  const days=candidate.days
  if(days.length!==requestedDays)issues.push(`days_count:${days.length}/${requestedDays}`)
  if(new Set(days.map((day:any)=>day?.day)).size!==days.length)issues.push("duplicate_days")
  const range=getExerciseCountRange(workoutTime)
  for(const [i,day] of days.entries()){
    const base=`day_${i+1}`
    for(const key of ["day","title","focus","duration"])if(typeof day?.[key]!=="string"||!day[key].trim())issues.push(`${base}_missing_${key}`)
    if(!Array.isArray(day?.exercises)){issues.push(`${base}_exercises_not_array`);continue}
    if(!validWorkoutExerciseCount(day.exercises,workoutTime)){
      const counts=countWorkoutExercises(day.exercises)
      issues.push(`${base}_exercise_count:principal_${counts.principal}_expected_${range.min}-${range.max}_core_${counts.core}_treadmill_${counts.treadmill}`)
    }
    if(new Set(day.exercises.map((ex:any)=>String(ex?.name||"").trim().toLowerCase())).size!==day.exercises.length)issues.push(`${base}_duplicate_exercises`)
    for(const [j,ex] of day.exercises.entries()){
      const tag=`${base}_exercise_${j+1}`
      if(typeof ex?.name!=="string"||!ex.name.trim())issues.push(`${tag}_missing_name`)
      if(!Number.isInteger(Number(ex?.sets))||Number(ex?.sets)<=0)issues.push(`${tag}_sets_not_positive_integer`)
      for(const key of ["reps","rest","description"])if(ex?.[key]==null||!String(ex[key]).trim())issues.push(`${tag}_missing_${key}`)
      if(workoutExerciseKind(ex)==="treadmill"&&(!hasTreadmillEquipment(equipment)||Number(ex?.sets)!==1||!validTreadmillMinutes(parseTreadmillMinutes(ex?.reps))))issues.push(`${tag}_invalid_treadmill`)
    }
  }
  return issues
}
export function workoutResponseFormat(){
  const s={type:"string"}
  const exercise={type:"object",additionalProperties:false,required:["name","sets","reps","rest","description"],properties:{name:s,sets:{type:"integer"},reps:s,rest:s,description:s}}
  const day={type:"object",additionalProperties:false,required:["day","title","focus","duration","exercises"],properties:{day:s,title:s,focus:s,duration:s,exercises:{type:"array",items:exercise}}}
  return {type:"json_schema" as const,json_schema:{name:"fitgoal_workout",strict:true,schema:{type:"object",additionalProperties:false,required:["days","weeklySchedule"],properties:{
    days:{type:"array",items:day},weeklySchedule:s
  }}}}
}
