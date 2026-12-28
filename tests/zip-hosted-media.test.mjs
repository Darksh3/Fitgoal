import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { randomBytes } from "node:crypto"
import { fileURLToPath } from "node:url"
import { findHostedZipExercise,hostedZipCatalog,hostedZipPaths } from "../lib/zip-hosted-catalog.ts"
import { hasHostedZipMedia,readHostedZipMedia } from "../lib/zip-hosted-media.ts"
const root = fileURLToPath(new URL("..",import.meta.url))
test("catalog matches exact ZIP names and aliases; no cross-catalog IDs or ambiguous guesses",()=>{
  assert.equal(hostedZipCatalog.length,113)
  assert.equal(new Set(hostedZipCatalog.map(e=>e.id)).size,113)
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
  assert.equal(findHostedZipExercise("Supino Reto"),undefined)
  assert.equal(findHostedZipExercise("Rosca Direta","Use barra ou halteres."),undefined)
  assert.equal(findHostedZipExercise("Prancha"),undefined)
  assert.equal(hasHostedZipMedia("../pack-000"),false)
  assert.match(hostedZipPaths("0585").video,/^\/api\/zip-exercise-media\?id=0585&kind=video$/)
})
test("ZIP preview route requires auth, preview environment and explicit enable flag; no client picker or Vital calls",()=>{
  const source=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8")
  const route=source("app/api/zip-exercise-media/route.ts")
  const component=source("components/exercise-video.tsx")
  const page=source("app/dashboard/treino/page.tsx")
  assert.match(route,/VERCEL_ENV !== "preview"/)
  assert.match(route,/NEXT_PUBLIC_FITGOAL_ZIP_PREVIEW !== "true"/)
  assert.match(route,/await requireUser\(req\)/)
  assert.match(route,/private, no-store/)
  assert.match(source("next.config.mjs"),/\.\/private\/zip-media\/\*\.enc/)
  assert.match(component,/findHostedZipExercise\(name, description\)/)
  assert.match(component,/zip \? hostedZipPaths\(zip.id\)/)
  assert.doesNotMatch(component,/LocalExerciseLibrary|canTryVitalExercise|NEXT_PUBLIC_VITAL_API_ENABLED/)
  assert.doesNotMatch(page,/LocalExerciseLibrary|Selecionar ZIP/)
  assert.ok(readdirSync(new URL("../private/zip-media",import.meta.url)).every(f=>/^pack-\d{3}\.enc$/.test(f)))
})
test("all 226 media parts authenticate and decode, wrong key fails",{skip: !process.env.ZIP_TEST_KEY_FILE},async()=>{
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
