import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import vm from "node:vm"
import { stripTypeScriptTypes } from "node:module"
import { PLAN_CATALOG } from "../lib/checkout-catalog.ts"

const page = fs.readFileSync(new URL("../app/quiz/results/page.tsx", import.meta.url), "utf8")
const css = fs.readFileSync(new URL("../app/quiz/results/premium-results.module.css", import.meta.url), "utf8")
const helpers = page.slice(page.indexOf("type QuizRecord"), page.indexOf("export default function QuizResultsPage"))
const { describeQuiz, bodyReference, cachedQuizFor, MONTHLY_PLAN } = vm.runInNewContext(
  stripTypeScriptTypes(helpers) + "\n; ({ describeQuiz, bodyReference, cachedQuizFor, MONTHLY_PLAN })",
  { Dumbbell: null, Utensils: null, Camera: null, PLAN_CATALOG },
)

test("results retains the existing available monthly plan and genuine checkout path", () => {
  assert.equal(MONTHLY_PLAN.key, "mensal")
  assert.equal(MONTHLY_PLAN.name, "Plano Mensal")
  assert.equal(MONTHLY_PLAN.price, "29.90")
  assert.match(page, /router\.push\(\x60\/checkout\?planKey=\$\{planKey\}&planName=\$\{encodeURIComponent\(planName\)\}&planPrice=\$\{planPrice\}\x60\)/)
  assert.match(page, /router\.push\("\/trial"\)/)
  assert.match(page, /Sem cartão de crédito/)
})

test("preserves the data needed to measure acquisition, without duplicated checkout tracking", () => {
  assert.match(page, /trackPlanView\(\)/)
  assert.match(page, /trackViewContent\(/)
  assert.match(page, /trackInitiateCheckout\(/)
  assert.match(page, /initiateCheckout_tracked/)
  assert.match(page, /visitedResults: true/)
  assert.match(page, /visitedCheckout: true/)
})

test("supports recomposition, nested data, numeric comma and real training context", () => {
  const profile = describeQuiz({
    name: "Lara Mendes",
    quizData: { gender: "mulher", bodyFat: 27, goal: ["ganhar-massa", "perder-peso"], weight: "64,5",
      targetWeight: "67", trainingDays: "5", workoutTime: "45-60", strengthTraining: "intermediate" },
  })
  assert.equal(profile.firstName, "Lara")
  assert.equal(profile.direction, "Recomposição corporal")
  assert.equal(profile.selected.length, 2)
  assert.equal(profile.weight, 64.5)
  assert.equal(profile.target, 67)
  assert.equal(profile.days, 5)
  assert.equal(profile.session, "45–60 min")
  assert.equal(profile.experience, "Intermediário")
  assert.equal(profile.body.image, "/images/bodyfat-five.webp")
  assert.equal(profile.body.range, "26–30%")
})

test("keeps health and conditioning goals separate from weight loss", () => {
  assert.equal(describeQuiz({ goal: ["melhorar-saude"] }).direction, "Saúde e bem-estar")
  assert.equal(describeQuiz({ goal: ["aumentar-resistencia"] }).direction, "Condicionamento")
  assert.equal(describeQuiz({ goal: ["ganhar-massa"] }).direction, "Ganho muscular")
})

test("cache is scoped to the authenticated UID and the original quiz owner", () => {
  const saved = { uid: "guest-123", gender: "homem", goal: ["ganhar-massa"] }
  assert.equal(cachedQuizFor(saved, "guest-123", "guest-123"), saved)
  assert.equal(cachedQuizFor(saved, "other-user", "other-user"), null)
  assert.equal(cachedQuizFor(saved, "guest-123", "other-user"), null)
  assert.equal(cachedQuizFor(saved, "guest-123", null), null)
  assert.equal(cachedQuizFor({ ...saved, uid: undefined }, "guest-123", "guest-123"), null)
  assert.equal(cachedQuizFor({ ...saved, goal: [] }, "guest-123", "guest-123"), null)
})

test("uses currentWeight when it is present and falls back to weight", () => {
  assert.equal(describeQuiz({ currentWeight: "75", weight: "70" }).weight, 75)
  assert.equal(describeQuiz({ weight: "70" }).weight, 70)
})

test("does not invent values or body composition if quiz data is missing", () => {
  const profile = describeQuiz({ trainingDays: "99", weight: "", targetWeight: "abc", bodyFat: 999, gender: "mulher" })
  assert.equal(profile.weight, null)
  assert.equal(profile.target, null)
  assert.equal(profile.days, null)
  assert.equal(profile.body, null)
  assert.equal(profile.session, "Não informado")
  assert.equal(bodyReference({ gender: "desconhecido", bodyFat: 24 }), null)
})

test("every original body fat illustration is retained for both quiz genders", () => {
  const bodyFats = [10, 15, 20, 25, 30, 35, 39, 45]
  const male = ["mone", "mtwo", "mthree", "mfour", "mfive", "msix", "mseven", "meight"]
  const female = ["bodyfat-one", "bodyfat-two", "bodyfat-three", "bodyfat-four", "bodyfat-five", "bodyfat-six", "bodyfat-seven", "bodyfat-eight"]
  for (const [index, bodyFat] of bodyFats.entries()) {
    assert.equal(bodyReference({ bodyFat, gender: "homem" }).image, `/images/${male[index]}.webp`)
    assert.equal(bodyReference({ bodyFat, gender: "mulher" }).image, `/images/${female[index]}.webp`)
  }
  assert.match(page, /Referência visual informada, não uma medição/)
})

test("does not promise a plan before activation or use a misleading promotion", () => {
  assert.match(page, /plano completo é gerado após ativar o acesso/)
  assert.doesNotMatch(page, /SpinWheelSection|spinDiscount|timeLeft|Garantia incondicional|4 semanas|Últimas vagas|target-male-fit|target-female-fit/)
  assert.match(page, /\/politica-reembolso/)
  assert.match(page, /\/termos-condicoes/)
  assert.match(page, /\/politica-privacidade/)
})

test("styles include small screen, focus and reduced-motion handling", () => {
  assert.match(css, /@media \(max-width: 560px\)/)
  assert.match(css, /@media \(max-width: 349px\)/)
  assert.match(css, /:focus-visible/)
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.match(css, /#b5f23d/)
})

