import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { handleAsaasConnectionProbe, reserveAsaasConnectionProbe } from "../lib/asaas-connection-diagnostic.ts"

const secret = "not-a-real-secret-unit-test"
const env = { ASAAS_API_KEY: secret, ASAAS_ENVIRONMENT: "production", VERCEL_ENV: "production", CHECKOUT_LIVE_ENABLED: "false" }
const req = (options = {}) => new Request("https://fitgoal.com.br/api/admin/asaas-connection?url=https://evil.invalid", { method: "POST", ...options })
const counters = () => ({
  reserved: 0, fetched: 0,
  deps: {},
})
const fixture = (overrides = {}) => {
  const c = counters()
  c.deps = {
    env,
    authorized: async () => true,
    sameOrigin: request => request.headers.get("origin") !== "https://evil.invalid",
    reserve: async () => { c.reserved++; return true },
    fetcher: async (url, init) => {
      c.fetched++
      assert.equal(url, "https://api.asaas.com/v3/payments/limits")
      assert.equal(init.method, "GET")
      assert.equal(init.cache, "no-store")
      assert.equal(init.redirect, "error")
      assert.equal(init.body, undefined)
      assert.deepEqual(init.headers, { "User-Agent": "FitGoal-Checkout/1", accept: "application/json", access_token: secret })
      assert.ok(init.signal instanceof AbortSignal)
      return new Response(JSON.stringify({ apiKey: secret, customer: "synthetic-never-return", limits: 123 }), { status: 200 })
    },
    ...overrides,
  }
  return c
}
const parse = async (response, expectedStatus = 200) => {
  assert.equal(response.status, expectedStatus)
  assert.equal(response.headers.get("cache-control"), "private, no-store")
  const raw = await response.text()
  assert.ok(!raw.includes(secret))
  assert.ok(!raw.includes("synthetic-never-return"))
  return JSON.parse(raw)
}

test("production probe is explicit, uses only read-only limits endpoint even with live checkout disabled, returns no data", async () => {
  const c = fixture()
  const result = await parse(await handleAsaasConnectionProbe(req({ body: JSON.stringify({ url: "https://evil.invalid", method: "POST", token: "attacker" }) }), c.deps))
  assert.deepEqual(result, { environment: "production", status: "connected", httpStatus: 200,
    verification: "read_only_payment_limits", paymentsTested: false, webhookVerified: false })
  assert.equal(c.reserved, 1)
  assert.equal(c.fetched, 1)
  assert.equal(env.CHECKOUT_LIVE_ENABLED, "false")
})

test("sandbox probe uses only sandbox endpoint without attempting commercial activation", async () => {
  const c = fixture({ env: { ASAAS_API_KEY: secret, ASAAS_ENVIRONMENT: "sandbox", VERCEL_ENV: "preview" }, fetcher: async (url, init) => {
    assert.equal(url, "https://api-sandbox.asaas.com/v3/payments/limits")
    assert.equal(init.method, "GET")
    return new Response(null, { status: 200 })
  } })
  const result = await parse(await handleAsaasConnectionProbe(req(), c.deps))
  assert.equal(result.environment, "sandbox")
  assert.equal(result.status, "connected")
  assert.equal(result.paymentsTested, false)
})

test("unauthenticated, cross-origin and wrong-method requests cannot reserve or call gateway", async () => {
  const unknown = fixture({ authorized: async () => false })
  assert.deepEqual(await parse(await handleAsaasConnectionProbe(req(), unknown.deps), 401), { error: "Não autorizado" })
  assert.equal(unknown.fetched, 0); assert.equal(unknown.reserved, 0)
  const foreign = fixture()
  assert.equal((await handleAsaasConnectionProbe(req({ headers: { origin: "https://evil.invalid" } }), foreign.deps)).status, 403)
  assert.equal((await handleAsaasConnectionProbe(req({ method: "GET" }), foreign.deps)).status, 405)
  assert.equal(foreign.fetched, 0); assert.equal(foreign.reserved, 0)
})

test("missing key, invalid environment and production key outside production fail closed before reservation", async () => {
  for (const environment of [{...env, ASAAS_API_KEY: ""}, {...env, ASAAS_ENVIRONMENT:"bad"}, {...env, VERCEL_ENV:"preview"}, {...env, VERCEL_ENV:undefined}]) {
    const c = fixture({env:environment})
    const body = await parse(await handleAsaasConnectionProbe(req(), c.deps), 503)
    assert.equal(body.status, "not_configured")
    assert.equal(c.fetched, 0); assert.equal(c.reserved,0)
  }
})

test("rate limit and reservation failure never use gateway", async () => {
  for (const [reserve,status,code] of [[async()=>false,"rate_limited",429],[async()=>{throw new Error(secret)},"diagnostic_unavailable",503]]) {
    const c=fixture({reserve})
    const response=await handleAsaasConnectionProbe(req(),c.deps)
    if(code===429)assert.equal(response.headers.get("retry-after"),"30")
    assert.equal((await parse(response,code)).status,status)
    assert.equal(c.fetched,0)
  }
})

test("the shared Firestore reservation is atomic, concurrent calls allow one and store only timestamp", async () => {
  let doc = null, tail = Promise.resolve()
  const expected = { name: "adminDiagnosticRateLimits", id: "asaas_connection" }
  const db = {
    collection(name){return{doc(id){assert.deepEqual({name,id},expected);return expected}}},
    runTransaction(fn){
      const run = tail.then(()=>fn({
        get: async ref=>{assert.equal(ref,expected);return{data:()=>doc}},
        set: (ref,data)=>{assert.equal(ref,expected);doc=data},
      }))
      tail=run.catch(()=>{})
      return run
    },
  }
  assert.deepEqual(await Promise.all(Array.from({length:6},()=>reserveAsaasConnectionProbe(db,100000))),[true,false,false,false,false,false])
  assert.deepEqual(doc,{lastStartedAtMs:100000})
  assert.equal(await reserveAsaasConnectionProbe(db,129999),false)
  assert.equal(await reserveAsaasConnectionProbe(db,130000),true)
  assert.deepEqual(doc,{lastStartedAtMs:130000})
})

test("provider failures map only allowlisted status and never return body", async () => {
  for (const [code,status] of [[401,"auth_failed"],[403,"permission_denied"],[429,"provider_limited"],[500,"provider_unavailable"],[503,"provider_unavailable"],[408,"timeout"],[504,"timeout"],[404,"unexpected_response"],[204,"unexpected_response"]]) {
    const c=fixture({fetcher:async()=>new Response(code===204?null:JSON.stringify({ message:secret, customer:"synthetic-never-return"}),{status:code})})
    const body=await parse(await handleAsaasConnectionProbe(req(),c.deps))
    assert.equal(body.status,status)
    assert.equal(body.httpStatus,code)
    assert.equal(body.webhookVerified,false)
    assert.equal(body.paymentsTested,false)
  }
})

test("abort/timeouts and thrown response errors cannot leak credentials", async () => {
  const controller=new AbortController()
  controller.abort()
  for (const [signal,status] of [[()=>controller.signal,"timeout"],[()=>new AbortController().signal,"network_error"]]) {
    const c=fixture({signal,fetcher:async()=>{throw new Error("sensitive "+secret)}})
    const body=await parse(await handleAsaasConnectionProbe(req(),c.deps))
    assert.equal(body.status,status)
    assert.equal(body.httpStatus,undefined)
  }
})

test("actual route wires trusted admin auth, existing same-origin check, rate reservation, and POST-only entry; UI never auto probes", () => {
  const source=readFileSync(new URL("../app/api/admin/asaas-connection/route.ts",import.meta.url),"utf8")
  const ui=readFileSync(new URL("../components/admin/checkout-readiness.tsx",import.meta.url),"utf8")
  const readiness=readFileSync(new URL("../app/api/admin/checkout-readiness/route.ts",import.meta.url),"utf8")
  assert.match(source,/export async function POST/)
  assert.doesNotMatch(source,/export async function GET/)
  assert.match(source,/authorized: isAdminRequest/)
  assert.match(source,/sameOrigin: isSameOriginAdminRequest/)
  assert.match(source,/reserveAsaasConnectionProbe\(adminDb\)/)
  assert.match(ui,/onClick=\{\(\)=>void checkConnection\(\)\}/)
  assert.match(ui,/Testar conexão Asaas/)
  assert.match(ui,/useEffect\(\(\)=>\{void load\(\)\}/)
  assert.doesNotMatch(readiness,/asaas-connection-diagnostic|fetch\(/)
})

test("actual administrator route executes origin/auth gate and one network mock, including refused second call", async () => {
  const { registerHooks } = await import("node:module")
  const state={admin:false, doc:null, writes:0, calls:0}
  const db={
    collection(name){assert.equal(name,"adminDiagnosticRateLimits");return{doc(id){assert.equal(id,"asaas_connection");return{id}}}},
    async runTransaction(fn){return fn({get:async()=>({data:()=>state.doc}),set:(_,data)=>{state.doc=data;state.writes++}})},
  }
  globalThis.__asaasProbeRouteTest={state,db}
  const mocks={
    "@/lib/adminServerVerify":'export const isAdminRequest=async()=>globalThis.__asaasProbeRouteTest.state.admin',
    "@/lib/firebaseAdmin":'export const adminDb=globalThis.__asaasProbeRouteTest.db',
  }
  const hooks=registerHooks({resolve(specifier,context,next){
    if(mocks[specifier])return {url:"data:text/javascript,"+encodeURIComponent(mocks[specifier]),shortCircuit:true}
    if(specifier.startsWith("@/lib/"))return next(new URL("../lib/"+specifier.slice(6)+".ts",import.meta.url).href,context)
    return next(specifier,context)
  }})
  const existingEnv=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]))
  const oldFetch=globalThis.fetch
  try{
    Object.assign(process.env,env)
    globalThis.fetch=async (url,init)=>{
      state.calls++
      assert.equal(url,"https://api.asaas.com/v3/payments/limits")
      assert.equal(init.method,"GET"); assert.equal(init.headers.access_token,secret)
      return new Response(null,{status:200})
    }
    const {POST}=await import("../app/api/admin/asaas-connection/route.ts")
    const post=origin=>POST(req({headers:{origin,"sec-fetch-site":origin==="https://fitgoal.com.br"?"same-origin":"cross-site"}}))
    assert.equal((await post("https://fitgoal.com.br")).status,401)
    state.admin=true
    assert.equal((await post("https://evil.invalid")).status,403)
    assert.equal(state.calls,0);assert.equal(state.writes,0)
    assert.equal((await parse(await post("https://fitgoal.com.br"))).status,"connected")
    assert.equal((await parse(await post("https://fitgoal.com.br"),429)).status,"rate_limited")
    assert.equal(state.calls,1);assert.equal(state.writes,1)
    assert.deepEqual(Object.keys(state.doc),["lastStartedAtMs"])
  }finally{
    hooks.deregister();globalThis.fetch=oldFetch;delete globalThis.__asaasProbeRouteTest
    for(const [key,value] of Object.entries(existingEnv)){if(value===undefined)delete process.env[key];else process.env[key]=value}
  }
})
