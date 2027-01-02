import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {
  WORKOUT_TIME_OPTIONS, isWorkoutTimeOption, isTemporaryWorkoutTime, isWorkoutTimeChangeRequest,
  workoutTimeFromMessage, isWorkoutTimeCancel, parseWorkoutTimeConfirmation,
} from "../lib/workout-time-change.ts"

test("exact quiz labels and canonical options are shared with Hal",()=>{
  assert.deepEqual(WORKOUT_TIME_OPTIONS,{"15-30":"15–30 min","30-45":"30–45 min","45-60":"45–60 min","60+":"Mais de 60 min"})
  for(const option of Object.keys(WORKOUT_TIME_OPTIONS))assert.equal(isWorkoutTimeOption(option),true)
  for(const invalid of ["30min","40","90min","__proto__",null,45])assert.equal(isWorkoutTimeOption(invalid),false)
  const quiz=readFileSync(new URL("../app/quiz/page.tsx",import.meta.url),"utf8")
  assert.match(quiz,/const TIMES:Record<string,string>=WORKOUT_TIME_OPTIONS/)
})
test("persistent duration intent recognizes natural Portuguese without interpreting unrelated or temporary requests",()=>{
  for(const message of ["Quero alterar meu tempo disponível para treinar.","Agora só tenho 35 minutos para treinar","Preciso de um treino mais curto","Vou mudar a duração do treino","Quero ajustar o treino a partir de hoje para 45 minutos","Tenho meia hora para a academia"])assert.equal(isWorkoutTimeChangeRequest(message),true,message)
  for(const message of ["Hoje só tenho 30 minutos para treinar","Minha academia está ocupada","Quantas calorias tem a refeição?","Quanto tempo dura meu treino?","Não quero mudar meu treino de 30 min","Treino só 30 minutos amanhã","Quero 30 minutos de esteira só hoje","Treino com 30 séries"])assert.equal(isWorkoutTimeChangeRequest(message),false,message)
  assert.ok(isTemporaryWorkoutTime("só hoje"));assert.equal(isTemporaryWorkoutTime("a partir de hoje"),false)
})
test("duration parser proposes existing ranges; conflicting, invalid or temporary text must be chosen explicitly",()=>{
  const cases={"15-30 min":"15-30","30–45 min":"30-45","45 a 60 minutos":"45-60","Mais de 60 min":"60+","60+":"60+","Agora tenho 25 minutos para treinar":"15-30","40 minutos":"30-45","45min":"30-45","55 minutos":"45-60","1 hora":"45-60","meia hora":"15-30","1h30":"60+","90 min":"60+","45":"30-45","30 ou 45 min":null,"20 a 40 min":null,"30 e 45min":null,"10 min":null,"hoje: 30 minutos":null}
  for(const [message,option] of Object.entries(cases))assert.equal(workoutTimeFromMessage(message),option,message)
  assert.ok(isWorkoutTimeCancel("Cancelar"));assert.ok(isWorkoutTimeCancel("Não."));assert.equal(isWorkoutTimeCancel("não consigo treinar hoje"),false)
})
test("confirmation payload is exact and cannot carry arbitrary profile edits",()=>{
  const valid={option:"30-45",confirmation:"a".repeat(32)}
  assert.deepEqual(parseWorkoutTimeConfirmation(valid),valid)
  for(const bad of [{...valid,userId:"other"},{...valid,quizData:{goal:"new"}},{...valid,option:"30min"},{...valid,confirmation:"guess"},{...valid,confirmation:42},null])assert.equal(parseWorkoutTimeConfirmation(bad),null)
})
test("only written user intent activates explicit confirmation; no quick action or Meus dados link, no model-triggered generation",()=>{
  const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8")
  const conversation=read("components/iza-conversation.tsx")
  assert.doesNotMatch(conversation,/label: "Alterar tempo de treino"|halWorkoutTimeRequested/);assert.match(conversation,/isWorkoutTimeChangeRequest\(content\)/);assert.match(conversation,/Confirmar e gerar novo treino/)
  assert.match(conversation,/halWorkoutTimeChange: \{ option: stage.option, confirmation: stage.confirmation \}/)
  assert.match(conversation,/scope: "workout"/);assert.match(conversation,/cancelConfirmation/)
  assert.match(conversation,/plansStatus\?\.diet === "not_requested"/);assert.match(conversation,/fitgoalWorkoutUpdated/)
  assert.doesNotMatch(read("app/api/chat/route.ts"),/consumeHalWorkoutTime|generate-plans-on-demand/)
  assert.doesNotMatch(read("app/dashboard/dados/page.tsx"),/Alterar com Hal|halWorkoutTimeRequested|workoutTime: editedWorkoutTime/)
  assert.match(read("app/api/chat/route.ts"),/Não anuncie essa função espontaneamente/)
  for(const label of ["Alternativa de exercício","Alternativa de refeição","Entender minha dieta","Minha evolução","Como usar o FitGoal"]) assert.ok(conversation.includes('label: "'+label+'"'),label)
  assert.match(read("firestore.rules"),/match \/halWorkoutTimeChanges\/\{doc=\*\*\} \{ allow read, write: if false; \}/)
})
