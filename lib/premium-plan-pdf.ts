// Selectable, printable A4 reports. No HTML injection, DOM capture or image
// slicing: all values come from the saved plan and its recorded adjustments.
import type { jsPDF } from "jspdf"
import { mealNutrition, planNutrition, readNutrition, visibleMealFoods, supplementQuantity, type ManualDietAdjustments, type ViewNutrition } from "./client-plan-view"
import { WEEKDAYS, validWeek, workoutDayOptions } from "./workout-week"

const palette = {
  ink: "#14202c", navy: "#101823", muted: "#526174", border: "#dbe2e8",
  soft: "#f2f5f7", lime: "#b5f23d", green: "#355e08", white: "#ffffff",
}
const margin = 14, right = 196, width = right - margin, pageBottom = 274
const nfmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 })
const fmt = (v: number | null | undefined, unit = "") =>
  typeof v === "number" && Number.isFinite(v) ? nfmt.format(v) + unit : "Não informado"
const clean = (value: unknown, fallback = "") =>
  typeof value === "string" || typeof value === "number"
    ? String(value).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 600) || fallback
    : fallback
const dateText = (date: Date) => date.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
export function pdfGoal(raw: unknown) {
  const values = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : []
  const goals = values.map(v => clean(v))
  if (goals.includes("perder-peso") && goals.includes("ganhar-massa")) return "Recomposição corporal"
  const labels: Record<string, string> = { "perder-peso": "Perder peso", "ganhar-massa": "Ganhar massa muscular", "melhorar-saude": "Saúde e bem-estar", "aumentar-resistencia": "Aumentar resistência física" }
  return goals.map(g => labels[g] || g).filter(Boolean).join(" · ") || "Não informado"
}
type Profile = { name?: unknown; goal?: unknown }
type DietInput = Profile & {
  plan: any; changes?: ManualDietAdjustments; targets: ViewNutrition;
  restrictions?: unknown; needsReview?: boolean; date?: Date
}
type WorkoutInput = Profile & { plan: any; week?: unknown; date?: Date }

class Report {
  y = 0
  pdf: jsPDF
  title: string
  date: Date
  constructor(pdf: jsPDF, title: string, date: Date) {
    this.pdf = pdf; this.title = title; this.date = date
    pdf.setProperties({ title: "FitGoal | " + title, creator: "FitGoal" })
    this.page(true)
  }
  text(value: string, x: number, y: number, size = 10, bold = false, color = palette.ink, align: "left" | "right" | "center" = "left") {
    this.pdf.setFont("helvetica", bold ? "bold" : "normal")
    this.pdf.setFontSize(size).setTextColor(color)
    this.pdf.text(value, x, y, { align })
  }
  lines(value: unknown, maxWidth: number, size = 10, bold = false): string[] {
    this.pdf.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size)
    return this.pdf.splitTextToSize(clean(value), maxWidth) as string[]
  }
  block(value: unknown, x: number, y: number, maxWidth: number, size = 10, bold = false, color = palette.ink, lineHeight = 4.6) {
    const lines = this.lines(value, maxWidth, size, bold)
    for (let i = 0; i < lines.length; i++) this.text(lines[i], x, y + i * lineHeight, size, bold, color)
    return lines.length * lineHeight
  }
  rect(x: number, y: number, w: number, h: number, fill: string, radius = 2) {
    this.pdf.setFillColor(fill).roundedRect(x, y, w, h, radius, radius, "F")
  }
  page(first = false) {
    if (!first) this.pdf.addPage()
    this.pdf.setFillColor(palette.navy).rect(0, 0, 210, first ? 38 : 22, "F")
    this.rect(margin, 6, 11, 11, palette.lime, 3)
    this.pdf.setFont("helvetica", "bolditalic").setFontSize(17).setTextColor(palette.navy)
    this.pdf.text("F", margin + 5.5, 14, { align: "center" })
    this.text("FitGoal", margin + 14, 13.7, 14, true, palette.white)
    this.pdf.setFont("helvetica","bold").setFontSize(14)
    const logoW = this.pdf.getTextWidth("FitGoal")
    this.text(".", margin + 14 + logoW, 13.7, 14, true, palette.lime)
    this.text(dateText(this.date), right, 13.4, 9, false, "#c2cedc", "right")
    if (first) {
      this.text(this.title, margin, 30, 24, true, palette.white)
      this.pdf.setFillColor(palette.lime).rect(0, 38, 210, 1.5, "F")
    } else {
      this.text(this.title, 103, 13.4, 10, true, palette.white)
    }
    this.y = first ? 45 : 29
  }
  ensure(h: number) { if (this.y + h > pageBottom) this.page() }
  profile(profile: Profile) {
    const label = clean(profile.name, "Cliente FitGoal")
    const goal = pdfGoal(profile.goal)
    const height = Math.max(17, this.lines(label, width - 10, 12, true).length * 5 + this.lines(goal, width - 10, 9).length * 4 + 8)
    this.ensure(height)
    this.rect(margin, this.y, width, height, palette.soft)
    const used = this.block(label, margin + 4, this.y + 5.6, width - 8, 12, true, palette.ink, 5)
    this.block(goal, margin + 4, this.y + 6 + used, width - 8, 9, false, palette.muted, 4)
    this.y += height + 4
  }
  note(value: unknown, color = palette.muted) {
    const lines = this.lines(value, width - 8, 9)
    const height = lines.length * 4.3 + 5
    if (!lines.length) return
    this.ensure(height)
    this.rect(margin, this.y, width, height, palette.soft)
    this.block(value, margin + 4, this.y + 4.2, width - 8, 9, false, color, 4.3)
    this.y += height + 2.5
  }
  sectionHeight(title: string, detail = "") {
    return 8 + this.lines(title, width - 10, 12, true).length * 5 + (detail ? this.lines(detail, width - 10, 9).length * 4 : 0)
  }
  section(title: string, detail = "", continued = false) {
    const heading = clean(title) + (continued ? " (cont.)" : "")
    const headingLines = this.lines(heading, width - 10, 12, true)
    const height = this.sectionHeight(heading, detail)
    this.rect(margin, this.y, width, height, palette.navy)
    this.pdf.setFillColor(palette.lime).roundedRect(margin, this.y, 1.6, height, .6, .6, "F")
    this.block(heading, margin + 5, this.y + 5.5, width - 10, 12, true, palette.white, 5)
    if (detail) this.block(detail, margin + 5, this.y + 5.5 + headingLines.length * 5, width - 10, 9, false, "#c4d0df", 4)
    this.y += height + 1
  }
  finish() {
    const count = this.pdf.getNumberOfPages()
    for (let i = 1; i <= count; i++) {
      this.pdf.setPage(i)
      this.pdf.setDrawColor(palette.border).line(margin, 280, right, 280)
      this.text("fitgoal.com.br  ·  Uso pessoal", margin, 286, 8, false, palette.muted)
      this.text(i + " / " + count, right, 286, 8, true, palette.muted, "right")
      this.text("Ferramenta de apoio. Não substitui orientação profissional individualizada.", margin, 290.7, 7.5, false, palette.muted)
    }
    return this.pdf
  }
}

const nutrients = [
  ["calories", "Calorias", " kcal"], ["protein", "Proteínas", " g"],
  ["carbs", "Carboidratos", " g"], ["fats", "Gorduras", " g"],
] as const

function foodName(food: any) { return clean(typeof food === "string" ? food : food?.name, "Alimento não identificado") }
function foodPortion(food: any) { return clean(food?.quantity ?? food?.portion, "Porção não informada") }
function dietRows(report: Report, name: string, detail: string, foods: any[], isSupplement = false) {
  const { pdf } = report
  if (!foods.length) {
    report.ensure(report.sectionHeight(name, detail) + 18); report.section(name, detail); report.note("Nenhum alimento registrado nesta refeição."); return
  }
  function heading(continued = false) {
    report.section(name, detail, continued)
    const y = report.y
    report.text("Alimento / porção", margin + 3, y + 5, 8.5, true, palette.muted)
    for (const [label, x] of [["kcal", 133], ["P (g)", 153], ["C (g)", 173], ["G (g)", 193]] as const)
      report.text(label, x, y + 5, 8.5, true, palette.muted, "right")
    report.y += 8
  }
  const rowHeight = (food: any) => Math.max(12,
    report.lines(foodName(food),91,10,true).length * 4.2 +
    report.lines(isSupplement ? clean(supplementQuantity(food),"Porção não informada") : foodPortion(food),91,8.5).length * 3.7 + 4)
  const sectionHeight = report.sectionHeight(name, detail) + 9
  const fullHeight = sectionHeight + foods.reduce((sum, food) => sum + rowHeight(food), 0)
  report.ensure(fullHeight <= pageBottom - 29 ? fullHeight : sectionHeight + rowHeight(foods[0]))
  heading()
  foods.forEach((food, index) => {
    const title = foodName(food), portion = isSupplement ? clean(supplementQuantity(food), "Porção não informada") : foodPortion(food)
    const h = rowHeight(food)
    if (report.y + h > pageBottom) { report.page(); heading(true) }
    const y = report.y
    if (index % 2 === 0) report.rect(margin, y, width, h, palette.soft, 1)
    const used = report.block(title, margin + 3, y + 4.6, 91, 10, true, palette.ink, 4.2)
    report.block(portion, margin + 3, y + 4.6 + used, 91, 8.5, false, palette.muted, 3.7)
    const v = readNutrition(food)
    for (const [k, x] of [["calories", 133], ["protein", 153], ["carbs", 173], ["fats", 193]] as const) {
      report.text(v[k] === null ? "-" : fmt(v[k]), x, y + 7.5, 9, k === "calories", palette.ink, "right")
    }
    pdf.setDrawColor(palette.border).line(margin, y + h, right, y + h)
    report.y += h
  })
  report.y += 5
}

export function renderDietPDF(pdf: jsPDF, input: DietInput) {
  const report = new Report(pdf, "Plano alimentar", input.date ?? new Date())
  report.profile(input)
  const totals = planNutrition(input.plan, input.changes)
  const cardW = (width - 9) / 4
  report.ensure(31)
  nutrients.forEach(([key, label, unit], i) => {
    const x = margin + i * (cardW + 3), y = report.y
    report.rect(x, y, cardW, 27, palette.soft)
    report.rect(x + 3, y + 3, 8, 1.3, palette.lime, .5)
    report.text(label, x + 3, y + 9, 8.5, true, palette.muted)
    report.text(totals[key] === null ? "-" : fmt(totals[key], unit), x + 3, y + 17, 12, true)
    report.text("Meta: " + (input.targets[key] == null ? "-" : fmt(input.targets[key], unit)), x + 3, y + 23, 8, false, palette.muted)
  })
  report.y += 29
  report.note("Totais dos alimentos e suplementos registrados. Traços (-) indicam dados indisponíveis.")
  const restriction = clean(input.restrictions)
  if (restriction) report.note("Restrições informadas: " + restriction + ". Confira ingredientes, preparo e possíveis contatos cruzados.", palette.ink)
  if (input.needsReview || input.changes?.addedFoods.length || input.changes?.removedFoods.length) report.note("Plano com ajustes ou pendente de revisão. Os valores são os registros atuais, não uma nova validação nutricional.", palette.green)
  for (const [index, meal] of (Array.isArray(input.plan?.meals) ? input.plan.meals : []).entries()) {
    const foods = [
      ...visibleMealFoods(meal.foods, index, input.changes?.removedFoods).map(item => item.food),
      ...(input.changes?.addedFoods ?? []).filter(f => f.mealIndex === index),
    ]
    const v = mealNutrition(meal, index, input.changes)
    const detail = [clean(meal.time), fmt(v.calories, " kcal"), foods.length + " alimentos"].filter(Boolean).join("  ·  ")
    dietRows(report, clean(meal.name, "Refeição " + (index + 1)), detail, foods)
  }
  if (Array.isArray(input.plan?.supplements) && input.plan.supplements.length)
    dietRows(report, "Suplementação registrada", "", input.plan.supplements, true)
  if (Array.isArray(input.plan?.tips)) {
    const tips = input.plan.tips.map((tip: unknown) => clean(tip)).filter(Boolean)
    if (tips.length) { report.ensure(24); report.section("Observações do plano"); for (const tip of tips) report.note(tip) }
  }
  return report.finish()
}

export function renderWorkoutPDF(pdf: jsPDF, input: WorkoutInput) {
  const report = new Report(pdf, "Plano de treino", input.date ?? new Date())
  report.profile(input)
  const days: any[] = Array.isArray(input.plan?.days) ? input.plan.days : []
  const options = workoutDayOptions(days)
  const slots = validWeek(input.week, days)
  const count = days.reduce((n, d) => n + (Array.isArray(d?.exercises) ? d.exercises.length : 0), 0)
  report.note(days.length + " fichas · " + count + " exercícios. Utilize os campos de carga para registrar o treino.")
  const ordered = slots ? slots.slots.flatMap(key => options.filter(option => option.key === key)) : options
  for (const option of ordered) {
    const {day, index: i, key: id} = option
    const name = clean(day.title || day.day, "Ficha " + (i + 1))
    const scheduled = slots && id ? WEEKDAYS.filter((_, j) => slots.slots[j] === id).join(", ") : ""
    const detail = [scheduled, clean(day.focus), clean(day.duration)].filter(Boolean).join(" · ")
    const exercises = Array.isArray(day.exercises) ? day.exercises : []
    const heading = (continued = false) => {
      report.section(name, detail, continued)
      const y = report.y
      report.text("Exercício", margin + 3, y + 5, 8.5, true, palette.muted)
      for (const [label, x] of [["Séries", 127], ["Reps/tempo", 151], ["Descanso", 173], ["Carga", 190]] as const)
        report.text(label, x, y + 5, 8, true, palette.muted, "center")
      report.y += 8
    }
    const rowHeight = (exercise: any) => Math.max(16,
      report.lines(clean(exercise.name, "Exercício"),102,10.5,true).length * 4.5 +
      report.lines(clean(exercise.description),102,8).length * 3.7 + 6,
      ...[[exercise.sets,17],[exercise.reps,24],[exercise.rest,20]].map(([v,w]) => report.lines(clean(v,"-"),Number(w),9).length * 4 + 6))
    const head = report.sectionHeight(name,detail) + 9
    const all = head + exercises.reduce((sum:number,ex:any)=>sum+rowHeight(ex),0)
    report.ensure(all <= pageBottom - 29 ? all : head + (exercises.length ? rowHeight(exercises[0]) : 0))
    heading()
    exercises.forEach((exercise: any, j: number) => {
      const name = clean(exercise.name, "Exercício")
      const description = clean(exercise.description)
      const details = [[exercise.sets, 127, 17], [exercise.reps, 151, 24], [exercise.rest, 173, 20]] as const
      const h = rowHeight(exercise)
      if (report.y + h > pageBottom) { report.page(); heading(true) }
      const y = report.y
      if (j % 2 === 0) report.rect(margin, y, width, h, palette.soft, 1)
      const used = report.block(name, margin + 3, y + 5, 102, 10.5, true, palette.ink, 4.5)
      report.block(description, margin + 3, y + 5 + used, 102, 8, false, palette.muted, 3.7)
      for (const [v, x, w] of details) {
        const lines = report.lines(clean(v, "-"), w, 9)
        lines.forEach((line, k) => report.text(line, x, y + 6.5 + k * 4, 9, false, palette.ink, "center"))
      }
      pdf.setDrawColor("#9aa9b7").line(184, y + 10, 195, y + 10)
      pdf.setDrawColor(palette.border).line(margin, y + h, right, y + h)
      report.y += h
    })
    report.y += 5
  }
  return report.finish()
}
