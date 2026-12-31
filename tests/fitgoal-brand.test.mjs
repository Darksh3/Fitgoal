import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createHash } from "node:crypto"
const bytes = path => readFileSync(new URL("../"+path, import.meta.url))
const sha = path => createHash("sha256").update(bytes(path)).digest("hex")
test("approved FitGoal Brand Kit 2.0 vectors are shipped unchanged", () => {
  assert.equal(sha("public/brand/logo-primary.svg"), "2f1a0e8e4c068acd3dac9bcebd1f4ecf7cc4f40554ee6ddbe46bd8933767c50d")
  assert.equal(sha("public/brand/logo-black.svg"), "65360000052c7ceeff2d9fa248006b98647893eb65aa32ae317d57e733440b3d")
  assert.equal(sha("public/brand/symbol-lime.svg"), "c0b192812db13344dbad73d072e189bd340ebc6f9741970b2f810d34e5588846")
  assert.equal(sha("public/brand/app-icon-192.png"), "dc934327e9805f2e669de277ff4c234af7280eb7ba278ce43268d8a94bdb67e4")
  assert.equal(sha("public/brand/app-icon-maskable-512.png"), "f0478849e5e11b574f7918cccdea72a1c0fee4723bf344c154d49b1b50d425eb")
  assert.deepEqual(bytes("public/brand/fitgoal-dark.png"), bytes("public/brand/logo-primary.png"))
  assert.deepEqual(bytes("public/brand/fitgoal-light.png"), bytes("public/brand/logo-black.png"))
})
