import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { QUIZ_FLOW_VERSION, QUIZ_VISIBLE_STEPS, QUIZ_CANONICAL_TOTAL, getQuizSteps, getAdjacentQuizStep, getQuizPhase } from "../app/quiz/quiz-flow.ts"

test("premium-v1 consolidates six screens, retaining stable canonical step IDs", () => {
  assert.equal(QUIZ_FLOW_VERSION, "premium-v1")
  assert.equal(QUIZ_CANONICAL_TOTAL, 30)
  assert.equal(QUIZ_VISIBLE_STEPS.length, 24)
  assert.equal(getQuizSteps("nao").length, 23)
  for (const merged of [12, 13, 14, 17, 18, 29]) assert.ok(!QUIZ_VISIBLE_STEPS.includes(merged))
  assert.equal(getAdjacentQuizStep(11, "", 1), 15)
  assert.equal(getAdjacentQuizStep(15, "", -1), 11)
  assert.equal(getAdjacentQuizStep(16, "", 1), 19)
  assert.equal(getAdjacentQuizStep(19, "", -1), 16)
  assert.equal(getAdjacentQuizStep(28, "", 1), 30)
  assert.equal(getAdjacentQuizStep(30, "", -1), 28)
})

test("both allergy branches and their back navigation maintain all safety questions", () => {
  assert.equal(getAdjacentQuizStep(25, "sim", 1), 26)
  assert.equal(getAdjacentQuizStep(26, "sim", 1), 27)
  assert.equal(getAdjacentQuizStep(27, "sim", -1), 26)
  assert.equal(getAdjacentQuizStep(26, "sim", -1), 25)
  assert.equal(getAdjacentQuizStep(25, "nao", 1), 27)
  assert.equal(getAdjacentQuizStep(27, "nao", -1), 25)
  assert.equal(getAdjacentQuizStep(28, "nao", -1), 27)
  assert.equal(getAdjacentQuizStep(1, "", -1), 1)
  assert.equal(getAdjacentQuizStep(30, "", 1), 30)
})

test("each visible question has a chapter and every canonical step is navigable", () => {
  for (const allergy of ["sim", "nao"]) {
    const steps = getQuizSteps(allergy)
    let current = 1
    for (const expected of steps) {
      assert.equal(current, expected)
      assert.ok(getQuizPhase(expected).length > 0)
      current = getAdjacentQuizStep(current, allergy, 1)
    }
    assert.equal(current, 30)
  }
})

const quiz = readFileSync(new URL("../app/quiz/page.tsx", import.meta.url), "utf8")
const css = readFileSync(new URL("../app/quiz/premium-v13.css", import.meta.url), "utf8")
const controls = readFileSync(new URL("../app/quiz/premium-controls.tsx", import.meta.url), "utf8")
const controlsCss = readFileSync(new URL("../app/quiz/premium-controls.module.css", import.meta.url), "utf8")

test("all eight male and female body fat illustrations and the two body maps remain", () => {
  for (const name of ["mone","mtwo","mthree","mfour","mfive","msix","mseven","meight","bodyfat-one","bodyfat-two","bodyfat-three","bodyfat-four","bodyfat-five","bodyfat-six","bodyfat-seven","bodyfat-eight","body","wbody"]) {
    assert.ok(quiz.includes(`/images/${name}.webp`), name)
  }
})

test("visible quiz only emits anonymous view metadata and authenticated completion after saving", () => {
  const viewCode = quiz.slice(quiz.indexOf('event: "view"') - 400, quiz.indexOf('event: "view"'))
  assert.ok(!viewCode.includes("quizData.") && !viewCode.includes("uid:") && !viewCode.includes("answer:"))
  const completeIndex = quiz.indexOf('event: "complete"')
  const submission = quiz.slice(quiz.indexOf("const handleSubmit"), quiz.indexOf('router.push("/quiz/results")', completeIndex))
  assert.ok(completeIndex > quiz.indexOf("await runTransaction(db, async tx =>", quiz.indexOf("const handleSubmit")))
  assert.match(submission, /keepalive:true,body:completionBody/)
  assert.match(submission, /await runTransaction\(db, async tx =>/)
  assert.match(submission, /tx.set\(\s*userDocRef/)
  assert.match(submission, /tx.set\(\s*leadDocRef/)
  assert.match(submission, /Authorization: `Bearer \$\{token\}`/)
  assert.match(submission, /currentUser.getIdToken\(\)/)
  assert.ok(!quiz.includes("AnimatedPercentage"))
  assert.ok(!quiz.includes("100,000+ Programs"))
})

test("premium style references resolve and click cards have accessible selection state", () => {
  assert.ok(!quiz.includes("\\\${styles."))
  const references = new Set(Array.from(controls.matchAll(/styles\.([a-zA-Z0-9]+)/g), (match) => match[1]))
  for (const ref of references) assert.match(controlsCss, new RegExp(`\\.${ref}\\b`))
  for (const ref of ["option", "selected", "body-picks", "progress-segments", "screen", "primary"]) assert.match(css, new RegExp(`\\.${ref}\\b`))
  assert.match(quiz, /<button key=\{o.value\} type="button"[^>]*aria-pressed=\{chosen\}[^>]*onClick=\{\(\)=>onSelect\(o.value\)\}/)
  assert.match(quiz, /selected.includes\(o.value\)/)
  assert.match(quiz, /quizData.problemAreas,v=>toggle\("problemAreas",v,"Tudo"\)/)
  assert.match(quiz, /role="progressbar"/)
  assert.match(css, /prefers-reduced-motion:\s*reduce/)
})

test("grouped inputs preserve current and nested preference fields and normalized calories", () => {
  for (const [field, nested] of [["cardioFeeling","cardio"],["strengthFeeling","pullups"],["stretchingFeeling","yoga"]]) {
    assert.match(quiz, new RegExp(`${field}: quizData\\.${field} \\|\\| quizData\\.exercisePreferences\\.${nested}`))
  }
  assert.match(quiz, /calculateScientificCalories\(normalizedQuizData\)/)
  assert.match(quiz, /readOnly=\{Boolean\(lockedAccountEmail\)\}/)
  assert.match(quiz, /updateQuizData\("allergies",v\);if\(v==="nao"\)updateQuizData\("allergyDetails",""\);markInteraction\(\);setCurrentStep\(v==="sim"\?26:27\)/)
})

test("weekday controls save and restore exact canonical selection, never a guessed subset", () => {
  assert.match(quiz,/const savedWeekdays=quizTrainingWeekdays\(saved\)/)
  assert.match(quiz,/trainingWeekdays:\s*savedWeekdays \?\? \[\]/)
  assert.match(quiz,/trainingDays:String\(savedWeekdays.length\),trainingDaysPerWeek:savedWeekdays.length/)
  assert.match(quiz,/trainingWeekdays:days,trainingDays:String\(days.length\),trainingDaysPerWeek:days.length/)
  assert.match(quiz,/trainingDays: String\(selectedWeekdays.length\),\s*trainingDaysPerWeek: selectedWeekdays.length,\s*trainingWeekdays: selectedWeekdays/)
  assert.match(quiz,/<CalendarStep days=\{calendarDays\} onDaysChange=\{updateTrainingWeekdays\}/)
  assert.doesNotMatch(quiz,/setCalendarDays|Array.from\(\{length:count\},\(_,i\)=>i\)/)
  assert.match(controls,/count=days.length/)
  assert.match(quiz,/case 23:\s*return calendarDays.length >= 1/)
})

test("quiz re-answer can initialize an existing exact ficha without overwriting the saved weekly plan", () => {
  const submit=quiz.slice(quiz.indexOf("const handleSubmit"),quiz.indexOf("const BodyIllustration"))
  assert.match(submit,/currentWorkout \? initialWorkoutWeek\(existingUser.workoutWeekV1,finalQuizData,currentWorkout.days\) : null/)
  assert.match(submit,/\.\.\.\(firstWeek \? \{workoutWeekV1:firstWeek\}:\{\}\)/)
  assert.match(submit,/await runTransaction\(db, async tx =>/)
})
