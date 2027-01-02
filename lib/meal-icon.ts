/** Classify the meal label only. These pictograms are visual identifiers;
 * they do not describe actual ingredients, a person's choices or the schedule. */
export type MealIconKind="breakfast"|"morning-snack"|"lunch"|"afternoon-snack"|"dinner"|"supper"|"pre-workout"|"post-workout"|"generic"
export function mealIconKind(label:unknown):MealIconKind {
  if(typeof label!=="string")return "generic"
  const name=label.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().slice(0,160)
  if(/\b(pre treino|pre workout|pretreino|preworkout)\b/.test(name))return "pre-workout"
  if(/\b(pos treino|post workout|post treino|postworkout|postreino|postreinamento)\b/.test(name))return "post-workout"
  if(/\b(ceia|lanche (?:da )?noite|lanche noturno|night snack|bedtime snack|late night snack|supper)\b/.test(name))return "supper"
  if(/\b(lanche (?:da )?manha|morning snack|colacao)\b/.test(name))return "morning-snack"
  if(/\b(lanche (?:da )?tarde|afternoon snack|merenda)\b/.test(name))return "afternoon-snack"
  if(/\b(cafe (?:da )?manha|desjejum|breakfast)\b/.test(name))return "breakfast"
  if(/\b(almoco|lunch)\b/.test(name))return "lunch"
  if(/\b(jantar|janta|dinner)\b/.test(name))return "dinner"
  return "generic"
}
