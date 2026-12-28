import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"
import { createCipheriv, randomBytes } from "node:crypto"
import { exerciseMedia, findExerciseMedia, exerciseMediaPaths } from "../lib/exercise-media.ts"
import { decryptExerciseAsset } from "../lib/protected-exercise-media.ts"
import { registerHooks } from "node:module"
registerHooks({ resolve(specifier, context, nextResolve) { return nextResolve(specifier === "./exercise-demo-variants" ? specifier + ".ts" : specifier, context) } })
const {
  currentPlanExercise, canTryVitalExercise, matchVitalExercise, parseVitalCatalog, reserveVitalQuota,
  isCurrentPlanExercise, REMOTE_DAY_MS, REMOTE_WINDOW_MS, REMOTE_PREVIEW_LIMIT, REMOTE_PRODUCTION_LIMIT,
} = await import("../lib/vital-media-policy.ts")

test("nine demos have protected local assets and authenticated routes, not public download paths", () => {
  assert.equal(exerciseMedia.length, 9)
  assert.equal(new Set(exerciseMedia.map(e => e.id)).size, 9)
  for (const entry of exerciseMedia) {
    for (const alias of entry.aliases) assert.equal(findExerciseMedia(alias)?.id, entry.id)
    const { video, poster } = exerciseMediaPaths(entry.id)
    assert.match(video, /^\/api\/exercise-media\?id=\d{4}&kind=video$/)
    assert.match(poster, /^\/api\/exercise-media\?id=\d{4}&kind=poster$/)
    for (const ext of ["mp4", "webp"]) {
      assert.ok(existsSync(new URL(`../private/exercises/${entry.id}.${ext}.enc`, import.meta.url)))
      assert.ok(!existsSync(new URL(`../public/exercises/${entry.id}.${ext}`, import.meta.url)))
    }
  }
})

test("authenticated encryption rejects tampering, wrong keys and swapped media filenames", () => {
  const plaintext = Buffer.from("test data")
  const key = randomBytes(32), nonce = randomBytes(12)
  const fileName = "0028.mp4"
  const cipher = createCipheriv("aes-256-gcm", key, nonce)
  cipher.setAAD(Buffer.from(fileName))
  const enc = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const packed = Buffer.concat([nonce, cipher.getAuthTag(), enc])
  assert.deepEqual(decryptExerciseAsset(packed, key.toString("hex"), fileName), plaintext)
  const corrupt = Buffer.from(packed); corrupt[corrupt.length - 1] ^= 1
  assert.throws(() => decryptExerciseAsset(corrupt, key.toString("hex"), fileName))
  assert.throws(() => decryptExerciseAsset(packed, randomBytes(32).toString("hex"), fileName))
  assert.throws(() => decryptExerciseAsset(packed, key.toString("hex"), "0036.mp4"))
})

test("aliases are conservative and accent/case insensitive", () => {
  assert.equal(findExerciseMedia("CADEIRA EXTENSORA")?.id, "0168")
  assert.equal(findExerciseMedia("Rosca direta com HALTERES")?.id, "0036")
  assert.equal(findExerciseMedia("Flexão fechada — de joelhos")?.id, "0194")
  for (const name of ["Rosca Direta", "Rosca martelo com halteres", "Agachamento livre", "Supino inclinado na máquina", "Cadeira flexora", "Elevação lateral", "Flexão fechada", "Tríceps banco", "Tríceps mergulho", "Esteira", "Prancha", undefined]) assert.equal(findExerciseMedia(name), undefined, String(name))
  const catalog = parseVitalCatalog([{ exerciseId: "0001", name: "barbell curl" }, { exerciseId: "0002", name: "dumbbell hammer curl" }])
  assert.equal(matchVitalExercise(catalog, "Rosca Direta com Barra")?.exerciseId, "0001")
  assert.equal(matchVitalExercise(catalog, "Rosca Martelo com Halteres")?.exerciseId, "0002")
  assert.equal(matchVitalExercise(catalog, "Rosca Direta"), undefined)
  assert.equal(canTryVitalExercise("Rosca Direta"), false)
  assert.equal(canTryVitalExercise("Rosca Direta com Barra"), true)
  assert.equal(matchVitalExercise([...catalog, {exerciseId:"0003", name:"barbell curl"}], "rosca direta com barra"), undefined)
  assert.throws(() => parseVitalCatalog([{ exerciseId: 1, name: "barbell curl" }]))
})

test("quota reserves every request, enforces rolling 31-day and daily user caps, and fails closed", () => {
  const now = Date.now()
  assert.ok(REMOTE_PRODUCTION_LIMIT + REMOTE_PREVIEW_LIMIT < 300)
  const full = Array.from({length: REMOTE_PRODUCTION_LIMIT}, (_, i) => ({at: now - 1000, uid: "u" + i}))
  assert.equal(reserveVitalQuota(full, "new", now, REMOTE_PRODUCTION_LIMIT), null)
  const expired = [{at: now - REMOTE_WINDOW_MS - 1, uid:"u"}]
  assert.deepEqual(reserveVitalQuota(expired, "u", now, REMOTE_PRODUCTION_LIMIT), [{at: now, uid:"u"}])
  const oneUser = Array.from({length:20}, () => ({at:now - 1000, uid:"u"}))
  assert.equal(reserveVitalQuota(oneUser, "u", now, REMOTE_PRODUCTION_LIMIT), null)
  assert.ok(reserveVitalQuota(oneUser, "other", now, REMOTE_PRODUCTION_LIMIT))
  assert.throws(() => reserveVitalQuota([{at:"yesterday",uid:"u"}], "u", now, REMOTE_PRODUCTION_LIMIT))
  assert.ok(reserveVitalQuota([{at:now-REMOTE_DAY_MS-1,uid:"u"}],"u",now,REMOTE_PRODUCTION_LIMIT))
})

test("only an exercise in an unexpired user's stored plan can consume the API", () => {
  const now = Date.now()
  const profile = { subscriptionExpiresAt: now + 60000, workoutPlan:{days:[{exercises:[{name:"Rosca direta com barra"}]}]} }
  assert.ok(isCurrentPlanExercise(profile,"ROSCA DIRETA COM BARRA",now))
  assert.equal(isCurrentPlanExercise(profile,"Rosca martelo com halteres",now),false)
  assert.equal(isCurrentPlanExercise({...profile, subscriptionExpiresAt:now-1},"Rosca direta com barra",now),false)
  assert.equal(isCurrentPlanExercise({workoutPlan:profile.workoutPlan},"Rosca direta com barra",now),false)
})

test("authenticated route, server-only provider key, explicit opt-in, and lazy remote playback", () => {
  const page = readFileSync(new URL("../app/dashboard/treino/page.tsx", import.meta.url), "utf8")
  const component = readFileSync(new URL("../components/exercise-video.tsx", import.meta.url), "utf8")
  const route = readFileSync(new URL("../app/api/exercise-media/route.ts", import.meta.url), "utf8")
  const server = readFileSync(new URL("../lib/vital-rapidapi.ts", import.meta.url), "utf8")
  assert.match(page, /<ExerciseVideo key=\{exercise.name\} name=\{exercise.name\} description=\{exercise.description\} \/>/)
  assert.match(component, /if \(!media && !remote\) return null/)
  assert.match(component, /\{open && <VideoPlayer/)
  assert.match(component, /prefers-reduced-motion/)
  assert.doesNotMatch(component, /VITAL_RAPIDAPI_KEY|VITAL_RAPIDAPI_HOST/)
  assert.equal((route.match(/await requireUser\(req\)/g)||[]).length,2)
  assert.match(route, /!vitalApiConfigured\(\)/)
  assert.match(server, /await reserve\(uid\)/)
  assert.match(server, /resolution=180/)
  assert.match(server, /redirect: "error"/)
})

test("the five screenshot days have candidate coverage; provider match is exact, never a guessed ID", () => {
  const rows = JSON.parse(readFileSync(new URL("./exercise-demo-screenshot-fixture.json", import.meta.url), "utf8"))
  let count = 0
  for (const [name, description, providerName] of rows) {
    if (!providerName) { assert.equal(canTryVitalExercise(name, description), false); continue }
    assert.equal(canTryVitalExercise(name, description), true, name)
    const mock = [{ exerciseId: "0001", name: providerName }]
    assert.equal(matchVitalExercise(mock, name, description)?.exerciseId, "0001", name)
    assert.equal(matchVitalExercise([{exerciseId:"0001", name:"unrelated movement"}], name, description), undefined)
    count++
  }
  assert.equal(count, 39)
  assert.equal(matchVitalExercise([{exerciseId:"0001",name:"barbell bench press"}], "Supino Reto", "Use halteres."), undefined)
  assert.equal(matchVitalExercise([{exerciseId:"0001",name:"lever lying leg curl"}], "Leg Curl", "Sentado na cadeira flexora."), undefined)
  assert.equal(canTryVitalExercise("Tríceps na Polia Baixa","Puxe a barra para baixo."), false)
})
test("description may select a duplicate only when it matches the authenticated saved plan", () => {
  const profile = { subscriptionExpiresAt: Date.now()+60000, workoutPlan:{days:[{exercises:[
    {name:"Supino Reto",description:"Use barra."},{name:"Supino Reto",description:"Use halteres."}
  ]}]}}
  assert.equal(currentPlanExercise(profile,"Supino Reto"),undefined)
  assert.equal(currentPlanExercise(profile,"Supino Reto","Use halteres.").description,"Use halteres.")
  assert.equal(currentPlanExercise(profile,"Supino Reto","Use Smith."),undefined)
})
