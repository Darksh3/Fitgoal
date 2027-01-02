import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8")

test("Hal shares the selected mascot across conversation, dashboard and landing", () => {
  const portrait = read("components/hal-portrait.tsx")
  const conversation = read("components/iza-conversation.tsx")
  const dashboard = read("app/dashboard/page.tsx")
  const landing = read("app/landing-premium.tsx")
  assert.match(portrait, /full \? "\/brand\/hal-mascot\.webp" : "\/brand\/hal-avatar\.webp"/)
  assert.match(portrait, /alt=""/)
  assert.match(conversation, /<HalPortrait size=\{large \? 62 : 39\} full=\{large\}/)
  assert.match(conversation, /<h2>Hal <span>IA<\/span><\/h2>/)
  assert.match(read("components/floating-chat.tsx"), /<IzaMark \/>/)
  assert.match(read("components/chat-interface.tsx"), /<IzaMark large \/>/)
  assert.match(dashboard, /icon: HalPortrait, label: "Falar com Hal"/)
  assert.match(dashboard, /<HalPortrait size=\{42\}/)
  assert.match(landing, /key: "iza", label: "Hal", icon: HalPortrait/)
  assert.match(landing, /<HalPortrait size=\{45\} full/)
  assert.match(read("app/api/chat/route.ts"), /Você é Hal, o assistente de IA do FitGoal/)
  assert.match(read("lib/iza-chat-context.ts"), /O Hal só lê o resumo/)
  assert.match(read("lib/ai-cost-metrics.ts"), /iza_chat: "Chat com o Hal"/)
  assert.match(read("components/fitgoal-load-progress.tsx"), /ajudar o Hal/)
  assert.match(read("app/termos-condicoes/page.tsx"), /o assistente Hal/)
  assert.match(read("app/quiz/page.tsx"), /FITGOAL \/ HAL/)
})

test("both local mascot assets are compact WebP images", () => {
  for (const filename of ["hal-avatar.webp", "hal-mascot.webp"]) {
    const asset = readFileSync(new URL("../public/brand/" + filename, import.meta.url))
    assert.equal(asset.subarray(0, 4).toString("ascii"), "RIFF")
    assert.equal(asset.subarray(8, 12).toString("ascii"), "WEBP")
    assert.ok(asset.length < 40_000)
  }
})
