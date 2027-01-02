import type { IzaMessage, IzaReply } from "@/lib/iza-chat-context"
import { allowedFoodsForProfile, foodFromCatalog, foodRestrictionProfile, restrictionEntries, RESTRICTION_CROSS_CONTACT_NOTICE, RESTRICTION_REVIEW_MESSAGE, verifiedFoodCatalog, type CatalogFood } from "@/lib/verified-food-catalog"
import { readAdjustmentMacros, validateAdjustmentMeal } from "@/lib/food-adjustment-validation"
import { dailyDietPracticalityErrors, getMealFoodLimit, hasValidFoodQuantity, isYogurtPortion, normalizeMealName, withinNutritionTarget, type NutritionTotals } from "@/lib/plan-optimization-rules"
import { solveLinearProgram } from "@/lib/diet-linear-solver"

const keys = ["calories", "protein", "carbs", "fats"] as const
const norm = (s: unknown) => normalizeMealName(s).replace(/-/g, " ")
const mealNames = /\b(cafe da manha|lanche da manha|lanche da tarde|almoco|jantar|ceia|lanche)\b/g
const explicitIntent = (s: string) => /\b(alternativ\w*|substitu\w*|troc\w*|nao consigo|nao posso|nao tenho|nao deu para|em vez d\w*)\b/.test(s) && /\b(refeic\w*|almoco|jantar|cafe da manha|lanche|ceia|comer|dieta)\b/.test(s)
const listPattern = /\b(?:tenho(?: disponiveis?)?|disponiveis|ingredientes)\s*:\s*(.+)$/i
const naturalListPattern = /(?:^|[;,]\s*|\b(?:almoco|jantar|lanche|ceia|manha|tarde)\s+)tenho\s+(.+)$/i
const parseList = (s: string) => (s.match(listPattern) ?? s.match(naturalListPattern))?.[1] ?? null
const mealSelection = (s: string) => [...s.matchAll(mealNames)].map(m => m[1])
const reply = (response: string, support = false): IzaReply => ({ response, support, destination: null })
const askIngredients = "Informe os ingredientes que realmente tem disponíveis, com tipo e preparo, separados por vírgulas. Use o formato: tenho: alimento e preparo, alimento e preparo. Envie só os que pode consumir."

// Only confirmed, explicit positive lists are eligible. Previous user turns are
// used to recover the meal selection, never a prior list of available foods.
export function izaMealRequest(messages: IzaMessage[]): { meal: string | null; ingredients: string[] | null; unsafe: boolean } | null {
  const users = messages.filter(m => m.role === "user").map(m => norm(m.content))
  const last = users.at(-1) ?? ""
  const list = parseList(last)
  const negatedList = /\bnao\s+tenho\s*:?/.test(last) && list !== null
  const picks = mealSelection(list ? last.slice(0, last.indexOf(list)) : last)
  const start = users.findLastIndex(explicitIntent)
  const direct = explicitIntent(last)
  const continuation = start >= 0 && (list !== null || /^(?:o |a )?(?:cafe da manha|lanche da manha|lanche da tarde|almoco|jantar|ceia|lanche)[.!]?$/.test(last))
  if (!direct && !continuation) return null
  // Medical information disclosed in the active substitution conversation
  // cannot be assumed validated in the saved profile.
  const unsafe = users.slice(Math.max(start, 0)).some(s => /\b(alerg\w*|intoler\w*|gravid\w*|gestant\w*|diabet\w*|renal|doenca|vomit\w*|desmai\w*|anorex\w*|bulimi\w*|sintoma\w*|medicament\w*|nao tenho\s*:|sem\s+alerg\w*)\b/.test(s) && !/nao tenho (?:a|o|minha|meu) (?:refeicao|almoco|jantar)/.test(s) || /\bnao posso comer\b/.test(s) && !/\bnao posso comer (?:a |o |meu |minha )?(?:refeicao|almoco|jantar|cafe da manha|lanche|ceia)\b/.test(s))
  let meal = picks.length === 1 ? picks[0] : null
  if (!meal && picks.length === 0 && continuation) {
    for (const previous of users.slice(start, -1).reverse()) {
      const oldList = parseList(previous)
      const found = mealSelection(oldList ? previous.slice(0, previous.indexOf(oldList)) : previous)
      if (found.length > 0) { meal = found.length === 1 ? found[0] : null; break }
    }
  }
  return { meal, ingredients: list === null || negatedList ? null : list.split(/[,;]/).map(s => s.trim().replace(/[.!]$/, "")).filter(Boolean), unsafe }
}

const aliases: Record<string, number> = {
  "arroz branco cozido": 3, "peito de frango grelhado sem pele": 410,
  "feijao carioca cozido": 561, "ovo cozido": 488, "azeite extravirgem": 260,
}
function exactIngredient(name: string) {
  return verifiedFoodCatalog.find(f => norm(f.name) === norm(name) || f.row === aliases[norm(name)])
}
const zero = (): NutritionTotals => ({ calories: 0, protein: 0, carbs: 0, fats: 0 })
function totals(foods: unknown[]): NutritionTotals | null {
  const result = zero()
  for (const f of foods) {
    const values = readAdjustmentMacros(f)
    if (!values) return null
    for (const k of keys) result[k] += values[k]
  }
  return result
}
const bread = new Set([48, 52, 53, 54])
const maxGrams = (f: CatalogFood) => Math.min(f.maxGrams ?? 500, f.fats >= 80 ? 20 : f.fats >= 40 ? 40 : 500)
const minGrams = (f: CatalogFood) => f.fats >= 80 ? 1 : f.fats >= 40 ? 5 : 10

// For at most six explicitly available foods, enumerate subsets and solve a
// bounded LP minimizing relative nutrient error. Check actual integer portions
// with the existing validator before returning anything; failure is safe.
export function findIzaMealAlternative(entries: CatalogFood[], target: NutritionTotals, meal: any, allMeals: any[], selected: number, preferred: string[]) {
  if (!entries.length || entries.length > 6 || target.calories <= 0 || !keys.every(k => Number.isFinite(target[k]) && target[k] >= 0)) return null
  let best: { foods: ReturnType<typeof foodFromCatalog>[]; totals: NutritionTotals; error: number; preferred: number } | null = null
  for (let mask = 1; mask < 1 << entries.length; mask++) {
    const subset = entries.filter((_, i) => mask & (1 << i))
    const n = subset.length, dim = n + 4
    if (n > getMealFoodLimit(meal.name) || subset.every(f => f.fats >= 80)) continue
    const min = subset.map(minGrams), max = subset.map(maxGrams)
    const a: number[][] = [], b: number[] = []
    const add = (row: number[], bound: number) => { a.push(row); b.push(bound) }
    const blank = () => Array(dim).fill(0) as number[]
    for (let i = 0; i < n; i++) { const row = blank(); row[i] = 1; add(row, max[i] - min[i]) }
    for (const [idx, key] of keys.entries()) {
      const weights = subset.map(f => f[key] / 100)
      const offset = weights.reduce((sum, w, i) => sum + w * min[i], 0)
      const d = blank(); weights.forEach((w,i) => { d[i] = w }); d[n + idx] = -1
      add(d, target[key] - offset)
      const inverse = blank(); weights.forEach((w,i) => { inverse[i] = -w }); inverse[n+idx] = -1
      add(inverse, offset - target[key])
      const cap = blank(); cap[n+idx] = 1; add(cap, target[key] * 0.05)
    }
    for (const [filter, cap] of [[(f: CatalogFood) => bread.has(f.row), 70], [(f: CatalogFood) => [1,3].includes(f.row),300], [(f: CatalogFood) => f.fats >= 80,20]] as const) {
      const row = blank(); subset.forEach((f,i) => { if (filter(f)) row[i]=1 })
      add(row, cap - min.reduce((sum,m,i)=>sum + row[i]*m,0))
    }
    const c = [...Array(n).fill(0), ...keys.map(k => -1 / Math.max(1,target[k]))]
    const sol = solveLinearProgram(a,b,c)
    if (!sol) continue
    for (let rounding = 0; rounding < 1 << n; rounding++) {
      const grams = subset.map((_,i) => (rounding & (1<<i) ? Math.ceil : Math.floor)(sol[i]+min[i]+1e-8))
      if (grams.some((g,i) => g < min[i] || g > max[i]) || grams.reduce((s,g,i)=>s+(bread.has(subset[i].row)?g:0),0)>70 || grams.reduce((s,g,i)=>s+(subset[i].fats>=80?g:0),0)>20) continue
      const foods = subset.map((f,i) => foodFromCatalog(f,grams[i]))
      const actual = totals(foods)!
      if (!keys.every(k => withinNutritionTarget(actual[k],target[k]))) continue
      const error = keys.reduce((s,k)=>s+Math.abs(actual[k]-target[k])/Math.max(1,target[k]),0)
      const preferenceScore = subset.filter(f=>preferred.some(p=>p.length>=3 && (norm(f.name)===p || norm(f.name).startsWith(p+" ")))).length
      if (best && (error > best.error + 1e-8 || (Math.abs(error-best.error)<=1e-8 && preferenceScore <= best.preferred))) continue
      if (foods.length === meal.foods.length && foods.every(f => meal.foods.some((old: any) => norm(old.name) === norm(f.name) && String(old.quantity).replace(/\s/g,"") === f.quantity))) continue
      if (!validateAdjustmentMeal({foods}, meal.name, target).meal) continue
      // This is a temporary replacement, not a daily plan repair. A legacy
      // violation in an untouched meal must not prevent an otherwise valid
      // meal without yogurt. For any newly suggested yogurt, retain the full
      // day limit and require a verifiable amount in every other meal.
      if (dailyDietPracticalityErrors({meals:[{...meal,foods}]}).length) continue
      if (foods.some(isYogurtPortion) && dailyDietPracticalityErrors({meals: allMeals.map((m,i)=>i===selected?{...m,foods}:m)}).length) continue
      best={foods,totals:actual,error,preferred:preferenceScore}
    }
  }
  return best
}
const noMedical = (v:unknown) => v == null || (typeof v === "string" && /^(|nao|nenhum|nenhuma|sem|nada)$/i.test(norm(v))) || (Array.isArray(v) && v.length === 0)
const fmt = (n:number) => n.toLocaleString("pt-BR",{maximumFractionDigits:2})
const display = (t:NutritionTotals) => `${fmt(t.calories)} kcal | Proteínas ${fmt(t.protein)} g | Carboidratos ${fmt(t.carbs)} g | Gorduras ${fmt(t.fats)} g`

export function buildIzaMealReply(request: NonNullable<ReturnType<typeof izaMealRequest>>, user:any, audit:any): IzaReply {
  const q = user.quizData ?? {}, personal = user.personalData ?? {}
  const age = Number(q.age ?? personal.age)
  const supplied = { allergies: personal.allergies, foodRestrictions: personal.foodRestrictions, dietaryRestrictions: personal.dietaryRestrictions, allergyDetails: personal.allergyDetails, dietType: personal.dietType }
  const restrictions = foodRestrictionProfile(q,supplied)
  const health = restrictionEntries(q.healthConditions)
  const unknownHealth = health.some(h => !restrictions.entries.includes(h))
  if (request.unsafe || !Number.isFinite(age) || age<18 || age>120 || (personal.age!=null && Number(personal.age)<18) || !noMedical(personal.medicalConditions) || !noMedical(q.medicalConditions) || unknownHealth || q.pregnant === true || personal.pregnant === true || q.pregnancy === true || personal.pregnancy === true || q.gestante === true || personal.gestante === true) return reply("Para calcular porções com segurança, preciso que um profissional qualificado confira seu perfil e eventuais restrições ou condições de saúde. Não vou propor uma refeição sem essa confirmação.",true)
  if (restrictions.unresolved.length) return reply(RESTRICTION_REVIEW_MESSAGE,true)
  const allowed = allowedFoodsForProfile(q,supplied)
  if (!allowed.length) return reply("Não consigo verificar uma alternativa compatível com os dados da sua dieta. Confira seu perfil com um profissional qualificado; não vou improvisar porções.",true)
  const meals = audit?.dietPlan?.meals
  if (!Array.isArray(meals) || !meals.length) return reply("Ainda não encontrei uma dieta cadastrada com refeições para comparar. Confira sua dieta no app.",true)
  const names = meals.map((m:any)=>norm(m.name))
  const matches = names.map((name:string,i:number)=>name===request.meal?i:-1).filter((i:number)=>i>=0)
  if (matches.length!==1) return reply("Qual refeição da sua dieta você não consegue fazer hoje? Informe o nome da refeição. " + askIngredients)
  const i = matches[0], meal = meals[i]
  if (!Array.isArray(meal.foods) || !meal.foods.length || meal.foods.some((f:any)=>typeof f?.name !== "string" || !hasValidFoodQuantity(f.name,f.quantity) || /nao informad|whey|hipercalorico|suplemento|mass gainer/.test(norm(f.name)+" "+norm(f.quantity)))) return reply("Sua refeição registrada tem dados incompletos ou suplementação que não consigo comparar com segurança. Não vou estimar valores ausentes.",true)
  const target = totals(meal.foods)
  if (!target || target.calories<=0 || !validateAdjustmentMeal(meal, meal.name, target).meal || !keys.every(k=>typeof meal.actualMacros?.[k]==="number" && Math.abs(meal.actualMacros[k]-target[k])<=0.051)) return reply("Não encontrei valores nutricionais registrados e consistentes para essa refeição. Não vou inventar uma equivalência.",true)
  if (!request.ingredients?.length) return reply(askIngredients)
  if (request.ingredients.length>6) return reply("Envie até seis ingredientes disponíveis, com tipo e preparo, separados por vírgulas.")
  const resolved = request.ingredients.map(exactIngredient)
  if (resolved.some(f=>!f)) return reply("Não reconheci com segurança todos os ingredientes na tabela nutricional verificada. Informe exatamente o tipo e o preparo de cada alimento, ou envie outra lista. Não vou calcular com valores presumidos.")
  const entries = [...new Map((resolved as CatalogFood[]).map(f=>[f.id,f])).values()]
  if (entries.some(f=>!allowed.some(a=>a.id===f.id))) return reply("Um ou mais ingredientes informados não são verificáveis como compatíveis com sua dieta e restrições registradas. Envie somente ingredientes compatíveis. "+(restrictions.active?RESTRICTION_CROSS_CONTACT_NOTICE:""),true)
  const preferred = Object.values(q.foodPreferences ?? {}).flat().filter((x):x is string=>typeof x==="string").map(norm)
  const result = findIzaMealAlternative(entries,target,meal,meals,i,preferred)
  if (!result) return reply("Com esses ingredientes, não encontrei porções verificadas que mantenham calorias, proteínas, carboidratos e gorduras dentro de 5% de cada valor registrado. Se puder, envie outra lista com ingredientes compatíveis. Não vou inventar uma equivalência.")
  return reply("Alternativa apenas para hoje, se tiver as quantidades indicadas:\n"+result.foods.map(f=>`• ${f.name}: ${f.quantity}`).join("\n")+"\n\nRefeição registrada: "+display(target)+"\nAlternativa calculada: "+display(result.totals)+"\n\nOs quatro valores estão dentro de ±5% dos registrados (estimativas da tabela TACO, podem variar conforme preparo/rótulo). Sua dieta salva e suplementos permanecem iguais."+(restrictions.active?" "+RESTRICTION_CROSS_CONTACT_NOTICE:""))
}
