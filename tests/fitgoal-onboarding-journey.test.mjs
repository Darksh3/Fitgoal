import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { weightGoalChart, planningReviewDate, goalDirection, parseJourneyWeight, goalPlanningScenario, goalCurveSvg } from "../lib/onboarding-journey.ts"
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
  assert.match(quiz, /checkpoint\s*===\s*11\s*\?/)
  assert.match(quiz, /checkpoint\s*===\s*23\s*\?[^\n]*:renderStep\(\)/)
  assert.match(quiz, /setCheckpoint\(null\)\s*setCurrentStep\(getAdjacentQuizStep/)
  assert.doesNotMatch(component,/fetch\(|timeToGoal|calorieGoal/)
  assert.match(component,/não representa garantia/)
})

test("original cubic path matches both exact plotted endpoints and a bounded axis", () => {
  for (const [start, goal] of [[75,80],[80,75],[75,75],[75.3,75.6],[43,103],[240,500]]) {
    const chart = weightGoalChart(start,goal)
    assert.ok(chart.curve.startsWith(`M 40.00 ${chart.startY.toFixed(2)} C`))
    assert.ok(chart.curve.endsWith(`330.00 ${chart.goalY.toFixed(2)}`))
    assert.equal((chart.curve.match(/ C /g)||[]).length,4)
    assert.ok(chart.min <= Math.min(start,goal) && chart.max >= Math.max(start,goal))
    assert.ok(chart.ticks.length >= 2 && chart.ticks.length <= 9)
    assert.ok(chart.ticks.every((tick,i,a)=>i===0||tick.weight<a[i-1].weight))
  }
})

test("SVG uses valid gradient coordinates for flat curves and illustrates rather than forecasting", async () => {
  const { goalCurveSvg } = await import("../lib/onboarding-journey.ts")
  const svg = goalCurveSvg(75,75)
  assert.match(svg,/gradientUnits="userSpaceOnUse"/)
  assert.match(svg,/Trajeto ilustrativo/)
  assert.match(svg,/Meta informada/)
  assert.doesNotMatch(svg,/NaN|Infinity|undefined/)
  assert.equal(goalCurveSvg("invalid",75),null)
})

 test("planning horizon is conditional and never invents a deadline for unsuitable or incomplete inputs", () => {
  const now = new Date("2026-12-30T15:00:00Z")
  const input = {current:75,target:80,direction:"Ganho muscular",age:26,height:178,weightUnit:"kg"}
  const gain = goalPlanningScenario(input,now)
  assert.ok(gain.date > now)
  assert.equal(gain.kind,"weight")
  assert.equal(goalPlanningScenario({...input,direction:"Recomposição corporal"},now).kind,"recomposition")
  assert.ok(goalPlanningScenario({...input,experience:"advanced"},now).date >= gain.date)
  for (const patch of [{age:17},{height:0},{target:40},{target:70},{weightUnit:"lbs"},{age:""}]) assert.equal(goalPlanningScenario({...input,...patch},now),null)
  assert.match(goalCurveSvgForTest(input,gain.date),/\d{2}\/\d{2}\/\d{4}/)
})
function goalCurveSvgForTest(input,date){return goalCurveSvg(input.current,input.target,date)}
