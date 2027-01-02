import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
const base = new URL('../', import.meta.url)
registerHooks({resolve(specifier,context,nextResolve) {
  if (specifier.startsWith('@/')) return nextResolve(new URL(specifier.slice(2)+'.ts',base).href,context)
  return nextResolve(specifier,context)
}})
const {izaMealRequest,buildIzaMealReply,findIzaMealAlternative}=await import('../lib/iza-meal-alternative.ts')
const {foodFromCatalog,verifiedFoodCatalog}=await import('../lib/verified-food-catalog.ts')
const {buildDietFeedbackAudit}=await import('../lib/plan-feedback-audit.ts')
const {withinNutritionTarget}=await import('../lib/plan-optimization-rules.ts')
const u=content=>({role:'user',content})
const a=content=>({role:'assistant',content})
const quick='Preciso de uma alternativa de refeição só para hoje, sem mudar minha dieta.'
const list='tenho: arroz branco cozido, peito de frango sem pele grelhado, feijão-carioca cozido, azeite extravirgem'
const food=(row,g)=>foodFromCatalog(verifiedFoodCatalog.find(f=>f.row===row),g)
const targetFoods=[food(3,150),food(410,130),food(561,90),food(260,8)]
const sum=foods=>Object.fromEntries(['calories','protein','carbs','fats'].map(k=>[k,foods.reduce((s,f)=>s+f[k],0)]))
function fixture(){
  const user={quizData:{age:30,diet:'nao-sigo',allergies:'nao'},dietPlan:{meals:[{name:'Almoço',foods:targetFoods.map((f,i)=>({...f,name:'Registrado '+i}))}]}}
  return user
}
const request=izaMealRequest([u(quick),a('Qual?'),u('Almoço'),a('Ingredientes?'),u(list)])
test('quick action asks for meal, then current exact ingredients; unrelated conversation unaffected',()=>{
  assert.equal(izaMealRequest([u('Como usar FitGoal?')]),null)
  assert.equal(izaMealRequest([u(quick)]).meal,null)
  assert.equal(izaMealRequest([u(quick),a('Qual?'),u('Almoço')]).meal,'almoco')
  assert.equal(request.ingredients.length,4)
  assert.equal(request.meal,'almoco')
  assert.equal(izaMealRequest([u(quick),a('Qual?'),u('Como usar minha assinatura?')]),null)
  assert.equal(izaMealRequest([u('Quero trocar o exercício do treino hoje')]),null)
})
test('verified portions meet all four original registered targets; no mutations',()=>{
  const user=fixture(), before=JSON.stringify(user), audit=buildDietFeedbackAudit(user)
  const entries=[3,410,561,260].map(row=>verifiedFoodCatalog.find(f=>f.row===row))
  const r=findIzaMealAlternative(entries,sum(targetFoods),audit.dietPlan.meals[0],audit.dietPlan.meals,0,[])
  assert.ok(r)
  for(const k of Object.keys(r.totals)) assert.ok(withinNutritionTarget(r.totals[k],sum(targetFoods)[k]))
  for(const f of r.foods) assert.deepEqual(f,foodFromCatalog(verifiedFoodCatalog.find(c=>c.id===f.catalogId),parseInt(f.quantity)))
  const reply=buildIzaMealReply(request,user,audit)
  assert.match(reply.response,/Alternativa apenas para hoje/)
  assert.match(reply.response,/±5%/)
  assert.match(reply.response,/permanecem iguais/)
  assert.equal(JSON.stringify(user),before)
})
test('temporary non-yogurt alternative works on a legacy diet with excessive yogurt elsewhere; new yogurt still obeys the day limit',()=>{
  const user=fixture()
  user.dietPlan.meals.push({name:'Café da Manhã',foods:[food(448,400)]},{name:'Lanche da Tarde',foods:[food(448,400)]})
  const audit=buildDietFeedbackAudit(user)
  assert.match(buildIzaMealReply(request,user,audit).response,/Alternativa apenas para hoje/)
  const realSnack={name:'Lanche da Manhã',foods:[food(225,200),food(587,40)]}
  const realSnackEntries=[182,587].map(row=>verifiedFoodCatalog.find(f=>f.row===row))
  const equivalent=findIzaMealAlternative(realSnackEntries,sum(realSnack.foods),realSnack,[realSnack,...user.dietPlan.meals.slice(1)],0,[])
  assert.ok(equivalent)
  assert.ok(Object.keys(equivalent.totals).every(k=>withinNutritionTarget(equivalent.totals[k],sum(realSnack.foods)[k])))
  const yogurt=[food(448,150),food(182,100)]
  const snack={name:'Lanche da Manhã',foods:yogurt.map(f=>({...f,name:'Registrado '+f.name}))}
  const entries=[448,182].map(row=>verifiedFoodCatalog.find(f=>f.row===row))
  assert.ok(findIzaMealAlternative(entries,sum(yogurt),snack,[snack],0,[]))
  assert.equal(findIzaMealAlternative(entries,sum(yogurt),snack,[snack,...user.dietPlan.meals.slice(1)],0,[]),null)
})
test('infeasible, ambiguous food, vegan conflict, allergies and medical context refuse',()=>{
  const user=fixture(), audit=buildDietFeedbackAudit(user)
  for(const ingredients of [['arroz'],['arroz branco cozido']]) assert.doesNotMatch(buildIzaMealReply({...request,ingredients},user,audit).response,/Alternativa apenas/)
  for(const variant of [
    {...user,quizData:{...user.quizData,age:16}},
    {...user,quizData:{...user.quizData,diet:'vegano'}},
    {...user,quizData:{...user.quizData,allergies:'sim',allergyDetails:'frango'}},
    {...user,quizData:{...user.quizData,allergies:'sim'}},
    {...user,personalData:{allergies:'frango'}},
    {...user,personalData:{medicalConditions:'Diabetes'}},
  ]) assert.doesNotMatch(buildIzaMealReply(request,variant,audit).response,/Alternativa apenas/)
  assert.equal(buildIzaMealReply({...request,unsafe:true},user,audit).support,true)
  assert.equal(buildIzaMealReply(request,user,{dietPlan:null}).support,true)
  assert.match(buildIzaMealReply({...request,ingredients:null},user,audit).response,/ingredientes/)
  assert.match(buildIzaMealReply({...request,meal:null},user,audit).response,/Qual refeição/)
})
test('route verifies access and returns deterministic reply before AI, no writes or substitute-food API',()=>{
  const route=readFileSync(new URL('../app/api/chat/route.ts',import.meta.url),'utf8')
  assert.ok(route.indexOf('!hasIzaAccess(user)')<route.indexOf('if (mealRequest)'))
  assert.ok(route.indexOf('if (mealRequest)')<route.indexOf('await meterAI'))
  assert.doesNotMatch(route.replace("usage.set(", "inMemoryThrottle("),/\/api\/substitute-food|\.set\(|\.update\(|\.add\(/)
  assert.match(route,/buildDietFeedbackAudit\(user, undefined, identity.uid\)/)
  assert.match(readFileSync(new URL('../components/iza-conversation.tsx',import.meta.url),'utf8'),/Alternativa de refeição/)
})

test('actual POST performs authenticated meal flow without AI or any database write',async()=>{
  const reads=[]
  const profiles=new Map([['meal-adult',{...fixture(),subscriptionStatus:'active',subscriptionExpiresAt:'2099-01-01T00:00:00Z'}]])
  globalThis.__mealRouteFixture={reads,profiles}
  const fake = {
    '@/lib/firebaseAdmin': `export const adminDb={collection(name){return {doc(id){return {get:async()=>{const {reads,profiles}=globalThis.__mealRouteFixture;reads.push(name+'/'+id);return {exists:profiles.has(id),data:()=>profiles.get(id)}}}}}}}`,
    '@/lib/require-user': `export const requireUser=async req=>req.headers.get('authorization')==='Bearer allowed'?{uid:'meal-adult',emailVerified:true}:new Response(null,{status:401})`,
    '@/lib/ai-cost-meter': `export const meterAI=()=>{throw Error('unexpected model')}`,
    'ai': `export const generateText=()=>{throw Error('unexpected model')}`,
    '@ai-sdk/openai': `export const openai={chat(){throw Error('unexpected model')}}`,
    '@/lib/iza-chat-output': `export const izaStructuredOutput=()=>{throw Error('unexpected model')}`,
    '@/lib/workout-load-progress-server': `export const readLoadProgressContext=()=>{throw Error('unexpected data read')}`,
  }
  const mocked=registerHooks({resolve(specifier,context,nextResolve){
    if (fake[specifier]) return {url:'data:text/javascript,'+encodeURIComponent(fake[specifier]),shortCircuit:true}
    return nextResolve(specifier,context)
  }})
  try {
    const {POST}=await import('../app/api/chat/route.ts')
    const post=(messages,auth=true)=>POST(new Request('https://example.test/api/chat',{method:'POST',headers:{...(auth?{authorization:'Bearer allowed'}:{})},body:JSON.stringify({messages})}))
    assert.equal((await post([u(quick)],false)).status,401)
    assert.deepEqual(reads,[])
    const first=await post([u(quick)])
    assert.equal(first.status,200)
    assert.match((await first.json()).response,/Qual refeição/)
    const result=await post([u(quick),a('Qual?'),u('Almoço'),a('Ingredientes?'),u(list)])
    assert.equal(result.status,200)
    assert.match((await result.json()).response,/Alternativa apenas para hoje/)
    assert.deepEqual(reads,['users/meal-adult','users/meal-adult'])
    assert.equal(result.headers.get('cache-control'),'private, no-store')
  } finally {mocked.deregister();delete globalThis.__mealRouteFixture}
})
