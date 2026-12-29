import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { weightGoalChart, planningReviewDate, goalDirection, parseJourneyWeight } from "../lib/onboarding-journey.ts"
test("chart represents both weight directions and equal targets without inventing time series", () => {
  const gain = weightGoalChart("75", "80")
  const loss = weightGoalChart("80", "75")
  const same = weightGoalChart("75", "75")
  assert.ok(gain.startY > gain.goalY)
  assert.ok(loss.startY < loss.goalY)
  assert.equal(same.startY, same.goalY)
  assert.equal(same.equal, true)
  assert.equal(weightGoalChart("", "80"), null)
  assert.equal(weightGoalChart(null, "80"), null)
  assert.equal(weightGoalChart("75", "NaN"), null)
  assert.equal(parseJourneyWeight("75,5"), 75.5)
  assert.equal(parseJourneyWeight("5000"), null)
})
test("review is a calendar milestone, calculated across month and year using Brazil time", () => {
  assert.equal(planningReviewDate(new Date("2026-12-29T15:00:00Z")), "26 de janeiro de 2027")
  assert.equal(planningReviewDate(new Date("2026-12-29T01:00:00Z")), "25 de janeiro de 2027")
  assert.equal(planningReviewDate(new Date("invalid")), "")
})
test("recomposition takes precedence over either weight direction", () => {
  assert.equal(goalDirection(["perder-peso","ganhar-massa"]), "Recomposição corporal")
  assert.equal(goalDirection(["aumentar-resistencia"]), "Condicionamento")
})
test("recaps don't alter canonical question advancement or call AI", () => {
  const quiz=readFileSync(new URL("../app/quiz/page.tsx", import.meta.url),"utf8")
  const component=readFileSync(new URL("../components/onboarding-journey.tsx", import.meta.url),"utf8")
  assert.match(quiz, /currentStep === 11 \|\| currentStep === 23/)
  assert.match(quiz, /setCheckpoint\(currentStep\)/)
  assert.match(quiz, /checkpoint === null \? renderStep\(\)/)
  assert.match(quiz, /setCheckpoint\(null\)\s*setCurrentStep\(getAdjacentQuizStep/)
  assert.doesNotMatch(component,/fetch\(|timeToGoal|calorieGoal/)
  assert.match(component,/não uma previsão/)
})
