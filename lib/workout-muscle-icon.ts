/** Presentation-only classification. The workout, its prescribed sets and the
 * profile are never modified. A diagram is a visual summary, not an anatomical assessment. */
export const MUSCLE_REGIONS = ["chest", "back", "shoulders", "biceps", "triceps", "forearms", "core", "quadriceps", "hamstrings", "glutes", "calves", "adductors", "hips"] as const
export type MuscleRegion = typeof MUSCLE_REGIONS[number]
export type FigureGender = "male" | "female" | "neutral"
export type FigurePart = "upper" | "lower" | "full"
export type FigureView = "front" | "back"
export type MuscleIconSpec =
  | { kind: "fallback"; gender: FigureGender }
  | { kind: "cardio"; gender: FigureGender; part: "full"; view: "front"; regions: [] }
  | { kind: "muscles"; gender: FigureGender; part: FigurePart; view: FigureView; regions: MuscleRegion[] }

type DayLike = { title?: unknown; focus?: unknown; day?: unknown; exercises?: unknown; muscleGroups?: unknown; targetMuscles?: unknown }
type Signals = { regions: Set<MuscleRegion>; full: boolean; upper: boolean; lower: boolean; legs: boolean; push: boolean; pull: boolean; cardio: boolean; rearShoulders: boolean }

const upperRegions: readonly MuscleRegion[] = ["chest","back","shoulders","biceps","triceps","forearms","core"]
const lowerRegions: readonly MuscleRegion[] = ["quadriceps","hamstrings","glutes","calves","adductors","hips"]
const generalUpper: readonly MuscleRegion[] = ["chest","back","shoulders","biceps","triceps"]
const generalLower: readonly MuscleRegion[] = ["quadriceps","hamstrings","glutes","calves"]
const emptySignals = (): Signals => ({regions:new Set(),full:false,upper:false,lower:false,legs:false,push:false,pull:false,cardio:false,rearShoulders:false})
const clean = (value: unknown) => typeof value === "string"
  ? value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().slice(0,500)
  : ""
const add = (set: Set<MuscleRegion>, regions: readonly MuscleRegion[]) => regions.forEach(region=>set.add(region))

export function figureGender(value: unknown): FigureGender {
  const normalized=clean(value)
  if (["mulher","feminino","feminina","female","woman"].includes(normalized)) return "female"
  if (["homem","masculino","masculina","male","man"].includes(normalized)) return "male"
  return "neutral"
}

function labelSignals(value: unknown): Signals {
  const t=clean(value), s=emptySignals()
  if(!t)return s
  s.full=/\b(full body|fullbody|total body|corpo inteiro|corpo todo|corpo completo|treino completo(?! (?:de|para|dos?|das?) ))\b/.test(t)
  s.upper=/\b(upper(?: body)?|membros superiores|superiores?|parte superior)\b/.test(t)
  s.lower=/\b(lower(?: body)?(?! back)|membros inferiores|inferiores?|parte inferior)\b/.test(t)
  s.legs=/\b(pernas?|legs?)\b/.test(t)
  s.push=/\b(push|empurrar)\b/.test(t)
  s.pull=/\b(pull|puxar)\b/.test(t)
  s.cardio=/\b(cardio|cardiovascular|aerobico[s]?|aerobica[s]?|condicionamento|esteira|treadmill|endurance)\b/.test(t)
  s.rearShoulders=/\b(deltoides?|ombros?|rear delts?)\b.*\b(posterior|posteriores|rear)\b|\brear delts?\b/.test(t)
  const specific: [MuscleRegion, RegExp][] = [
    ["chest",/\b(peito|peitoral(?:is)?|chest|pectorals?|pecs)\b/],
    ["back",/\b(costas|dorsal(?:is)?|dorsais|back|latissimus|lats?|trapezios?|traps|romboides?|rhomboids?|lombar|lower back)\b/],
    ["shoulders",/\b(ombros?|deltoides?|delts?|shoulders?)\b/],
    ["biceps",/\b(biceps?|bracos?|arms?)\b/],
    ["triceps",/\b(triceps?|bracos?|arms?)\b/],
    ["forearms",/\b(antebracos?|forearms?)\b/],
    ["core",/\b(abdomen|abdomens|abdominais|abdominal(?:s)?|core|abs|obliquos?|obliques?)\b/],
    ["quadriceps",/\b(quadriceps?|quads?|anterior(?:es)? (?:da |de )?coxa(?:s)?|coxa(?:s)? anterior(?:es)?)\b/],
    ["hamstrings",/\b(isquiotibiais|hamstrings?|posterior(?:es)? (?:da |de )?coxa(?:s)?|coxa(?:s)? posterior(?:es)?)\b/],
    ["glutes",/\b(gluteos?|gluteas?|gluteals?|glutes?)\b/],
    ["calves",/\b(panturrilhas?|calves|calf|gastrocnemio|soleo)\b/],
    ["adductors",/\b(adutores?|adductors?)\b/],
    ["hips",/\b(abdutores?|abductors?|quadril|hips?)\b/],
  ]
  for(const [region,re] of specific)if(re.test(t))s.regions.add(region)
  // "Posteriores" alone is a familiar lower-body split; it must not turn a
  // posterior-deltoid workout into legs. Explicit thigh terms above still work.
  if(/\bposterior(?:es)?\b/.test(t)&&(!s.rearShoulders||s.lower||s.legs||s.regions.has("calves"))&&(!s.regions.has("back")||s.lower||s.legs||s.regions.has("glutes")||s.regions.has("calves")))s.regions.add("hamstrings")
  return s
}

function expand(s:Signals): Set<MuscleRegion> {
  const result=new Set(s.regions)
  if(s.full)add(result,MUSCLE_REGIONS)
  else {
    if(s.legs||s.lower)add(result,generalLower)
    if(s.push)add(result,["chest","shoulders","triceps"])
    if(s.pull)add(result,["back","biceps"])
    if(s.upper&&!s.push&&!s.pull)add(result,generalUpper)
  }
  return result
}

function structuredSignals(values: unknown[]): Signals {
  const out=emptySignals()
  for(const value of values.flatMap(value=>Array.isArray(value)?value:[value]).slice(0,48)){
    const s=labelSignals(value)
    add(out.regions,[...expand(s)])
    out.cardio ||=s.cardio;out.rearShoulders ||=s.rearShoulders
  }
  return out
}

/** Conservative fallback for legacy generic day labels without group fields.
 * Exercise names are used only when at least half of the listed exercises
 * can be identified, and accessory cardio/core does not override a split. */
function exerciseNameSignals(value: unknown): Signals {
  const t=clean(value), s=labelSignals(value)
  if(/\b(esteira|treadmill|eliptico|elliptical|bike|bicicleta|ciclismo|cardio)\b/.test(t)){s.cardio=true;return s}
  if(/\b(prancha|plank|abdominal(?:s)?|abdominais|crunch(?:es)?)\b/.test(t))s.regions.add("core")
  else if(/\b(leg curl|mesa flexora|cadeira flexora|stiff|romeno|romanian deadlift|levantamento terra|deadlift)\b/.test(t))s.regions.add("hamstrings")
  else if(/\b(elevacao pelvica|hip thrust|ponte de gluteos|glute bridge|coice|kickback de gluteos)\b/.test(t))s.regions.add("glutes")
  else if(/\b(agachamento|squat|leg press|cadeira extensora|extensora|passada|lunge)\b/.test(t))s.regions.add("quadriceps")
  else if(/\b(desenvolvimento|arnold press|overhead press|elevacao lateral|elevacao frontal|elevacao posterior|crucifixo inverso|face pull|remada alta)\b/.test(t))s.regions.add("shoulders")
  else if(/\b(supino|bench press|crucifixo|voador peitoral|flexao de bracos|push up|pushup)\b/.test(t)){s.regions.add("chest");if(/\bflexao de bracos\b/.test(t))s.regions.delete("biceps")}
  else if(/\b(remada|puxada|pulldown|barra fixa|pull up|pullup)\b/.test(t))s.regions.add("back")
  else if(/\b(rosca|curl)\b/.test(t))s.regions.add("biceps")
  else if(/\b(mergulho|dips|extensao de cotovelo)\b/.test(t))s.regions.add("triceps")
  return s
}

function fromExercises(raw:unknown):Signals {
  const out=emptySignals()
  if(!Array.isArray(raw))return out
  const exercises=raw.filter(e=>e&&typeof e==="object").slice(0,48)
  const all=exercises.map(e=>{
    const fields=structuredSignals([e.muscleGroups,e.muscleGroup,e.targetMuscles,e.primaryMuscles,e.primaryMuscle])
    return fields.regions.size||fields.cardio?fields:exerciseNameSignals(e.name)
  })
  const known=all.filter(s=>s.regions.size||s.cardio)
  if(!known.length||known.length<Math.ceil(exercises.length/2))return out
  for(const s of known){add(out.regions,[...s.regions]);out.cardio ||=s.cardio;out.rearShoulders ||=s.rearShoulders}
  const principal=[...out.regions].some(r=>r!=="core")
  if(principal)out.regions.delete("core")
  return out
}

export function workoutMuscleIcon(day:DayLike|null|undefined, genderValue:unknown):MuscleIconSpec {
  const gender=figureGender(genderValue)
  if(!day)return {kind:"fallback",gender}
  const focus=labelSignals(day.focus), title=labelSignals(day.title), dayLabel=labelSignals(day.day)
  const labels=[focus,title,dayLabel]
  const regions=new Set<MuscleRegion>()
  const precise=new Set<MuscleRegion>()
  let cardio=labels.some(s=>s.cardio), rearShoulders=labels.some(s=>s.rearShoulders)
  if(labels.some(s=>s.full)){
    add(regions,MUSCLE_REGIONS)
  }else{
    for(const s of labels)add(precise,[...s.regions])
    add(regions,[...precise])
    // An explicitly named focus is more informative than a broad title such as
    // "Inferior A - Quadríceps e Glúteos". If the actual focus says "Pernas",
    // however, the whole lower-body group is represented.
    const hasUpper=[...precise].some(r=>upperRegions.includes(r)), hasLower=[...precise].some(r=>lowerRegions.includes(r))
    if(focus.legs || (!hasLower&&labels.some(s=>s.legs||s.lower)))add(regions,generalLower)
    if(!hasUpper){
      const push=labels.some(s=>s.push), pull=labels.some(s=>s.pull)
      if(push)add(regions,["chest","shoulders","triceps"])
      if(pull)add(regions,["back","biceps"])
      if(!push&&!pull&&labels.some(s=>s.upper))add(regions,generalUpper)
    }
    if(!regions.size){
      const structured=structuredSignals([day.muscleGroups,day.targetMuscles])
      add(regions,[...structured.regions]);add(precise,[...structured.regions]);cardio ||=structured.cardio;rearShoulders ||=structured.rearShoulders
    }
    if(!regions.size&&!cardio){
      const inferred=fromExercises(day.exercises)
      add(regions,[...inferred.regions]);add(precise,[...inferred.regions]);cardio ||=inferred.cardio;rearShoulders ||=inferred.rearShoulders
    }
  }
  if(!regions.size)return cardio?{kind:"cardio",gender,part:"full",view:"front",regions:[]}:{kind:"fallback",gender}
  const hasUpper=[...regions].some(r=>upperRegions.includes(r)), hasLower=[...regions].some(r=>lowerRegions.includes(r))
  const part:FigurePart=hasUpper&&hasLower?"full":hasLower?"lower":"upper"
  // Show the side with the most specific evidence. For broad, mixed groups
  // the front is the representative view unless the focus specifically names
  // posterior regions. The diagram's visible areas do not assert every muscle.
  const backLower=(precise.has("hamstrings")?4:0)+(precise.has("glutes")?3:0)
  const frontLower=(precise.has("quadriceps")?4:0)+(precise.has("adductors")?2:0)
  const rearUpper=regions.has("back")&&!regions.has("chest")||regions.has("triceps")&&!regions.has("biceps")&&!regions.has("chest")&&!regions.has("shoulders")||rearShoulders&&!regions.has("chest")
  const view:FigureView=part==="lower"?backLower>frontLower?"back":"front":part==="upper"&&rearUpper?"back":part==="full"&&!regions.has("chest")&&!regions.has("quadriceps")&&(rearUpper||backLower>frontLower)?"back":"front"
  return {kind:"muscles",gender,part,view,regions:MUSCLE_REGIONS.filter(r=>regions.has(r))}
}
