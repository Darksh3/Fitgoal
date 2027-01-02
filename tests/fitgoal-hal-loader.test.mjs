import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"

const read = path => readFileSync(new URL("../" + path, import.meta.url),"utf8")
const consumerFiles = [
  "components/protected-route.tsx", "components/chat-interface.tsx", "components/iza-conversation.tsx",
  "components/exercise-video.tsx", "components/stripe-card-form.tsx", "components/checkout-modal.tsx",
  "app/quiz/page.tsx", "app/quiz/results/page.tsx", "app/auth/auth-form.tsx", "app/success/page.tsx", "app/trial/page.tsx",
  "app/checkout/checkout-identity.tsx", "app/checkout/page.tsx", "app/checkout/stripe-embedded-checkout.tsx", "app/complementos-checkout/page.tsx",
  "app/dashboard/analise-corporal/page.tsx", "app/dashboard/complementos/page.tsx", "app/dashboard/page.tsx", "app/dashboard/dieta/page.tsx",
  "app/dashboard/recomendacoes/page.tsx", "app/dashboard/treino/page.tsx", "app/dashboard/dados/page.tsx",
]
test("Hal loader is a compact, centered, single SVG dumbbell with no client timer or network",()=>{
  const svg=read("components/hal-loader.tsx"),css=read("components/hal-loader.module.css")
  assert.match(svg,/viewBox="0 0 32 32"/)
  assert.match(svg,/width=\{size\}[\s\S]*height=\{size\}/)
  assert.match(svg,/fill="currentColor"/)
  assert.match(svg,/aria-hidden="true"/);assert.match(svg,/focusable="false"/);assert.match(svg,/data-hal-loader/)
  assert.doesNotMatch(svg,/useEffect|useState|setTimeout|setInterval|fetch\(|<img|<image/)
  assert.match(css,/transform-box: view-box/);assert.match(css,/transform-origin: 50% 50%/)
  assert.match(css,/animation: hal-loader-rotate 1\.35s linear infinite/)
  assert.match(css,/from \{ transform: rotate\(0deg\); \}/)
  assert.match(css,/to \{ transform: rotate\(360deg\); \}/)
  assert.match(css,/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.rotor \{ animation: none; \}/)
  assert.match(css,/\.brand \{ color: var\(--fg-accent, #47720a\); \}/)
  assert.match(css,/:global\(\.dark\) \.brand \{ color: var\(--fg-accent, #bcf64a\); \}/)
  assert.doesNotMatch(css,/opacity|filter|blur/)
})
test("all consumer status spinners use Hal; no ring or lucide spinner remains in these surfaces",()=>{
  for(const path of consumerFiles){
    const s=read(path)
    assert.match(s,/import HalLoader from "@\/components\/hal-loader"/,path)
    assert.match(s,/<HalLoader size=\{/ ,path)
    assert.doesNotMatch(s,/\bLoader2\b|className="[^"]*animate-spin[^"]*rounded-full|className="[^"]*rounded-full[^"]*animate-spin/,path)
  }
  assert.equal(consumerFiles.reduce((n,path)=>n+(read(path).match(/<HalLoader size=/g)||[]).length,0),30)
  for(const path of ["components/iza-chat.module.css","app/auth/premium-auth.module.css","app/quiz/results/premium-results.module.css"])assert.doesNotMatch(read(path),/\.spinner[^{}]*\{[^}]*border-radius|\.spinner[^{}]*\{[^}]*animation/)
})
test("action icons, statuses, loading messages, and specialized generation animations remain unchanged",()=>{
  assert.match(read("app/dashboard/treino/page.tsx"),/isSubstituting \? <RefreshCw className="h-3 w-3 animate-spin"/)
  assert.match(read("app/dashboard/treino/page.tsx"),/isRegenerating && <RefreshCw/)
  assert.match(read("app/dashboard/dieta/page.tsx"),/<RefreshCw className="h-3 w-3 mr-1.5 animate-spin"/)
  assert.match(read("app/dashboard/dados/page.tsx"),/isSyncing \? "animate-spin"/)
  assert.match(read("app/dashboard/assinatura/page.tsx"),/<RefreshCw/)
  assert.match(read("app/dashboard/page.tsx"),/<div className=\{styles.stateScreen\} role="status">[\s\S]*?<HalLoader size=\{37\}[\s\S]*?Carregando seu dashboard/)
  assert.match(read("app/quiz/results/page.tsx"),/role="status" aria-live="polite"[\s\S]*?Recuperando seu perfil/)
  assert.match(read("components/iza-conversation.tsx"),/Gerando e validando seu novo treino… Aguarde\./)
  assert.match(read("app/quiz/premium-v13.css"),/\.loading-ring:before\{[^}]*animation:spin/)
  assert.match(read("components/checkout-modal.tsx"),/<ProgressIndicator currentStep=\{currentStep\}/)
  for(const path of ["app/checkout/loading.tsx","app/auth/loading.tsx","app/quiz/results/loading.tsx"])assert.match(read(path),/return null/)
})

test("shared component SSR renders a decorative SVG at its requested size",()=>{
  const require=createRequire(import.meta.url),ts=require("typescript"),React=require("react"),{renderToStaticMarkup}=require("react-dom/server")
  const {outputText}=ts.transpileModule(read("components/hal-loader.tsx"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2022}})
  const compiled={exports:{}}
  const moduleRequire=path=>path.endsWith(".module.css")?new Proxy({}, {get:(_target,key)=>key==="__esModule"?false:String(key)}):require(path)
  new Function("require","module","exports",outputText)(moduleRequire,compiled,compiled.exports)
  const html=renderToStaticMarkup(React.createElement(compiled.exports.default,{size:37,tone:"brand"}))
  assert.match(html,/<svg[^>]*width="37"[^>]*height="37"[^>]*viewBox="0 0 32 32"/)
  assert.match(html,/class="loader brand /);assert.match(html,/aria-hidden="true"/);assert.match(html,/focusable="false"/)
  assert.match(html,/<g class="rotor" fill="currentColor"><path d="M6 8H10L12 10V14H20V10L22 8H26L29 11V21L26 24H22L20 22V18H12V22L10 24H6L3 21V11Z"/)
})
