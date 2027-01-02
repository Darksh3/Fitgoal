import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
const hooks=registerHooks({resolve(specifier,context,next){return next(specifier==='./exercise-poster-contract'?specifier+'.ts':specifier,context)}})
const {createPosterCache}=await import('../lib/exercise-poster-cache.ts')
const {parsePosterRefs,safePosterData,POSTER_BATCH_LIMIT}=await import('../lib/exercise-poster-contract.ts')
hooks.deregister()
const ref=(id,source='zip')=>({id,source})
const sample=Buffer.from('RIFF0000WEBP1234').toString('base64')
test('posters accept only bounded unique static catalog IDs, no URLs or video fields',()=>{
  assert.deepEqual(parsePosterRefs([ref('0017'),ref('0017'),ref('0028','local')]),[ref('0017'),ref('0028','local')])
  for(const x of [[],[{id:'../bad',source:'zip'}],[{id:'0017',source:'vital'}],[{...ref('0017'),kind:'video'}],Array.from({length:13},()=>ref('0001'))])assert.equal(parsePosterRefs(x),null)
  assert.ok(safePosterData(sample));assert.equal(safePosterData('javascript:alert(1)'),false)
})
test('warm cache deduplicates concurrent requests and serves the existing poster immediately',async()=>{
  let owner='a',calls=0,t=0;const c=createPosterCache(()=>owner,async(uid,refs)=>{calls++;assert.equal(uid,'a');return {items:refs.map(r=>({key:r.source+':'+r.id,data:sample}))}},()=>t)
  const [a,b,d]=await Promise.all([c.get(ref('0017')),c.get(ref('0017')),c.get(ref('0028','local'))]);assert.equal(a,b);assert.equal(a,d);assert.equal(calls,1);assert.equal(c.peek(ref('0017')),a);await c.get(ref('0017'));assert.equal(calls,1)
  t=300_001;assert.equal(c.peek(ref('0017')),undefined);await c.get(ref('0017'));assert.equal(calls,2)
})
test('owner change clears private posters and discards an in-flight reply; no anonymous fetch',async()=>{
  let uid='a',finish;const c=createPosterCache(()=>uid,async(_uid,refs)=>new Promise(r=>{finish=()=>r({items:[{key:'zip:0017',data:sample}]})}))
  const pending=c.get(ref('0017'));await Promise.resolve();uid='b';assert.equal(c.peek(ref('0017')),undefined);finish();assert.equal(await pending,undefined);assert.equal(c.peek(ref('0017')),undefined);uid=undefined;assert.equal(await c.get(ref('0017')),undefined)
})
test('maximum batch and partial response; warm path never requests videos or invokes remote API',async()=>{
  let calls=[];const c=createPosterCache(()=> 'a',async(uid,refs)=>{calls.push(refs);return {items:refs.slice(0,1).map(r=>({key:r.source+':'+r.id,data:sample}))}})
  const values=await Promise.all(Array.from({length:15},(_,i)=>c.get(ref(String(i).padStart(4,'0')))));assert.ok(calls.every(x=>x.length<=POSTER_BATCH_LIMIT));assert.equal(calls.length,2);assert.equal(values.filter(Boolean).length,2)
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const route=read('app/api/exercise-posters/route.ts');assert.ok(route.indexOf('await requireUser(req)')<route.indexOf('await readHostedZipMedia'));assert.match(route,/isZipMediaEnabled/);assert.match(route,/private, no-store/);assert.doesNotMatch(route,/getVitalVideo|readHostedZipMedia\([^,]+,'video'|readProtectedExerciseAsset\([^,]+,'video'/)
  assert.match(read('components/exercise-video.tsx'),/\{open && <VideoPlayer/);assert.match(read('components/fitgoal-weekly-workout.tsx'),/preloadExercisePosters\(planned.option.day.exercises\)/)
})
test('actual batch route rejects unauthenticated requests and only serves authorized enabled static posters',async()=>{
  const reads=[];globalThis.__posterReads=reads; const hook=registerHooks({resolve(specifier,context,next){const mocks={
  '@/lib/require-user':`export const requireUser=async req=>req.headers.get('authorization')==='Bearer ok'?{uid:'fixture'}:new Response(null,{status:401})`,
  '@/lib/protected-exercise-media':`export const readProtectedExerciseAsset=async(id,kind)=>{globalThis.__posterReads.push(['local',id,kind]);return Buffer.from('RIFF0000WEBP1234')}`,
  '@/lib/zip-hosted-media':`export const hasHostedZipMedia=id=>id==='0017';export const readHostedZipMedia=async(id,kind)=>{globalThis.__posterReads.push(['zip',id,kind]);return Buffer.from('RIFF0000WEBP1234')}`};if(mocks[specifier])return {url:'data:text/javascript,'+encodeURIComponent(mocks[specifier]),shortCircuit:true};if(specifier.startsWith('@/'))return next(new URL('../'+specifier.slice(2)+'.ts',import.meta.url).href,context);return next(specifier,context)}})
  const priorEnv=process.env.VERCEL_ENV,priorFlag=process.env.NEXT_PUBLIC_FITGOAL_ZIP_ENABLED,priorPreview=process.env.NEXT_PUBLIC_FITGOAL_ZIP_PREVIEW;
  try{const {POST}=await import('../app/api/exercise-posters/route.ts');process.env.VERCEL_ENV='production';delete process.env.NEXT_PUBLIC_FITGOAL_ZIP_ENABLED;delete process.env.NEXT_PUBLIC_FITGOAL_ZIP_PREVIEW;
    const post=(items,auth=true)=>POST(new Request('https://example.invalid/api/exercise-posters',{method:'POST',headers:auth?{authorization:'Bearer ok'}:{},body:JSON.stringify({items})}));assert.equal((await post([ref('0017')],false)).status,401);assert.deepEqual(reads,[]);assert.equal((await post([{id:'../x',source:'zip'}])).status,400)
    let r=await post([ref('0017'),ref('0028','local'),ref('9999')]);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal((await r.json()).items.length,1);assert.deepEqual(reads,[['local','0028','poster']]);process.env.NEXT_PUBLIC_FITGOAL_ZIP_ENABLED='true';r=await post([ref('0017')]);assert.equal((await r.json()).items[0].key,'zip:0017');assert.deepEqual(reads.at(-1),['zip','0017','poster']);
  }finally{hook.deregister();delete globalThis.__posterReads;for(const [k,v] of [['VERCEL_ENV',priorEnv],['NEXT_PUBLIC_FITGOAL_ZIP_ENABLED',priorFlag],['NEXT_PUBLIC_FITGOAL_ZIP_PREVIEW',priorPreview]])v===undefined?delete process.env[k]:process.env[k]=v}
})
