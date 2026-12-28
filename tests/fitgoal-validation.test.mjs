import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getExerciseCountRange,
  getMealCountByGoal,
  parseNutritionNumber,
  validateAndCalculateDiet,
  withinNutritionTarget,
  mealCompositionErrors, mealCulinaryErrors,
  explicitFoodWeightGrams,
  getMealFoodLimit,
} from '../lib/plan-optimization-rules.ts'
import {
  dietPreferences, formattedNutrition, mealNutrition, nutritionNumber,
  planNutrition, readNutrition, readUserCache, supplementQuantity,
  visibleMealFoods, writeUserCache,
} from '../lib/client-plan-view.ts'
import { foodFromCatalog, verifiedFoodCatalog } from '../lib/verified-food-catalog.ts'

// Synthetic fixtures for arithmetic/contract tests only, not nutritional
// recommendations or real food composition values. No Firebase/OpenAI calls.
const totals = { calories: 1000, protein: 50, carbs: 100, fats: 400 / 9 }
const fixture = () => ({
  meals: Array.from({ length: 4 }, (_, i) => ({
    name: `Refeição ${i + 1}`,
    totalCalories: 9999,
    foods: [{ name: `Alimento sintético ${i + 1}`, quantity: '100g',
      calories: 250, protein: 12.5, carbs: 25, fats: 100 / 9 }],
  })),
})
const validate = plan => validateAndCalculateDiet(plan, 4, totals)

test('soma valores dos alimentos e substitui apenas totalCalories da refeição', () => {
  const plan = fixture()
  plan.meals[0].foods[0].protein = '12,5'
  const result = validate(plan)
  assert.equal(result.isValid, true)
  assert.deepEqual(result.totals, totals)
  assert.deepEqual(plan.meals.map(m => m.totalCalories), [250, 250, 250, 250])
  assert.equal(plan.meals[0].foods[0].quantity, '100g')
  assert.equal(plan.meals[0].foods[0].protein, 12.5)
})

test('aceita até ±5% da meta própria de cada indicador, rejeita fora da faixa', () => {
  for (const [key, target] of Object.entries(totals)) {
    const limit = target * 0.05
    for (const sign of [-1, 1]) {
      const plan = fixture()
      plan.meals[0].foods[0][key] += limit * sign
      assert.equal(validate(plan).isValid, true, `${key} ${sign * limit}`)
      const rejected = fixture()
      rejected.meals[0].foods[0][key] += (limit + 0.01) * sign
      assert.equal(validate(rejected).isValid, false, `${key} ${sign * (limit + 0.01)}`)
    }
  }
})

test('a tolerância não permite violar um piso de segurança explícito', () => {
  const plan = fixture()
  assert.ok(validateAndCalculateDiet(plan, 4, totals, { calories: 1000 }).isValid)
  plan.meals[0].foods[0].calories -= 20
  const result = validateAndCalculateDiet(plan, 4, totals, { calories: 1000 })
  assert.equal(result.isValid, false)
  assert.match(result.errors[0], /limite mínimo/)
  assert.ok(validate(plan).isValid)
})

test('tolerância proporcional não transforma uma meta zero em margem absoluta', () => {
  assert.ok(withinNutritionTarget(0, 0))
  assert.ok(!withinNutritionTarget(0.01, 0))
  assert.ok(withinNutritionTarget(105, 100))
  assert.ok(!withinNutritionTarget(105.01, 100))
  assert.ok(!withinNutritionTarget(NaN, 100))
  assert.ok(!withinNutritionTarget(1, -1))
})

for (const [name, mutate] of [
  ['contagem incorreta', p => p.meals.pop()],
  ['refeição nula', p => { p.meals[0] = null }],
  ['refeição sem nome', p => { delete p.meals[0].name }],
  ['nome em branco', p => { p.meals[0].name = ' ' }],
  ['refeição vazia', p => { p.meals[0].foods = [] }],
  ['alimento nulo', p => { p.meals[0].foods[0] = null }],
  ['alimento sem nome', p => { delete p.meals[0].foods[0].name }],
  ['macro negativo', p => { p.meals[0].foods[0].protein = -1 }],
  ['sufixo inválido em valor nutricional', p => { p.meals[0].foods[0].protein = '12.5kcal' }],
  ['macro ausente', p => { delete p.meals[0].foods[0].fats }],
  ['calorias incoerentes compensadas entre alimentos', p => {
    p.meals[0].foods[0].calories = 0
    p.meals[1].foods[0].calories = 500
  }],
]) {
  test(`rejeita ${name} sem exceção ou dieta fabricada`, () => {
    const plan = fixture()
    mutate(plan)
    const result = validate(plan)
    assert.equal(result.isValid, false)
    assert.ok(result.errors.length > 0)
  })
}

for (const quantity of [0, -100, '0g', '-100g', '−100g', '- 1 colher', 'sem quantidade',
  '100 desconhecido', '1/0 xícara', '0/2 xícara', '', null, {}, 'à vontade']) {
  test(`rejeita quantidade não mensurável: ${JSON.stringify(quantity)}`, () => {
    const plan = fixture()
    plan.meals[0].foods[0].quantity = quantity
    assert.equal(validate(plan).isValid, false)
  })
}

for (const quantity of [100, '100', '100g', '150 g (cozido)', '1,5 xícara',
  '1/2 xícara', '1 1/2 xícara', '½ xícara', 'uma porção', 'meia xícara',
  'aprox. 100 g', '2 colheres de sopa', '1 scoop', '1 c. de sopa', '1 unidade média']) {
  test(`preserva quantidade válida: ${JSON.stringify(quantity)}`, () => {
    const plan = fixture()
    plan.meals[0].foods[0].quantity = quantity
    assert.equal(validate(plan).isValid, true)
    assert.equal(plan.meals[0].foods[0].quantity, quantity)
  })
}

test('aceita contagem do alimento nomeado (ex: 2 ovos)', () => {
  const plan = fixture()
  Object.assign(plan.meals[0].foods[0], { name: 'Ovo cozido', quantity: '2 ovos' })
  assert.equal(validate(plan).isValid, true)
})

test('preserva salada livre sem inferir nutrientes nem liberar porções de outros alimentos', () => {
  const plan = fixture()
  Object.assign(plan.meals[0].foods[0], { name: 'Salada de folhas', quantity: 'à vontade (sem tempero)' })
  const foodBefore = structuredClone(plan.meals[0].foods[0])
  assert.equal(validate(plan).isValid, true)
  assert.deepEqual(plan.meals[0].foods[0], foodBefore)
  delete plan.meals[0].foods[0].protein
  assert.equal(validate(plan).isValid, false)
})

test('tolera diferença moderada por fibra/arredondamento sem modificar números', () => {
  const plan = fixture()
  plan.meals[0].foods[0].calories = 180
  plan.meals[1].foods[0].calories = 320
  assert.equal(validate(plan).isValid, true)
  assert.equal(plan.meals[0].foods[0].calories, 180)
  assert.equal(plan.meals[1].foods[0].calories, 320)
})

test('não certifica composição real: valor matematicamente coerente ainda precisa de fonte', () => {
  const plan = fixture()
  plan.meals[0].foods[0].name = 'Alimento propositalmente sem referência externa'
  assert.equal(validate(plan).isValid, true)
})

test('o validador continua aceitando todos os registros do catálogo', () => {
  for (const record of verifiedFoodCatalog) {
    for (const grams of [1, 50, 60]) {
      const food = foodFromCatalog(record, grams)
      const actual = { calories: food.calories, protein: food.protein, carbs: food.carbs, fats: food.fats }
      const result = validateAndCalculateDiet({ meals: [{ name: 'fixture', foods: [food] }] }, 1, actual)
      assert.equal(result.isValid, true, `${record.id}, ${grams}g: ${result.errors.join('; ')}`)
    }
  }
})

test('conversão de tipos e finitude', () => {
  assert.equal(parseNutritionNumber('4,5'), 4.5)
  for (const value of ['4g', '', null, Infinity, NaN]) assert.equal(parseNutritionNumber(value), null)
})

for (const [duration, min, max] of [['15-30', 6, 6], ['30-45', 6, 7], ['45-60', 7, 8], ['60+', 8, 12]]) {
  test(`mantém quantidade de exercícios para ${duration}`, () => {
    const actual = getExerciseCountRange(duration)
    assert.equal(actual.min, min)
    assert.equal(actual.max, max)
  })
}

for (const [goal, count] of [['ganhar-massa', 5], ['perder-peso', 4], [['ganhar-massa', 'perder-peso'], 5]]) {
  test(`mantém configuração de refeições para ${JSON.stringify(goal)}`, () => {
    const config = getMealCountByGoal(goal)
    assert.equal(config.count, count)
    assert.equal(config.names.length, count)
    assert.ok(Math.abs(config.distribution.reduce((a, b) => a + b, 0) - 1) < 1e-10)
  })
}

test('interface lê gordura antiga e atual, sem somar aliases duas vezes', () => {
  const values = { calories: 100, protein: 10, carbs: 10, fat: 2 }
  assert.equal(readNutrition(values).fats, 2)
  assert.equal(readNutrition({ ...values, fats: 3 }).fats, 3)
  assert.equal(readNutrition({ ...values, fats: 0 }).fats, 0)
  assert.equal(supplementQuantity({ quantity: '30g', portion: 'dose' }), '30g')
  assert.equal(supplementQuantity({ portion: 'dose' }), 'dose')
})

test('interface não exibe zero fabricado para nutrientes legados desconhecidos', () => {
  const legacy = readNutrition('Alimento antigo: 120 kcal')
  assert.equal(legacy.calories, 120)
  assert.equal(legacy.protein, null)
  assert.equal(legacy.carbs, null)
  assert.equal(legacy.fats, null)
  assert.equal(formattedNutrition(legacy).protein, 'Dados não disponíveis')
  assert.equal(nutritionNumber('12,5 g'), 12.5)
  assert.equal(nutritionNumber('-1'), null)
  assert.equal(nutritionNumber('0g'), 0)
})

const viewFood = (name, calories = 100) => ({ name, calories, protein: 10, carbs: 10, fats: 2 })
test('soma suplemento no resultado visível exatamente uma vez, para formatos antigos/novos', () => {
  for (const supplement of [{ calories: 50, protein: 5, carbs: 3, fat: 1 }, { calories: 50, protein: 5, carbs: 3, fats: 1 }]) {
    const plan = { meals: [{ foods: [viewFood('A')] }], supplements: [supplement] }
    assert.deepEqual(planNutrition(plan), { calories: 150, protein: 15, carbs: 13, fats: 3 })
    assert.deepEqual(planNutrition({ ...plan, supplements: [] }), { calories: 100, protein: 10, carbs: 10, fats: 2 })
  }
})

test('foodIndex negativo indica remoção física já contabilizada, e o overlay mantém índice original', () => {
  const meal = { foods: [viewFood('A'), viewFood('B', 200), viewFood('C', 300)] }
  const removedFoods = [{ mealIndex: 0, foodIndex: -1, name: 'removido', calories: 100 }, { mealIndex: 0, foodIndex: 1, name: 'B', calories: 200 }]
  assert.deepEqual(visibleMealFoods(meal.foods, 0, removedFoods).map(f => f.originalIndex), [0, 2])
  const actual = mealNutrition(meal, 0, { removedFoods, addedFoods: [{ ...viewFood('D', 50), mealIndex: 0 }] })
  assert.equal(actual.calories, 450)
  assert.equal(actual.protein, 30)
})

test('overlay antigo com nome incompatível não apaga alimento substituído', () => {
  const foods = [viewFood('Novo alimento')]
  const stale = [{ mealIndex: 0, foodIndex: 0, name: 'Alimento antigo', calories: 100 }]
  assert.equal(visibleMealFoods(foods, 0, stale).length, 1)
})

test('sem dieta disponível, todos os valores são desconhecidos, não metas presumidas', () => {
  for (const plan of [null, undefined, { meals: [] }]) {
    assert.deepEqual(planNutrition(plan), { calories: null, protein: null, carbs: null, fats: null })
  }
})

test('cache antigo só é aceito no quiz com UID explícito igual, e cache novo é isolado', () => {
  const map = new Map()
  const storage = { getItem: key => map.get(key) || null, setItem: (key, value) => map.set(key, value) }
  map.set('quizData', JSON.stringify({ uid: 'a', goal: 'fixture' }))
  assert.deepEqual(readUserCache(storage, 'a', 'quizData'), { uid: 'a', goal: 'fixture' })
  assert.equal(readUserCache(storage, 'b', 'quizData'), null)
  map.set('dietPlan', JSON.stringify({ type: 'fixture-global' }))
  assert.equal(readUserCache(storage, 'a', 'dietPlan'), null)
  writeUserCache(storage, 'a', 'dietPlan', { type: 'fixture-scoped' })
  assert.deepEqual(readUserCache(storage, 'a', 'dietPlan'), { type: 'fixture-scoped' })
  assert.equal(readUserCache(storage, 'b', 'dietPlan'), null)
})

test('visualização das preferências usa campos de quiz e perfil sem misturar fontes', () => {
  const quiz = { allergyDetails: 'fixture-A', diet: 'fixture-D', foodPreferences: { fruits: ['fixture'] }, letMadMusclesChoose: true, goal: ['fixture-G'] }
  const result = dietPreferences(quiz, { allergyDetails: 'fixture-B', goal: 'fixture-legacy' })
  assert.deepEqual(result, { allergies: 'fixture-A', dietType: 'fixture-D', foodPreferences: { fruits: ['fixture'] }, letMadMusclesChoose: true, goal: ['fixture-G'] })
})

test("limites de itens são exclusivos do tipo de refeição", () => {
  for (const [name, limit] of [["ALMOÇO", 6], ["Jantar", 6], ["Lanche da Manhã", 5], ["Ceia", 2]]) {
    assert.equal(getMealFoodLimit(name), limit)
    assert.deepEqual(mealCompositionErrors({ name, foods: Array.from({length: limit}, () => ({name: "Item"})) }), [])
    assert.equal(mealCompositionErrors({ name, foods: Array.from({length: limit + 1}, () => ({name: "Item"})) }).length, 1)
  }
})
test("peso de arroz é somado por refeição e nunca deduzido de medida caseira", () => {
  for (const quantity of ["300g", "300 gramas", "0,30 kg", "1 porção (300g)", "300g (1 porção)"]) {
    assert.equal(explicitFoodWeightGrams(quantity), 300)
    assert.deepEqual(mealCompositionErrors({ name: "Almoço", foods: [{name: "Arroz branco cozido", quantity}] }), [])
  }
  for (const quantity of ["301g", "400g", "0,4kg", "1 xícara", "300g (400g)"]) {
    assert.ok(mealCompositionErrors({ name: "Almoço", foods: [{name: "Arroz branco cozido", quantity}] }).length)
  }
  const mixed = [{name: "taco-3", quantity: "180g"}, {name: "Arroz parboilizado cozido", quantity: "130g"}]
  assert.match(mealCompositionErrors({ name: "Almoço", foods: mixed })[0], /310g/)
  assert.deepEqual(mealCompositionErrors({ name: "Almoço", foods: [{name: "Farinha de arroz", quantity: "1 porção"}] }), [])
})

test('macros da refeição substituída aceitam unidades corretas sem alterar os valores', () => {
  const plan=fixture(), original=structuredClone(plan)
  for(const meal of plan.meals) for(const f of meal.foods) {
    f.calories = f.calories+" kcal"
    for(const k of ["protein","carbs","fats"]) f[k]=f[k]+"g"
  }
  assert.equal(validate(plan).isValid,true)
  for(let i=0;i<plan.meals.length;i++) assert.deepEqual(plan.meals[i].foods,original.meals[i].foods)
})

test("exercises principal/core/treadmill are counted separately in every duration",async()=>{
  const {countWorkoutExercises,validWorkoutExerciseCount,workoutExerciseKind}=await import("../lib/plan-optimization-rules.ts")
  for(const [time,n] of [["15-30",6],["30-45",7],["45-60",8],["60+",12]]){
    const main=Array.from({length:n},(_,i)=>({name:"Musculação "+i}))
    const complement=[{name:"Prancha lateral"},{name:"Abdominal na máquina"},{name:"Caminhada na esteira"}]
    assert.deepEqual(countWorkoutExercises([...main,...complement]),{principal:n,core:2,treadmill:1})
    assert.equal(validWorkoutExerciseCount([...main,...complement],time),true)
    assert.equal(validWorkoutExerciseCount([...main,...complement,{name:"Remada"}],time),false)
    assert.equal(validWorkoutExerciseCount([...main,...complement,{name:"Esteira"}],time),false)
    assert.equal(validWorkoutExerciseCount([...main,...complement,{name:"Pallof press"},{name:"Dead bug"}],time),false)
  }
  for(const name of ["Agachamento com ativação do core","Supino com abdômen contraído","Elevação de panturrilha","Remada com apoio"]) assert.equal(workoutExerciseKind(name),"principal")
  assert.equal(workoutExerciseKind("Abdominal infra"),"core")
  assert.equal(workoutExerciseKind("Corrida leve na esteira"),"treadmill")
})

test("8% is an explicit feedback-only tolerance and never changes the default 5% validator",()=>{
  assert.equal(withinNutritionTarget(107,100),false)
  assert.equal(withinNutritionTarget(107,100,.08),true)
  assert.equal(withinNutritionTarget(108.01,100,.08),false)
  assert.equal(withinNutritionTarget(0.01,0,.08),false)
  assert.equal(withinNutritionTarget(110,100,.15),false)
  const p=fixture()
  for(const m of p.meals) m.foods[0].protein*=1.07
  assert.equal(validateAndCalculateDiet(structuredClone(p),4,totals).isValid,false)
  assert.equal(validateAndCalculateDiet(structuredClone(p),4,totals,{},.08).isValid,true)
})

test("automatic snacks reject plain main-meal sides; dish context and other foods remain permitted",()=>{
  for(const name of ["Café da Manhã","Lanche da Manhã","Lanche da Tarde","Ceia"]){
    assert.ok(mealCulinaryErrors({name,foods:[{name:"Feijão-carioca cozido"}]}).length)
    assert.ok(mealCulinaryErrors({name,foods:[{name:"Arroz integral cozido"}]}).length)
    assert.deepEqual(mealCulinaryErrors({name,foods:[{name:"Pão francês"},{name:"Pasta de grão-de-bico"}]}),[])
    assert.ok(mealCulinaryErrors({name,foods:[{name:"Aveia"},{name:"Azeite de oliva"}]}).length)
  }
  assert.deepEqual(mealCulinaryErrors({name:"Almoço",foods:[{name:"Arroz integral cozido"},{name:"Feijão-preto cozido"}]}),[])
})
