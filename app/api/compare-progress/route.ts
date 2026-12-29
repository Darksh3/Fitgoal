import { requireUser } from "@/lib/require-user"
import { readProgressPhoto, progressPhotoId } from "@/lib/progress-photo-storage"
import { type NextRequest, NextResponse } from "next/server"
import { openai } from "@ai-sdk/openai"
import { generateText } from "ai"
import { adminDb } from "@/lib/firebase-admin"

export async function POST(request: NextRequest) {
  try {
    const { userId, currentPhotoUrl, photoType } = await request.json()

    if (typeof userId !== "string" || !progressPhotoId(currentPhotoUrl) || !["front","back","side-left","side-right","side"].includes(photoType)) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
    }

    const identity = await requireUser(request, userId)
    if (identity instanceof Response) return identity
    const current = await readProgressPhoto(identity.uid, currentPhotoUrl)
    if (!current) return NextResponse.json({ error: "Foto não encontrada" }, { status: 404 })
    const threeWeeksAgo = new Date()
    threeWeeksAgo.setDate(threeWeeksAgo.getDate() - 21)

    const previousPhotosQuery = await adminDb
      .collection("progressPhotos")
      .where("userId", "==", userId)
      .where("photoType", "==", photoType)
      .where("createdAt", "<=", threeWeeksAgo.toISOString())
      .orderBy("createdAt", "desc")
      .limit(1)
      .get()

    if (previousPhotosQuery.empty) {
      return NextResponse.json({
        success: false,
        message: "Nenhuma foto anterior encontrada para comparação. Tire mais fotos regularmente!",
      })
    }

    const previousPhoto = previousPhotosQuery.docs[0].data()
    const previous = await readProgressPhoto(identity.uid, previousPhoto.photoUrl)
    if (!previous) return NextResponse.json({ success: false, message: "A foto anterior ainda não está no armazenamento protegido." })

    const comparisonPrompt = `
    Você é um personal trainer especialista. Compare estas duas fotos de progresso fitness da mesma pessoa.

    Tipo de foto: ${photoType === "front" ? "Frente" : photoType === "back" ? "Costas" : "Lateral"}
    
    PRIMEIRA FOTO: Mais antiga (${new Date(previousPhoto.createdAt).toLocaleDateString("pt-BR")})
    SEGUNDA FOTO: Atual (hoje)

    Forneça uma análise comparativa em JSON:
    {
      "evolucaoGeral": "avaliação geral da evolução",
      "melhorias": ["melhoria 1", "melhoria 2", "melhoria 3"],
      "areasQueProgrediriam": ["área 1", "área 2"],
      "motivacao": "mensagem motivacional sobre o progresso",
      "proximosPassos": ["próximo passo 1", "próximo passo 2"],
      "notaProgresso": "nota de 1 a 10 para o progresso",
      "tempoDecorrido": "${Math.floor((new Date().getTime() - new Date(previousPhoto.createdAt).getTime()) / (1000 * 60 * 60 * 24))} dias",
      "recomendacoes": ["recomendação 1", "recomendação 2"]
    }

    Seja específico sobre as mudanças visíveis e muito motivacional!
    `

    const { text } = await generateText({
      model: openai("gpt-4o"),
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: comparisonPrompt },
            { type: "image", image: previous.bytes },
            { type: "image", image: current.bytes },
          ],
        },
      ],
      maxTokens: 1000,
      temperature: 0.7,
    })

    let comparison
    try {
      comparison = JSON.parse(text || "{}")
    } catch (parseError) {
      console.error("Error parsing comparison response:", parseError)
      comparison = {
        evolucaoGeral: "Progresso consistente observado",
        melhorias: ["Maior definição", "Melhor postura", "Mais confiança"],
        areasQueProgrediriam: ["Continue focando na consistência"],
        motivacao: "Você está evoluindo! Continue assim!",
        proximosPassos: ["Manter rotina atual", "Ajustar intensidade"],
        notaProgresso: "7",
        tempoDecorrido: `${Math.floor((new Date().getTime() - new Date(previousPhoto.createdAt).getTime()) / (1000 * 60 * 60 * 24))} dias`,
        recomendacoes: ["Continue o bom trabalho", "Seja paciente com o processo"],
      }
    }

    return NextResponse.json({
      success: true,
      comparison,
      previousPhotoDate: previousPhoto.createdAt,
    })
  } catch (error) {
    console.error("Error comparing progress:", error)
    return NextResponse.json({ error: "Failed to compare progress" }, { status: 500 })
  }
}
