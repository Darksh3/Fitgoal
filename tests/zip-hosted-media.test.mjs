import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { randomBytes } from "node:crypto"
import { fileURLToPath } from "node:url"
import { registerHooks } from "node:module"
registerHooks({ resolve(specifier, context, nextResolve) { return nextResolve(specifier === "./exercise-demo-variants" ? specifier + ".ts" : specifier, context) } })
const { findHostedZipExercise,hostedZipCatalog,hostedZipPaths } = await import("../lib/zip-hosted-catalog.ts")
import { hasHostedZipMedia,readHostedZipMedia } from "../lib/zip-hosted-media.ts"
import { isZipMediaEnabled } from "../lib/zip-media-release.ts"
const root = fileURLToPath(new URL("..",import.meta.url))
test("catalog matches exact ZIP names and aliases; no cross-catalog IDs or ambiguous guesses",()=>{
  assert.equal(hostedZipCatalog.length,116)
  assert.equal(new Set(hostedZipCatalog.map(e=>e.id)).size,116)
  for(const e of hostedZipCatalog) {
    assert.equal(findHostedZipExercise(e.name)?.id,e.id)
    for(const alias of e.aliases) assert.equal(findHostedZipExercise(alias)?.id,e.id,alias)
    assert.ok(hasHostedZipMedia(e.id))
  }
  assert.equal(findHostedZipExercise("Cadeira Extensora").id,"0585")
  assert.equal(findHostedZipExercise("Supino Reto","Desça a barra até o peito.").id,"0025")
  assert.equal(findHostedZipExercise("Remada Baixa na Máquina").id,"1350")
  assert.equal(findHostedZipExercise("Agachamento com Salto").id,"0514")
  assert.equal(findHostedZipExercise("Leg Curl","Deite-se na mesa flexora.").id,"0586")
  assert.equal(findHostedZipExercise("Leg Curl","Sente-se na cadeira flexora.").id,"0599")
  assert.equal(findHostedZipExercise("Supino Reto").id,"0025")
  assert.equal(findHostedZipExercise("Rosca Direta","Use barra ou halteres."),undefined)
  assert.equal(findHostedZipExercise("Prancha"),undefined)
  assert.equal(hasHostedZipMedia("../pack-000"),false)
  assert.match(hostedZipPaths("0585").video,/^\/api\/zip-exercise-media\?id=0585&kind=video$/)
})
test("ZIP route requires auth and an environment-specific enable flag; no client picker or Vital calls",()=>{
  const source=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8")
  const route=source("app/api/zip-exercise-media/route.ts")
  const component=source("components/exercise-video.tsx")
  const resolver=source("lib/exercise-poster-client.ts")
  const page=source("app/dashboard/treino/page.tsx")
  assert.match(route,/isZipMediaEnabled\(process.env.VERCEL_ENV, process.env.NEXT_PUBLIC_FITGOAL_ZIP_PREVIEW, process.env.NEXT_PUBLIC_FITGOAL_ZIP_ENABLED\)/)
  assert.match(resolver,/NEXT_PUBLIC_FITGOAL_ZIP_ENABLED\s*===\s*['"]true['"]/)
  assert.equal(isZipMediaEnabled("production", "true", undefined), false)
  assert.equal(isZipMediaEnabled("production", undefined, "true"), true)
  assert.equal(isZipMediaEnabled("preview", "true", undefined), true)
  assert.equal(isZipMediaEnabled("preview", undefined, "true"), false)
  assert.equal(isZipMediaEnabled(undefined, "true", "true"), false)
  assert.match(route,/await requireUser\(req\)/)
  assert.match(route,/private, no-store/)
  assert.match(source("next.config.mjs"),/\.\/private\/zip-media\/\*\.enc/)
  assert.match(resolver,/findHostedZipExercise\(name,\s*description\)/)
  assert.match(resolver,/zip\s*\?\s*hostedZipPaths\(zip.id\)/)
  assert.doesNotMatch(component,/LocalExerciseLibrary|canTryVitalExercise|NEXT_PUBLIC_VITAL_API_ENABLED/)
  assert.doesNotMatch(page,/LocalExerciseLibrary|Selecionar ZIP/)
  assert.ok(readdirSync(new URL("../private/zip-media",import.meta.url)).every(f=>/^pack-\d{3}\.enc$/.test(f)))
})
test("all 232 media parts authenticate and decode, wrong key fails",{skip: !process.env.ZIP_TEST_KEY_FILE},async()=>{
  const key=readFileSync(process.env.ZIP_TEST_KEY_FILE,"utf8").trim()
  for(const e of hostedZipCatalog) {
    const v=await readHostedZipMedia(e.id,"video",key,root)
    const p=await readHostedZipMedia(e.id,"poster",key,root)
    assert.equal(v.subarray(4,8).toString(),"ftyp")
    assert.equal(p.subarray(0,4).toString(),"RIFF")
    assert.equal(p.subarray(8,12).toString(),"WEBP")
  }
  await assert.rejects(readHostedZipMedia("0585","video",randomBytes(32).toString("hex"),root))
})

test("ZIP covers 38 out of 40 screenshot cards, with no false video for plank or contradictory low pulley",()=>{
  const rows = JSON.parse(readFileSync(new URL("./exercise-demo-screenshot-fixture.json", import.meta.url), "utf8"))
  let count=0
  for(const [name, description] of rows) {
    const match=findHostedZipExercise(name,description)
    if(["Tríceps na Polia Baixa","Prancha"].includes(name)) assert.equal(match,undefined,name)
    else { assert.ok(match, name); assert.ok(hasHostedZipMedia(match.id)); count++ }
  }
  assert.equal(count,38)
  assert.equal(findHostedZipExercise("Face Pull").id,"0233")
  assert.equal(findHostedZipExercise("Elevação de Quadril","No chão sem peso.").id,"3013")
  assert.equal(findHostedZipExercise("Leg Press","Na máquina horizontal."),undefined)
  assert.equal(findHostedZipExercise("Agachamento Búlgaro","Sem peso."),undefined)
  assert.equal(findHostedZipExercise("Supino Reto","Com halteres.").id,"0289")
})
