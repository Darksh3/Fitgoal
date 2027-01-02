import {test} from "node:test"
import assert from "node:assert/strict"
import {createRequire} from "node:module"
import {readFileSync} from "node:fs"
import {figureGender,workoutMuscleIcon} from "../lib/workout-muscle-icon.ts"
import {mealIconKind} from "../lib/meal-icon.ts"
import * as muscles from "../lib/workout-muscle-icon.ts"
import * as meals from "../lib/meal-icon.ts"

const groups=(title,focus,gender="homem",extra={})=>workoutMuscleIcon({title,focus,...extra},gender)
const check=(spec,part,view,regions)=>{
  assert.equal(spec.kind,"muscles")
  assert.equal(spec.part,part);assert.equal(spec.view,view)
  assert.deepEqual([...spec.regions].sort(),[...regions].sort())
}
test("declared profile determines sports figure, never inferred from name, focus or missing gender",()=>{
  for(const value of ["homem","masculino","male","Homem"])assert.equal(figureGender(value),"male")
  for(const value of ["mulher","feminino","female","MULHER"])assert.equal(figureGender(value),"female")
  for(const value of [null,undefined,"","outro","m","Ana","unknown"])assert.equal(figureGender(value),"neutral")
  for(const gender of ["homem","mulher",undefined])assert.equal(workoutMuscleIcon({title:"Treino A - feminino",focus:"Peito"},gender).gender,figureGender(gender))
})
test("recognizes five-card division, with appropriate front/back views and specific target areas",()=>{
  check(groups("Push","Peito, Ombros, Tríceps"),"upper","front",["chest","shoulders","triceps"])
  check(groups("Pull","Costas, Bíceps"),"upper","back",["back","biceps"])
  check(groups("Legs","Pernas, Glúteos"),"lower","back",["quadriceps","hamstrings","glutes","calves"])
  check(groups("Upper","Peito, Costas, Ombros, Braços"),"upper","front",["chest","back","shoulders","biceps","triceps"])
  check(groups("Lower","Pernas, Glúteos"),"lower","back",["quadriceps","hamstrings","glutes","calves"])
})
test("does not extrapolate broad divisions when a more specific target is declared",()=>{
  check(groups("Superior A","Peito e Tríceps"),"upper","front",["chest","triceps"])
  check(groups("Inferior A","Quadríceps e Glúteos"),"lower","front",["quadriceps","glutes"])
  check(groups("Inferior B","Posteriores e Panturrilhas"),"lower","back",["hamstrings","calves"])
  check(groups("Inferior B","Posterior e Glúteo"),"lower","back",["hamstrings","glutes"])
  check(groups("Peito e Tríceps","Empurrar - membros superiores"),"upper","front",["chest","triceps"])
  check(groups("Ombros","Deltoides posteriores"),"upper","back",["shoulders"])
  check(groups("Lower back","Lombar"),"upper","back",["back"])
  check(groups("Treino completo de peito","Peito"),"upper","front",["chest"])
})
test("supports isolated groups, unrelated combinations, English and broad split aliases",()=>{
  for(const [title,focus,part,view,regions] of [
    ["Peito","Peitoral completo","upper","front",["chest"]],
    ["A","Tríceps","upper","back",["triceps"]],
    ["A","Bíceps e antebraços","upper","front",["biceps","forearms"]],
    ["A","Ombros, abdômen","upper","front",["shoulders","core"]],
    ["A","Dorsais / trapézio","upper","back",["back"]],
    ["A","Quads and calves","lower","front",["quadriceps","calves"]],
    ["A","Hamstrings and glutes","lower","back",["hamstrings","glutes"]],
    ["A","Adutores e abdutores","lower","front",["adductors","hips"]],
    ["Push","Membros superiores","upper","front",["chest","shoulders","triceps"]],
    ["Upper","Pull","upper","back",["back","biceps"]],
    ["A","Membros inferiores","lower","front",["quadriceps","hamstrings","glutes","calves"]],
    ["A","Chest and hamstrings","full","front",["chest","hamstrings"]],
    ["Full Body A","Treino completo com ênfase em empurrar","full","front",[...muscles.MUSCLE_REGIONS]],
  ])check(groups(title,focus),part,view,regions)
  assert.equal(groups("Cardio","Condicionamento").kind,"cardio")
  check(groups("Core e Cardio","Abdômen e condicionamento"),"upper","front",["core"])
})
test("falls back to explicit structured groups or reliably identifiable exercise names, never invents from opaque data",()=>{
  check(groups("Dia A","",undefined,{muscleGroups:["quadríceps","panturrilhas"]}),"lower","front",["quadriceps","calves"])
  check(groups("Dia A","",undefined,{exercises:[{muscleGroups:["dorsais","bíceps"]},{name:"Remada baixa"}]}),"upper","back",["back","biceps"])
  check(groups("A","",undefined,{exercises:[{name:"Supino Reto"},{name:"Desenvolvimento com halteres"},{name:"Prancha"}]}),"upper","front",["chest","shoulders"])
  assert.equal(groups("A","",undefined,{exercises:[{name:"Supino Reto"},{name:"desconhecido"},{name:"outro"},{name:"não identificado"}]}).kind,"fallback")
  assert.equal(groups("A","Semana 1",undefined,{exercises:[{name:"opaco",description:"Texto arbitrário sobre peito e pernas"}]}).kind,"fallback")
  assert.equal(workoutMuscleIcon(null,null).kind,"fallback")
  assert.equal(groups("A","",undefined,{exercises:[{name:"Esteira"}]}).kind,"cardio")
})
test("meal icons follow the canonical meal name, Portuguese/English aliases and neutral fallback only",()=>{
  const mapping=[
    ["Café da Manhã","breakfast"],["Desjejum","breakfast"],["breakfast","breakfast"],
    ["Lanche da Manhã","morning-snack"],["Colação","morning-snack"],["Morning snack","morning-snack"],
    ["Almoço","lunch"],["Lunch","lunch"],
    ["Lanche da Tarde","afternoon-snack"],["afternoon snack","afternoon-snack"],
    ["Jantar","dinner"],["Janta","dinner"],["dinner","dinner"],
    ["Ceia","supper"],["lanche noturno","supper"],["Pré-Treino","pre-workout"],["Pós-Treino","post-workout"],
    ["pre-workout","pre-workout"],["post-workout","post-workout"],
    ["Refeição 1","generic"],["Lanche","generic"],["07:00","generic"],["Sanduíche","generic"],[null,"generic"],
  ]
  for(const [name,expected] of mapping)assert.equal(mealIconKind(name),expected,String(name))
})
const require=createRequire(import.meta.url),ts=require("typescript"),React=require("react"),{renderToStaticMarkup}=require("react-dom/server")
function compile(file,aliases){
  const code=ts.transpileModule(readFileSync(new URL("../"+file,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
  const mod={exports:{}}
  new Function("require","module","exports",code)(path=>aliases[path]??require(path),mod,mod.exports)
  return mod.exports.default
}
test("SVGs fill only visible selected muscle regions, preserve sex/neutral and use decorative accessible markup",()=>{
  const Icon=compile("components/fitgoal-muscle-icon.tsx",{"@/lib/workout-muscle-icon":muscles})
  const front=renderToStaticMarkup(React.createElement(Icon,{day:{title:"Peito",focus:"Peitoral"},gender:"mulher"}))
  assert.match(front,/data-muscle-icon="muscles"/);assert.match(front,/data-figure="female"/);assert.match(front,/data-view="front"/)
  assert.match(front,/data-region="chest" data-highlighted="true"/)
  assert.doesNotMatch(front,/data-region="(?:back|biceps|triceps|core|shoulders)" data-highlighted="true"/)
  const rear=renderToStaticMarkup(React.createElement(Icon,{day:{title:"Pull",focus:"Costas, Bíceps"},gender:"homem"}))
  assert.match(rear,/data-figure="male"/);assert.match(rear,/data-view="back"/)
  assert.match(rear,/data-region="back" data-highlighted="true"/);assert.match(rear,/data-region="biceps" data-highlighted="true"/)
  const lower=renderToStaticMarkup(React.createElement(Icon,{day:{focus:"Posterior de coxa, glúteos"},gender:""}))
  assert.match(lower,/data-figure="neutral"/);assert.match(lower,/data-part="lower"/);assert.match(lower,/data-region="glutes" data-highlighted="true"/);assert.match(lower,/data-region="hamstrings" data-highlighted="true"/)
  const fallback=renderToStaticMarkup(React.createElement(Icon,{day:{focus:"?"},gender:"mulher"}))
  assert.match(fallback,/data-muscle-icon="fallback"/);assert.doesNotMatch(fallback,/data-region/)
  for(const svg of [front,rear,lower,fallback])assert.match(svg,/aria-hidden="true"/)
})
test("meal SVG integration changes only the icon, preserves time/food/card UI and distinct semantic glyphs",()=>{
  const Icon=compile("components/fitgoal-meal-icon.tsx",{"@/lib/meal-icon":meals})
  for(const [name,kind] of [["Café da Manhã","breakfast"],["Lanche da Manhã","morning-snack"],["Almoço","lunch"],["Lanche da Tarde","afternoon-snack"],["Jantar","dinner"],["Ceia","supper"],["Refeição 1","generic"]]){
    const svg=renderToStaticMarkup(React.createElement(Icon,{name}))
    assert.match(svg,new RegExp('data-meal-icon="'+kind+'"'));assert.match(svg,/aria-hidden="true"/)
  }
  const page=readFileSync(new URL("../app/dashboard/dieta/page.tsx",import.meta.url),"utf8")
  assert.match(page,/<FitGoalMealIcon name=\{meal.name\}/);assert.doesNotMatch(page,/<Clock\b/)
  assert.match(page,/filteredFoods.length \+ manualFoodsForMeal.length/);assert.match(page,/meal.time/)
})
