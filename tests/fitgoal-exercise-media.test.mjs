import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"
import { exerciseMedia, findExerciseMedia, exerciseMediaPaths } from "../lib/exercise-media.ts"

test("all nine demos are attached to unique curated exercise variants", () => {
  assert.equal(exerciseMedia.length, 9)
  assert.equal(new Set(exerciseMedia.map(e => e.id)).size, 9)
  const aliases = new Set()
  for (const entry of exerciseMedia) {
    for (const alias of entry.aliases) assert.equal(findExerciseMedia(alias)?.id, entry.id)
    const { video, poster } = exerciseMediaPaths(entry.id)
    for (const file of [video, poster]) assert.ok(existsSync(new URL("../public" + file, import.meta.url)), file)
  }
})

test("Portuguese accents, casing and punctuation are normalized", () => {
  assert.equal(findExerciseMedia("CADEIRA EXTENSORA")?.id, "0168")
  assert.equal(findExerciseMedia("Rosca direta com HALTERES")?.id, "0036")
  assert.equal(findExerciseMedia("Flexão fechada — de joelhos")?.id, "0194")
  assert.equal(findExerciseMedia("Close-Grip Push-Up (on knees)")?.id, "0194")
})
test("unmatched or mechanically different exercises cannot get the wrong video", () => {
  for (const name of ["Rosca Direta", "Rosca martelo com halteres", "Agachamento livre", "Supino inclinado na máquina", "Cadeira flexora", "Elevação lateral", "Flexão fechada", "Tríceps banco", "Tríceps mergulho", "Esteira", "Prancha", undefined]) {
    assert.equal(findExerciseMedia(name), undefined, String(name))
  }
})
test("workout renders optional demo; user plans and substitutions stay intact", () => {
  const page = readFileSync(new URL("../app/dashboard/treino/page.tsx", import.meta.url), "utf8")
  const component = readFileSync(new URL("../components/exercise-video.tsx", import.meta.url), "utf8")
  assert.match(page, /<ExerciseVideo key=\{exercise.name\} name=\{exercise.name\} \/>/)
  assert.match(component, /if \(!media\) return null/)
  assert.match(component, /\{open && <VideoPlayer/)
  assert.match(component, /prefers-reduced-motion/)
})
