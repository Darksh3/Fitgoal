/** Narrow, read-only contract between Hal's server and chat UI. No Firestore writes
 * or plan-update tools are exposed to the assistant. Keep context allowlisted. */
export const IZA_MAX_MESSAGE_LENGTH = 1000
export const IZA_MAX_HISTORY = 10
export const IZA_MAX_HISTORY_CHARS = 7000
export const IZA_MAX_CONTEXT_CHARS = 12000

export const IZA_DESTINATIONS = {
  dashboard: { href: "/dashboard", label: "Visão geral" },
  treino: { href: "/dashboard/treino", label: "Meu treino" },
  dieta: { href: "/dashboard/dieta", label: "Minha dieta" },
  analise: { href: "/dashboard/analise-corporal", label: "Análise corporal" },
  progresso: { href: "/dashboard/progresso", label: "Meu progresso" },
  dados: { href: "/dashboard/dados", label: "Meus dados" },
  recomendacoes: { href: "/dashboard/recomendacoes", label: "Recomendações" },
  complementos: { href: "/dashboard/complementos", label: "Complementos" },
  assinatura: { href: "/dashboard/assinatura", label: "Planos e assinatura" },
  login: { href: "/auth", label: "Acessar minha conta" },
  termos: { href: "/termos-condicoes", label: "Termos e condições" },
  privacidade: { href: "/politica-privacidade", label: "Privacidade" },
  reembolso: { href: "/politica-reembolso", label: "Política de reembolso" },
  politicaAssinatura: { href: "/politica-assinatura", label: "Política de assinatura" },
} as const
export type IzaDestination = keyof typeof IZA_DESTINATIONS
export type IzaMessage = { role: "user" | "assistant"; content: string }
export type IzaReply = { response: string; support: boolean; destination: IzaDestination | null }

const own = (v: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(v, key)
export const isIzaDestination = (v: unknown): v is IzaDestination =>
  typeof v === "string" && own(IZA_DESTINATIONS, v)

export const IZA_APP_HELP = `
Rotas reais e ações disponíveis (navegação, não ações que você pode executar):
- dashboard: Visão geral (/dashboard) resume objetivo, dieta e rotina, mostra peso registrado.
- treino: Meu treino (/dashboard/treino) contém dias, exercícios, séries, repetições, descanso, descrições e demonstrações quando disponíveis; "Substituir" permite ao usuário avaliar e confirmar uma troca no plano. "Regenerar plano" é uma ação do usuário. Somente quando o usuário escrever que deseja mudar permanentemente o tempo disponível para treinar, o Hal oferece as faixas do quiz e pede confirmação de um novo treino; não apresente isso em listas de opções ou atalhos. Conversas de IA não disparam alterações. Progressão de cargas é opcional; o usuário registra uma carga de referência por exercício e data, corrige ou exclui o histórico. O Hal só lê o resumo quando o recurso está ativo. Não presuma que todos os exercícios têm vídeo.
- dieta: Minha dieta (/dashboard/dieta) mostra refeições, alimentos, quantidades, macros e suplementos registrados; o usuário pode usar os botões de substituir alimento/refeição, recomendar alimento e ajustar quantidades. Regenerar dieta pode ser oferecido se o plano estiver ausente ou incompleto. Não diga que uma troca automática foi realizada.
- analise: Análise corporal (/dashboard/analise-corporal) recebe uma ou até quatro fotos com ângulos disponíveis e mostra feedback e histórico; sugestões de otimização dependem de validação e confirmação do usuário. Fotos não são medição clínica de gordura nem prova de ganho muscular.
- progresso: Meu progresso (/dashboard/progresso) permite registrar e acompanhar medidas e peso por data. No histórico, o usuário pode usar o lápis para editar um registro ou a lixeira para excluí-lo e confirmar a exclusão.
- dados: Meus dados (/dashboard/dados) permite consultar e salvar dados pessoais, objetivos, fase, BF se informado, peso e preferências. "Atualizar objetivo e gerar dieta" é outra ação do usuário; a revisão automática nessa tela atualmente é limitada aos modos cutting e bulking.
- recomendacoes: Recomendações (/dashboard/recomendacoes).
- complementos: Complementos (/dashboard/complementos) exibe o que estiver disponível ou adquirido.
- assinatura: Planos e assinatura (/dashboard/assinatura) apresenta opções atuais e o fluxo de compra. Os acessos comprados são por períodos; confirme valores e disponibilidade na tela. Não afirme que houve pagamento, que uma cobrança vai renovar automaticamente ou que o acesso foi liberado.
- login: Acessar minha conta (/auth), recuperação e verificação conforme a tela.
- termos, privacidade, reembolso, politicaAssinatura: documentos oficiais do FitGoal. Para prazo, cancelamento, arrependimento, reembolso ou dúvidas de pagamento, direcione o usuário ao documento e/ou suporte humano; não invente condições.
`

const clean = (value: unknown, limit = 160): string | number | boolean | undefined => {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined
  if (typeof value === "boolean") return value
  if (typeof value !== "string") return undefined
  const s = value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim()
    .replace(/\bhttps?:\/\/\S+/gi, "[link omitido]")
    .replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/g, "[e-mail omitido]")
    .replace(/\b\d{3}\.\d{3}\.\d{3}-?\d{2}\b/g, "[documento omitido]")
    .replace(/(?:\+55\s*)?\(?\d{2}\)?\s*\d{4,5}[- ]?\d{4}\b/g, "[telefone omitido]")
  return s ? s.slice(0, limit) : undefined
}
const compactValue = (value: unknown, max = 160) => Array.isArray(value)
  ? value.slice(0, 12).map(v => clean(v, max)).filter(v => v !== undefined)
  : clean(value, max)
const record = (value: unknown): Record<string, any> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {}
const project = (source: unknown, keys: readonly string[], max = 160) => {
  const input = record(source)
  const output: Record<string, unknown> = {}
  for (const key of keys) {
    const value = compactValue(input[key], max)
    if (value !== undefined && (!Array.isArray(value) || value.length > 0)) output[key] = value
  }
  return output
}
const records = (value: unknown, limit: number): Record<string, any>[] =>
  Array.isArray(value) ? value.slice(0, limit).filter(item => item && typeof item === "object" && !Array.isArray(item)) : []

/** Validate roles on the server, never accept user IDs, system messages or arbitrary routes. */
export function parseIzaRequest(value: unknown): { messages: IzaMessage[]; destination: IzaDestination | null; weekday?: number } | null {
  const input = record(value)
  if (Object.keys(input).some(key => key !== "messages" && key !== "destination" && key !== "weekday")) return null
  if (!Array.isArray(input.messages) || input.messages.length < 1 || input.messages.length > IZA_MAX_HISTORY) return null
  const messages: IzaMessage[] = []
  let chars = 0
  for (const entry of input.messages) {
    const item = record(entry)
    if (Object.keys(item).some(key => key !== "role" && key !== "content") ||
      (item.role !== "user" && item.role !== "assistant") || typeof item.content !== "string") return null
    const content = item.content.trim()
    const max = item.role === "user" ? IZA_MAX_MESSAGE_LENGTH : 2200
    if (!content || content.length > max) return null
    chars += content.length
    if (chars > IZA_MAX_HISTORY_CHARS) return null
    // Require chronological turns, starting and ending with the user's question.
    if (item.role !== (messages.length % 2 === 0 ? "user" : "assistant")) return null
    messages.push({ role: item.role, content })
  }
  if (messages.at(-1)?.role !== "user") return null
  if (input.destination != null && !isIzaDestination(input.destination)) return null
  if (input.weekday !== undefined && (!Number.isInteger(input.weekday) || input.weekday < 0 || input.weekday > 6)) return null
  return { messages, destination: input.destination ?? null, ...(input.weekday !== undefined ? { weekday: input.weekday } : {}) }
}

/** The browser also respects the cap, but the server enforces it independently. */
export function recentIzaMessages(messages: readonly IzaMessage[]): IzaMessage[] {
  let recent = messages.slice(-IZA_MAX_HISTORY)
  if (recent[0]?.role === "assistant") recent = recent.slice(1)
  while (recent.reduce((sum, message) => sum + message.content.length, 0) > IZA_MAX_HISTORY_CHARS && recent.length > 1) {
    recent = recent.slice(2)
  }
  return recent
}
const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
export type IzaIntent = { treino: boolean; dieta: boolean; progresso: boolean; health: boolean; goal: boolean; billing: boolean; topic: string }
export function izaIntent(messages: readonly IzaMessage[], page: IzaDestination | null): IzaIntent {
  const current = normalize(messages.at(-1)?.content || "")
  const prior = messages.filter(x => x.role === "user").slice(-3, -1).map(x => x.content).join(" ")
  // Explicit question wins. A short follow-up can use recent context; browsing
  // an unrelated page alone never triggers a read of sensitive health history.
  const topic = current.length < 35 ? current + " " + normalize(prior) : current
  const billing = /assinatura|pagamento|pagou|paguei|pix|boleto|cartao|cobranca|cancel|reembolso|preco|valor|custa|compra|renov|mensalid|trimestral|semestral|trial|teste gratuito|plano pago/.test(current)
  const supportOnly = billing && !/treino|dieta|exercicio|comida|medida|foto|peso|musculo|gordura/.test(current)
  const question = supportOnly ? current : topic
  const treino = !supportOnly && (/trein|exercic|muscul|carga|supino|agacha|remada|puxada|rosca|leg press|cadeira|halter|maquina|equipament|series|repetic|along|cardio|esteira|academia|barra|lesao|dor ao|d[oó]i/.test(question) ||
    (page === "treino" && /alternativa|substitui|como faco|como fazer|ocupad|execut/.test(question)))
  const dieta = !supportOnly && (/dieta|aliment|comida|refeic|lanche|caloria|macro|protein|carboid|gordur|suplement|whey|alerg|intoleran|receita|comer|fome|desjejum/.test(question) ||
    (page === "dieta" && /alternativa|substitui|trocar|esse item|porcao/.test(question)))
  const progresso = !supportOnly && /progresso|evoluc|medida|cintura|circunfer|avaliac|analise|feedback|fotos?|percentual|\bbf\b|historico|compar/.test(question)
  const goal = !supportOnly && /objetivo|meta|peso|massa|hipertrof|emagrec|recompos|cutting|bulking|fase|perfil|prazo/.test(question)
  const health = treino || dieta || progresso || goal || /lesao|dor|cirurg|medic|gravida|saude|alerg/.test(current)
  return { treino, dieta, progresso, health, goal, billing, topic: question }
}

const profile = (data: Record<string, any>, intent: IzaIntent) => {
  const quiz = record(data.quizData), personal = record(data.personalData)
  const base: Record<string, unknown> = {}
  if (intent.treino || intent.dieta || intent.progresso || intent.goal) {
    base.metadadosQuiz = project(quiz, ["goal", "additionalGoals", "phase", "age", "gender", "height", "heightUnit", "bodyType", "currentWeight", "weightUnit", "targetWeight", "timeToGoal", "currentBF", "targetBF", "bodyFat"], 80)
    base.dadosPessoaisSemContato = project(personal, ["age", "height"], 16)
    if (data.currentWeight !== undefined) base.pesoAtualRegistrado = clean(data.currentWeight, 32)
    base.origem = "Dados autodeclarados no perfil/quiz. currentBF/targetBF são informados pelo usuário; bodyFat pode ser estimativa de seleção do quiz, nunca medição clínica."
  }
  if (intent.treino) base.preferenciasTreino = project(quiz, ["experience", "strengthTraining", "trainingDaysPerWeek", "trainingDays", "workoutTime", "equipment", "exercisePreferences", "activityLevel", "limitations", "previousProblems", "injuries"], 120)
  if (intent.dieta) {
    base.preferenciasDieta = {
      ...project(quiz, ["diet", "dietPreferences", "foodRestrictions", "dietaryRestrictions", "allergies", "allergyDetails", "wantsSupplement", "supplementType"], 120),
      alimentosPreferidos: project(quiz.foodPreferences, ["vegetables", "grains", "ingredients", "meats", "fruits"], 55),
      // Preserve different sources of declared allergies instead of overwriting one.
      alergiasQuiz: project(quiz, ["allergies", "allergyDetails", "foodRestrictions", "dietaryRestrictions"], 120),
      alergiasPerfil: project(personal, ["allergies"], 120),
    }
  }
  if (intent.health) base.limitacoesAutodeclaradas = {
    quiz: project(quiz, ["healthConditions", "previousProblems", "limitations", "injuries"], 120),
    perfil: project(personal, ["medicalConditions"], 160),
  }
  return base
}
const dietMacros = (item: unknown) => project(item, ["calories", "protein", "carbs", "fats"], 24)
const food = (item: unknown) => {
  if (typeof item === "string") return clean(item, 110)
  const r = record(item)
  return { ...project(r, ["name", "quantity", "portion"], 90), ...dietMacros(r) }
}
const meaningfulWords = (text: string) => normalize(text).split(/[^a-z0-9]+/)
  .filter(t => t.length > 3 && !["treino", "exercicio", "exercicios", "fazer", "como", "qual", "quais", "hoje", "meu", "tenho", "ocupada", "ocupado", "alternativa", "substituir", "series", "repeticoes", "usar", "maquina", "academia", "forma", "plano"].includes(t))
function compactWorkout(data: Record<string, any>, topic: string, today?: { weekday: number; status: "training" | "rest" | "unconfigured"; index?: number }) {
  const plan = [data.workoutPlan, data.plans?.workoutPlan].find(p => Array.isArray(p?.days) && p.days.length > 0)
  if (!plan) return null
  const words = meaningfulWords(topic)
  return {
    origem: "Plano de treino registrado; não significa que o usuário tenha executado.",
    ...(today ? { hoje: { diaDaSemana: ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"][today.weekday],
      status: today.status, ...(today.status === "training" && Number.isInteger(today.index) && today.index! >= 0 && today.index! < plan.days.length ? { indiceFicha: today.index } : {}) } } : {}),
    days: records(plan.days, 7).map(day => {
      const exercises = records(day.exercises, 12)
      return {
        ...project(day, ["day", "title", "focus", "duration"], 60),
        // compact tuples reduce repeated JSON keys; descriptions for referenced
        // exercises only, preserving all visible normal-sized weekly plan names.
        exercises: exercises.map(ex => {
          const name = clean(ex.name, 100)
          const match = typeof name === "string" && words.some(t => normalize(name).includes(t))
          return [name ?? "Exercício sem nome", clean(ex.sets, 20) ?? null, clean(ex.reps, 30) ?? null, clean(ex.rest, 25) ?? null,
            ...(match ? [clean(ex.description, 180) ?? null] : [])]
        }),
        limitado: Number(day.exercises?.length || 0) > exercises.length || undefined,
      }
    }),
    esquemaExercicio: ["nome", "séries", "repetições/tempo", "descanso", "descrição quando relevante"],
    limitado: plan.days.length > 7 || undefined,
  }
}
function compactDiet(audit: unknown) {
  const a = record(audit), plan = record(a.dietPlan)
  if (!Array.isArray(plan.meals) || !plan.meals.length) return null
  return {
    origem: "Plano alimentar vigente, incluindo alterações manuais, não é um diário de ingestão.",
    totais: dietMacros(a.actualMacros), metasRegistradas: dietMacros(a.scientificTargets),
    alteracoesManuais: a.hasActiveManualAdjustments === true,
    meals: records(plan.meals, 8).map(m => ({
      ...project(m, ["name", "time"], 50),
      foods: Array.isArray(m.foods) ? m.foods.slice(0, 12).map(food) : [],
      macros: dietMacros(m.actualMacros), limitado: Number(m.foods?.length || 0) > 12 || undefined,
    })),
    supplements: Array.isArray(plan.supplements) ? plan.supplements.slice(0, 5).map(food) : [],
    limitado: plan.meals.length > 8 || undefined,
  }
}

export const IZA_MEASUREMENT_FIELDS = ["date", "weight", "height", "chest", "waist", "hips", "leftArm", "rightArm", "leftThigh", "rightThigh", "neck", "calf"] as const
export const IZA_FEEDBACK_FIELDS = ["createdAt", "analysis.motivacao", "analysis.focoPrincipal", "analysis.pontosFortes", "analysis.pontosAMelhorar", "analysis.sobreTreino", "analysis.sobreDieta", "analysis.progressoGeral", "analysis.conclusaoGeral", "analysis.evolucaoComparada.resumo", "nutritionStrategy.phase", "phaseNeedsReview"] as const
/** Match the paid/trial entitlement stored by trusted server handlers.
 * Older accounts may use expirationDate or planExpiresAt for the same grant;
 * never infer access from client-editable quiz data or a saved plan alone.
 */
export function hasIzaAccess(user: unknown, now = Date.now()): boolean {
  const data = record(user)
  if (data.subscriptionStatus !== "active" || data.blocked === true || data.isBlocked === true) return false
  const raw = data.subscriptionExpiresAt ?? data.expirationDate ?? data.planExpiresAt
  try {
    const expiry = typeof raw?.toMillis === "function" ? raw.toMillis() :
      typeof raw?.toDate === "function" ? raw.toDate().getTime() : raw ? new Date(raw).getTime() : NaN
    return Number.isFinite(expiry) && expiry > now
  } catch { return false }
}

const recordedDate = (value: unknown) => {
  try {
    const d = typeof (value as any)?.toDate === "function" ? (value as any).toDate() : new Date(value as any)
    return Number.isFinite(d.getTime()) && d.getFullYear() >= 2000 ? d.toISOString().slice(0, 10) : undefined
  } catch { return undefined }
}
function compactMeasurements(history: unknown) {
  const data = records(history, 4).flatMap(r => {
    const date = typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && recordedDate(r.date) === r.date ? r.date : undefined
    if (!date) return []
    const m: Record<string, number | string> = { date }
    for (const key of IZA_MEASUREMENT_FIELDS) {
      if (key === "date") continue
      const raw = r[key]
      const value = typeof raw === "number" ? raw : typeof raw === "string" && /^\d+(?:[.,]\d+)?$/.test(raw.trim()) ? Number(raw.trim().replace(",", ".")) : NaN
      if (Number.isFinite(value) && value > 0 && value < 500) m[key] = value
    }
    return Object.keys(m).length > 1 ? [m] : []
  })
  return { origem: "Histórico autodeclarado pelo cliente; peso em kg, medidas em cm; datas dos registros.", registros: data }
}
function compactFeedback(value: unknown) {
  const r = record(value), analysis = record(r.analysis)
  const summary = {
    ...project(analysis, ["motivacao", "focoPrincipal", "pontosFortes", "pontosAMelhorar", "sobreTreino", "sobreDieta", "progressoGeral", "conclusaoGeral"], 200),
    comparacao: clean(analysis.evolucaoComparada?.resumo, 200),
    faseSugerida: clean(r.nutritionStrategy?.phase, 40),
    revisaoPendente: typeof r.phaseNeedsReview === "boolean" ? r.phaseNeedsReview : undefined,
  }
  const date = recordedDate(r.createdAt)
  if (!date || !Object.values(summary).some(v => v !== undefined)) return null
  return { date, origem: "Resumo de feedback anterior; não é uma nova avaliação das fotos nem prova clínica.", ...summary }
}
export function buildIzaContext(input: { user: unknown; intent: IzaIntent; dietAudit?: unknown; measurements?: unknown; feedback?: unknown; loadProgress?: unknown; todayWorkout?: { weekday: number; status: "training" | "rest" | "unconfigured"; index?: number } }) {
  const data = record(input.user), { intent } = input
  const context: Record<string, unknown> = {
    ...profile(data, intent),
    // No private plan contents for general app support; these two booleans
    // still let Hal distinguish an unavailable plan from a navigation question.
    planoTreinoDisponivel: [data.workoutPlan, data.plans?.workoutPlan].some(p => Array.isArray(p?.days) && p.days.length > 0),
    planoDietaDisponivel: [data.dietPlan, data.plans?.dietPlan].some(p => Array.isArray(p?.meals) && p.meals.length > 0),
  }
  if (intent.billing) {
    const expiry = recordedDate(data.subscriptionExpiresAt)
    context.assinaturaRegistrada = {
      ...project(data, ["subscriptionStatus", "plan", "hasPaid"], 40), vencimentoRegistrado: expiry,
      origem: "Cadastro da conta; não é confirmação do gateway de pagamento.",
    }
  }
  if (intent.treino) context.treino = compactWorkout(data, intent.topic, input.todayWorkout)
  if ((intent.treino || intent.progresso) && input.loadProgress !== undefined) context.progressaoCargas = input.loadProgress
  if (intent.dieta) context.dieta = compactDiet(input.dietAudit)
  if (intent.progresso) {
    context.medidasPerfilSemData = { origem: "Medidas autodeclaradas da tela Meus dados, sem data de medição; não são histórico.", ...project(data.measurements, ["weight", "height", "chest", "waist", "thigh", "leftArm", "rightArm", "leftLeg", "rightLeg"], 24) }
    context.medidas = input.measurements === undefined ? null : compactMeasurements(input.measurements)
    context.ultimoFeedback = compactFeedback(input.feedback)
  }
  // A hard ceiling in chars, dropping whole low-priority sections rather
  // than cutting a JSON object. The model must acknowledge missing details.
  let json = JSON.stringify(context)
  if (json.length > IZA_MAX_CONTEXT_CHARS) {
    context.contextoLimitado = true
    for (const key of ["ultimoFeedback", "dieta", "treino", "progressaoCargas"] as const) {
      if (json.length <= IZA_MAX_CONTEXT_CHARS) break
      if (key in context) context[key] = { origem: "Dados extensos; peça ao cliente o trecho relevante." }
      json = JSON.stringify(context)
    }
    if (json.length > IZA_MAX_CONTEXT_CHARS) {
      // Preserve restrictions/limitations, and avoid sending an over-budget input.
      json = JSON.stringify({ contextoLimitado: true, limitacoesAutodeclaradas: context.limitacoesAutodeclaradas,
        alergiasQuiz: project(data.quizData, ["allergies", "allergyDetails", "foodRestrictions", "dietaryRestrictions"], 120),
        alergiasPerfil: project(data.personalData, ["allergies"], 120) })
    }
  }
  return json
}

export function parseIzaReply(raw: string): IzaReply | null {
  try {
    const payload = JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/, ""))
    const r = record(payload)
    if (Object.keys(r).some(key => !["response", "support", "destination"].includes(key)) ||
      typeof r.response !== "string" || !r.response.trim() || r.response.length > 2200 ||
      typeof r.support !== "boolean" || (r.destination !== null && !isIzaDestination(r.destination))) return null
    // Never display model-generated links or invented phone numbers. The UI
    // exclusively renders links from destinations/support constants.
    if (/https?:\/\/|www\.|wa\.me\/|fitgoal\.com\.br\//i.test(r.response) ||
        /(?:\+55\s*)?\(?\d{2}\)?\s*\d{4,5}[- ]?\d{4}\b/.test(r.response)) return null
    return { response: r.response.trim(), support: r.support, destination: r.destination }
  } catch { return null }
}

/** Presentation only: Hal returns plain text; remove common accidental
 * Markdown markers without interpreting markup or rendering any HTML. */
export function izaVisibleText(value: string): string {
  return value.replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/__([^_\n]+)__/g, "$1")
    .replace(/^\s{0,3}[-*]\s+/gm, "• ")
    .replace(/`([^`\n]+)`/g, "$1")
}

export function izaDestinationFromPath(path: string): IzaDestination | null {
  return (Object.keys(IZA_DESTINATIONS) as IzaDestination[]).find(key => IZA_DESTINATIONS[key].href === path) ?? null
}
