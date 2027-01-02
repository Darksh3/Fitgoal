// Restricted administrative probe. The gateway URL, method and headers are
// server-owned; no customer, payment, account or webhook records are queried.
import type { Firestore } from "firebase-admin/firestore"

type Environment = "sandbox" | "production" | "not_configured"
export type AsaasConnectionStatus =
  | "connected" | "not_configured" | "auth_failed" | "permission_denied"
  | "provider_limited" | "provider_unavailable" | "unexpected_response"
  | "timeout" | "network_error" | "rate_limited" | "diagnostic_unavailable"

export type AsaasConnectionResult = {
  environment: Environment
  status: AsaasConnectionStatus
  httpStatus?: number
  verification: "read_only_payment_limits"
  paymentsTested: false
  webhookVerified: false
}

type Env = Record<string, string | undefined>
type Config = { environment: "sandbox" | "production"; key: string; url: string }
const PROBE_INTERVAL_MS = 30_000
const PROBE_TIMEOUT_MS = 6_000
const headers = { "Cache-Control": "private, no-store" }

function configuredEnvironment(env: Env): Environment {
  return env.ASAAS_ENVIRONMENT === "sandbox" || env.ASAAS_ENVIRONMENT === "production"
    ? env.ASAAS_ENVIRONMENT : "not_configured"
}

function probeConfig(env: Env): Config | null {
  const environment = configuredEnvironment(env)
  if (!env.ASAAS_API_KEY?.trim() || environment === "not_configured") return null
  // A live key is never used from preview/local. The checkout live opt-in
  // intentionally remains unrelated to this read-only authentication probe.
  if (environment === "production" && env.VERCEL_ENV !== "production") return null
  return {
    environment, key: env.ASAAS_API_KEY,
    url: environment === "production"
      ? "https://api.asaas.com/v3/payments/limits"
      : "https://api-sandbox.asaas.com/v3/payments/limits",
  }
}

function result(environment: Environment, status: AsaasConnectionStatus, httpStatus?: number): AsaasConnectionResult {
  return {
    environment, status, ...(httpStatus !== undefined ? { httpStatus } : {}),
    verification: "read_only_payment_limits", paymentsTested: false, webhookVerified: false,
  }
}

function classify(httpStatus: number): AsaasConnectionStatus {
  if (httpStatus === 200) return "connected"
  if (httpStatus === 401) return "auth_failed"
  if (httpStatus === 403) return "permission_denied"
  if (httpStatus === 429) return "provider_limited"
  if (httpStatus === 408 || httpStatus === 504) return "timeout"
  if (httpStatus >= 500 && httpStatus < 600) return "provider_unavailable"
  return "unexpected_response"
}

async function probe(config: Config, fetcher: typeof fetch, signal: AbortSignal): Promise<AsaasConnectionResult> {
  try {
    const response = await fetcher(config.url, {
      method: "GET", cache: "no-store", redirect: "error", signal,
      headers: { "User-Agent": "FitGoal-Checkout/1", accept: "application/json", access_token: config.key },
    })
    // Only the response status is retained. Never read, return or log the
    // response body (including provider error details) or any credential.
    if (response.body) void response.body.cancel().catch(() => {})
    const code = response.status >= 100 && response.status <= 599 ? response.status : undefined
    return result(config.environment, code === undefined ? "unexpected_response" : classify(code), code)
  } catch {
    return result(config.environment, signal.aborted ? "timeout" : "network_error")
  }
}

// Firestore infrastructure metadata only: one shared reservation, no customer
// records, no keys, no API result. A failed reservation prevents remote calls.
export async function reserveAsaasConnectionProbe(db: Firestore, now = Date.now()): Promise<boolean> {
  const ref = db.collection("adminDiagnosticRateLimits").doc("asaas_connection")
  return db.runTransaction(async tx => {
    const old = await tx.get(ref)
    const last = old.data()?.lastStartedAtMs
    if (typeof last === "number" && Number.isFinite(last) && now - last < PROBE_INTERVAL_MS) return false
    tx.set(ref, { lastStartedAtMs: now })
    return true
  })
}

type Dependencies = {
  env: Env
  authorized: () => Promise<boolean>
  sameOrigin: (request: Request) => boolean
  reserve: () => Promise<boolean>
  fetcher?: typeof fetch
  signal?: () => AbortSignal
}

export async function handleAsaasConnectionProbe(request: Request, deps: Dependencies): Promise<Response> {
  // Auth and origin precede configuration inspection, reservation and network.
  let authorized = false
  try { authorized = await deps.authorized() } catch { /* fail closed */ }
  if (!authorized) return Response.json({ error: "Não autorizado" }, { status: 401, headers })
  if (!deps.sameOrigin(request)) return Response.json({ error: "Origem não autorizada" }, { status: 403, headers })
  if (request.method !== "POST") return Response.json({ error: "Método não permitido" }, { status: 405, headers })
  const environment = configuredEnvironment(deps.env)
  const config = probeConfig(deps.env)
  if (!config) return Response.json(result(environment, "not_configured"), { status: 503, headers })
  // Body and query string are not consumed. They cannot control the probe.
  try {
    if (!await deps.reserve()) return Response.json(result(environment, "rate_limited"), {
      status: 429, headers: { ...headers, "Retry-After": String(PROBE_INTERVAL_MS / 1000) },
    })
  } catch {
    return Response.json(result(environment, "diagnostic_unavailable"), { status: 503, headers })
  }
  const checked = await probe(config, deps.fetcher ?? fetch, deps.signal?.() ?? AbortSignal.timeout(PROBE_TIMEOUT_MS))
  return Response.json(checked, { headers })
}
