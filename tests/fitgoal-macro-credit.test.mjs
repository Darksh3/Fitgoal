import assert from "node:assert/strict"
import test from "node:test"
import { hasMacroCredit, addToMacroCredit, transferMacroCreditToNextMeal, getMacroCreditDisplay } from "../lib/macroCreditUtils.ts"

test("credit with remaining macros but no remaining calories can still be used or transferred",()=>{
  const currentMeal={name:"Almoço",macroCredit:{calories:0,protein:3,carbs:5,fats:0}}
  const nextMeal={name:"Jantar",macroCredit:{calories:10,protein:1,carbs:0,fats:0}}
  const before=structuredClone([currentMeal,nextMeal])
  assert.ok(hasMacroCredit(currentMeal.macroCredit))
  assert.match(getMacroCreditDisplay(currentMeal.macroCredit),/3g proteína/)
  const result=transferMacroCreditToNextMeal(currentMeal,nextMeal)
  assert.equal(hasMacroCredit(result.currentMeal.macroCredit),false)
  assert.deepEqual(result.nextMeal.macroCredit,{calories:10,protein:4,carbs:5,fats:0})
  assert.deepEqual([currentMeal,nextMeal],before)
  assert.deepEqual(transferMacroCreditToNextMeal(currentMeal,currentMeal),{currentMeal,nextMeal:currentMeal})
})

test("credit increments do not mutate earlier state",()=>{
  const meal={name:"Almoço",macroCredit:{calories:100,protein:10,carbs:5,fats:4}}
  const next=addToMacroCredit(meal,{calories:40,protein:2,carbs:8,fats:0})
  assert.equal(meal.macroCredit.calories,100)
  assert.equal(next.macroCredit.calories,140)
  assert.equal(hasMacroCredit(undefined),false)
})
