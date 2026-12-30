import test from "node:test"
import assert from "node:assert/strict"
import { workoutDayOptions, validWeek, emptyWeek, assignWeekSlot, todayWorkout, localDay, exerciseCheckKey } from "../lib/workout-week.ts"
const days=[{day:"A",title:"Push",focus:"Peito",exercises:[{name:"Supino",sets:"3",reps:"10"}]},{day:"B",title:"Pull",focus:"Costas"},{day:"C",title:"Legs",focus:"Pernas"}]
const [a,b,c]=workoutDayOptions(days).map(p=>p.key)
const week={version:1,slots:[b,null,c,null,a,null,null]}
test("client can begin with any ficha, with explicit rest days",()=>{
  assert.equal(todayWorkout(days,week,0).option.index,1)
  assert.equal(todayWorkout(days,week,1).status,"rest")
  assert.equal(todayWorkout(days,week,4).option.index,0)
  assert.equal(todayWorkout(days,null,0).status,"unconfigured")
})
test("moving an assigned ficha swaps days, without duplication",()=>{
  const slots=assignWeekSlot(week.slots,0,a)
  assert.deepEqual(slots,[a,null,c,null,b,null,null])
  assert.ok(validWeek({version:1,slots},days))
  assert.ok(validWeek({version:1,slots:assignWeekSlot(slots,1,c)},days))
})
test("requires exactly one of each ficha and seven weekday slots",()=>{
  for(const slots of [emptyWeek(),[a,a,c,null,null,null,null],[a,b,c],[a,b,"x",null,null,null,null],[a,b,c,null,null,null,undefined]]) assert.equal(validWeek({version:1,slots},days),null)
  assert.equal(validWeek(week,days.slice(0,2)),null)
  assert.equal(validWeek(week,[...days,{title:"Extra"}]),null)
})
test("different title invalidates schedule; replacing an exercise preserves it",()=>{
  assert.ok(validWeek(week,[{...days[0],exercises:[{name:"Chest Press"}]},...days.slice(1)]))
  assert.equal(validWeek(week,[{...days[0],title:"Upper"},...days.slice(1)]),null)
  const reordered=[days[2],days[0],days[1]]
  assert.equal(todayWorkout(reordered,week,0).option.index,2)
})
test("same title duplicated receives distinct keys and missing data is safe",()=>{
  assert.notEqual(workoutDayOptions([days[0],days[0]])[0].key,workoutDayOptions([days[0],days[0]])[1].key)
  assert.equal(validWeek(week,[]),null)
})
test("weekday comes from local device, not UTC; exercise substitutions change check keys",()=>{
  assert.deepEqual(localDay(new Date(2026,11,30,23,59)),{day:2,key:"2026-12-30"})
  assert.deepEqual(localDay(new Date(2027,0,1,0,1)),{day:4,key:"2027-01-01"})
  assert.notEqual(exerciseCheckKey(a,days[0].exercises[0],0),exerciseCheckKey(a,{name:"Chest Press",sets:"3",reps:"10"},0))
})
