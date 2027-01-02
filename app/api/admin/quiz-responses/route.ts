import { NextRequest, NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { PREMIUM_FLOW_VERSION, quizWeekdayBreakdown, sanitizedStoredPremiumAnswers } from "@/lib/onboarding-analytics"

// Labels for quiz steps (order corrected to match current quiz flow)
const STEP_LABELS: Record<number, string> = {
        1: "Qual é o seu gênero?",
        2: "Qual é o seu tipo de corpo?",
        3: "Quais são os seus objetivos?",
        4: "Como o seu peso costuma mudar?",
        5: "Qual é o seu nível de gordura corporal?",
        6: "Qual área você quer focar mais?",
        7: "Você segue alguma dessas dietas?",
        8: "Com que frequência você consome doces?",
        9: "Com que frequência você consome álcool?",
        10: "Quantidade diária de água",
        11: "Qual é a sua idade?",
        12: "Qual é a sua altura?",
        13: "Qual é o seu peso atual?",
        14: "Qual é o seu objetivo de peso?",
        15: "Qual é o seu nível de experiência com treinos?",
        16: "Como você se sente com cardio?",
        17: "Como você se sente com flexões?",
        18: "Como você se sente com alongamentos?",
        20: "Objetivos adicionais",
        21: "Que equipamentos você tem acesso?",
        22: "Qual é o seu tempo disponível para treino?",
        23: "Quantos dias você irá treinar por semana?",
        24: "Escolha os produtos que você gosta",
        25: "Você possui alergias ou restrições alimentares?",
        26: "Quais são suas alergias ou restrições alimentares?",
        28: "Como podemos te chamar?",
        29: "Qual é o seu e-mail?",
}

export async function GET(request: NextRequest) {
    try {
          const isAdmin = await isAdminRequest()
          if (!isAdmin) {
                  return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
          }

      const { searchParams } = new URL(request.url)
          const daysAgo = Math.min(365, Math.max(1, parseInt(searchParams.get("daysAgo") || "30", 10) || 30))
      const legacy = searchParams.get("flow") === "legacy"

      // Date filter
      const dateFilter = new Date()
          dateFilter.setDate(dateFilter.getDate() - daysAgo)
          const dateFilterISO = dateFilter.toISOString()

      // Fetch quiz sessions with answers
      const snapshot = await adminDb
            .collection("quiz_sessions")
            .where("createdAt", ">=", dateFilterISO)
            .get()

      const sessions = snapshot.docs.map((doc) => doc.data()).filter(s => legacy ? !s.flowVersion || s.flowVersion === "legacy" : s.flowVersion === PREMIUM_FLOW_VERSION && s.analyticsEnvironment === (process.env.VERCEL_ENV || "development"))
          const totalSessions = sessions.length

      // Aggregate answers by step
      const stepAnswers: Record<number, Record<string, number>> = {}

            for (const session of (legacy ? [] : sessions.filter(s=>s.completed===true))) {
                    const answers = sanitizedStoredPremiumAnswers(session.answers || session.responses || {})
                            if (typeof answers === "object" && answers !== null) {
                                      for (const [key, value] of Object.entries(answers)) {
                                                  const stepNum = parseInt(key)
                                                  if ([1,2,3,11,15,22,23].includes(stepNum) && value !== undefined && value !== null) {
                                                                if (!stepAnswers[stepNum]) {
                                                                                stepAnswers[stepNum] = {}
                                                                }
                                                                const answerStr = String(value).trim()
                                                                if (answerStr) {
                                                                                stepAnswers[stepNum][answerStr] = (stepAnswers[stepNum][answerStr] || 0) + 1
                                                                }
                                                  }
                                      }
                            }
            }

      // Builder runs use another schema. Do not mix them or show legacy misaligned/free-text answers.
      const runs: unknown[] = []
      const nodeAnswers: Record<string, Record<string, number>> = {}

      // Build the result - per step breakdown with top answers
      const stepBreakdowns = Object.entries(stepAnswers)
            .map(([stepStr, answers]) => {
                      const step = parseInt(stepStr)
                      const total = Object.values(answers).reduce((a, b) => a + b, 0)
                      const sortedAnswers = Object.entries(answers)
                        .sort(([, a], [, b]) => b - a)
                        .slice(0, 10)
                        .map(([answer, count]) => ({
                                      answer,
                                      count,
                                      percentage: total > 0 ? parseFloat(((count / total) * 100).toFixed(1)) : 0,
                        }))
                      return {
                                  step,
                                  label: step === 11 ? "Faixa etária" : STEP_LABELS[step] || `Pergunta ${step}`,
                                  totalResponses: total,
                                  answers: sortedAnswers,
                      }
            })
            .sort((a, b) => a.step - b.step)

      // Avatar summary: most common profile
      const avatarSummary = buildAvatarSummary(stepAnswers)

      return NextResponse.json({
              totalSessions,
              ...(legacy?{}:{weekdayBreakdown:quizWeekdayBreakdown(sessions)}),
              totalRuns: runs.length,
              stepBreakdowns,
              nodeBreakdowns: Object.entries(nodeAnswers).map(([nodeId, answers]) => {
                        const total = Object.values(answers).reduce((a, b) => a + b, 0)
                        return {
                                    nodeId,
                                    totalResponses: total,
                                    answers: Object.entries(answers)
                                      .sort(([, a], [, b]) => b - a)
                                      .slice(0, 10)
                                      .map(([answer, count]) => ({
                                                      answer,
                                                      count,
                                                      percentage: total > 0 ? parseFloat(((count / total) * 100).toFixed(1)) : 0,
                                      })),
                        }
              }),
              avatarSummary,
              daysAgo,
              timestamp: new Date().toISOString(),
      })
    } catch (error: any) {
          console.error("[v0] QUIZ_RESPONSES - Erro:", error?.message)
          return NextResponse.json({ error: "Erro ao calcular respostas do quiz" }, { status: 500 })
    }
}

function buildAvatarSummary(stepAnswers: Record<number, Record<string, number>>) {
    const getMostCommon = (step: number): string | null => {
          const answers = stepAnswers[step]
          if (!answers) return null
          return Object.entries(answers).sort(([, a], [, b]) => b - a)[0]?.[0] || null
    }

  return {
                objetivo: getMostCommon(3),
              genero: getMostCommon(1),
              faixaEtaria: getMostCommon(11),
              experiencia: getMostCommon(15),
              diasTreino: getMostCommon(23),
              tempoPorTreino: getMostCommon(22),
              tipoCorporal: getMostCommon(2),
  }
}
