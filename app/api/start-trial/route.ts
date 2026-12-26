
import { NextRequest, NextResponse } from "next/server"
import { adminDb, auth, admin } from "@/lib/firebaseAdmin"
import { Resend } from "resend"
export const maxDuration = 150

const TRIAL_DAYS = 7
const DEFAULT_PASSWORD = "Fitgo4l"
const resend = new Resend(process.env.RESEND_API_KEY)

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, name, phone, uid } = body

    // ==========================================
    // 1. VALIDAR DADOS RECEBIDOS
    // ==========================================

    if (!email || typeof email !== "string") {
      return NextResponse.json(
        { error: "Email é obrigatório" },
        { status: 400 }
      )
    }

    if (uid !== undefined && (typeof uid !== "string" || !uid.trim())) {
      return NextResponse.json(
        { error: "UID inválido" },
        { status: 400 }
      )
    }

    const cleanEmail = email.toLowerCase().trim()

    const displayName =
      typeof name === "string" && name.trim()
        ? name.trim()
        : cleanEmail.split("@")[0]

    const cleanPhone =
      typeof phone === "string"
        ? phone.replace(/\D/g, "")
        : ""

    // ==========================================
    // 2. VERIFICAR SE O LEAD JÁ UTILIZOU O TRIAL
    // ==========================================

    const leadsSnap = await adminDb
      .collection("leads")
      .where("email", "==", cleanEmail)
      .limit(1)
      .get()

    const leadDoc = leadsSnap.empty ? null : leadsSnap.docs[0]
    const leadData = leadDoc?.data() || {}

    const leadId = leadDoc?.id || uid || null

    if (leadData.hasTrialActivated) {
      return NextResponse.json(
        { error: "Você já utilizou seu trial gratuito." },
        { status: 409 }
      )
    }

    // ==========================================
    // 3. LOCALIZAR USUÁRIO NO FIREBASE AUTH
    // ==========================================

    let firebaseUser: any = null
    let emailUser: any = null

    // PRIMEIRO: procurar pelo UID criado no quiz.

    if (uid) {
      try {
        firebaseUser = await auth.getUser(uid)

        console.log(
          "[TRIAL] Usuário encontrado pelo UID do quiz:",
          firebaseUser.uid
        )
      } catch (error: any) {
        if (error.code !== "auth/user-not-found") {
          throw error
        }

        console.log(
          "[TRIAL] UID não encontrado no Authentication."
        )
      }
    }

    // SEGUNDO: procurar pelo email.

    try {
      emailUser = await auth.getUserByEmail(cleanEmail)
    } catch (error: any) {
      if (error.code !== "auth/user-not-found") {
        throw error
      }
    }

    // ==========================================
    // 4. VERIFICAR DOCUMENTOS EXISTENTES
    // ==========================================

    const usersSnap = await adminDb
      .collection("users")
      .where("email", "==", cleanEmail)
      .limit(1)
      .get()

    const existingUserDoc = usersSnap.empty
      ? null
      : usersSnap.docs[0]

    const existingUserData = existingUserDoc?.data() || {}

    // ==========================================
    // 5. DEFINIR O USUÁRIO CORRETO
    // ==========================================

    let userId: string
    let isNewUser = false

    if (firebaseUser) {
      // O UID do quiz já existe.
      // Preservar obrigatoriamente esse UID.

      if (emailUser && emailUser.uid !== firebaseUser.uid) {
        return NextResponse.json(
          {
            error:
              "Este email já está vinculado a outra conta. Entre em contato com o suporte.",
          },
          { status: 409 }
        )
      }

      if (
        existingUserData.uid &&
        existingUserData.uid !== firebaseUser.uid
      ) {
        return NextResponse.json(
          {
            error:
              "Os dados deste email estão vinculados a outra conta. Entre em contato com o suporte.",
          },
          { status: 409 }
        )
      }

      userId = firebaseUser.uid

      console.log(
        "[TRIAL] Reutilizando UID original do quiz:",
        userId
      )

    } else if (emailUser) {
      // Já existe uma conta com esse email.

      if (
        uid &&
        emailUser.uid !== uid
      ) {
        return NextResponse.json(
          {
            error:
              "O UID informado não corresponde à conta deste email.",
          },
          { status: 409 }
        )
      }

      if (
        existingUserData.uid &&
        existingUserData.uid !== emailUser.uid
      ) {
        return NextResponse.json(
          {
            error:
              "Os dados deste email estão vinculados a outra conta. Entre em contato com o suporte.",
          },
          { status: 409 }
        )
      }

      userId = emailUser.uid

      console.log(
        "[TRIAL] Reutilizando conta existente pelo email:",
        userId
      )

    } else {
      // Nenhuma conta encontrada.
      // Criar uma nova conta somente neste caso.

      if (uid) {
        return NextResponse.json(
          {
            error:
              "Não foi possível localizar o usuário criado no quiz. Atualize a página e tente novamente.",
          },
          { status: 409 }
        )
      }

      const newUser = await auth.createUser({
        email: cleanEmail,
        password: DEFAULT_PASSWORD,
        displayName,
        emailVerified: false,
      })

      userId = newUser.uid
      isNewUser = true

      console.log(
        "[TRIAL] Nova conta criada:",
        userId
      )
    }

    // ==========================================
    // 6. ATUALIZAR FIREBASE AUTHENTICATION
    // ==========================================

    if (!isNewUser) {
      const updateParams: {
        email: string
        password: string
        displayName: string
      } = {
        email: cleanEmail,
        password: DEFAULT_PASSWORD,
        displayName,
      }

      await auth.updateUser(userId, updateParams)

      console.log(
        "[TRIAL] Dados de Authentication atualizados:",
        userId
      )
    }

    // ==========================================
    // 7. DEFINIR VALIDADE DO TRIAL
    // ==========================================

    const trialExpiresAt = new Date()

    trialExpiresAt.setDate(
      trialExpiresAt.getDate() + TRIAL_DAYS
    )

    const now = new Date()

    // ==========================================
    // 8. SALVAR USUÁRIO NO FIRESTORE
    // ==========================================

    // IMPORTANTE:
    // Preservar a identificação original do documento.
    // Se já existir um documento pelo email,
    // continuar utilizando o mesmo ID.

    const firestoreDocId = existingUserDoc?.id || userId

    const userData: Record<string, any> = {
      uid: userId,
      email: cleanEmail,
      name: displayName,

      subscriptionStatus: "active",
      plan: "trial",

      expirationDate: trialExpiresAt.toISOString(),

      subscriptionExpiresAt:
        admin.firestore.Timestamp.fromDate(trialExpiresAt),

      hasPaid: false,

      trialActivatedBy: "self",
      trialActivatedAt: now.toISOString(),

      leadId: leadId,
    }

    // Não sobrescrever telefone existente se não houver
    // um novo telefone enviado pela página.

    if (cleanPhone) {
      userData.phone = cleanPhone
    }

    await adminDb
      .collection("users")
      .doc(firestoreDocId)
      .set(userData, { merge: true })

    console.log(
      "[TRIAL] Usuário salvo no Firestore:",
      firestoreDocId
    )

    // ==========================================
    // 9. MARCAR LEAD COMO TRIAL ATIVADO
    // ==========================================

    if (leadId) {
      await adminDb
        .collection("leads")
        .doc(leadId)
        .set(
          {
            hasTrialActivated: true,
            trialActivatedAt: now.toISOString(),
            linkedUserId: firestoreDocId,
          },
          { merge: true }
        )
    }

    // ==========================================
    // 10. GERAR PLANOS AUTOMATICAMENTE
    // ==========================================
    
    const appUrl =
      process.env.APP_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      ""
    
    let plansReady = false
    let plansStatus: { diet: string; workout: string } = { diet: "unknown", workout: "unknown" }
    if (appUrl) {
      const controller = new AbortController()
      const generationStartedAt = Date.now()
    
      // Permitir tempo suficiente para a geração dos planos
      const timeout = setTimeout(() => {
        controller.abort()
      }, 105000)
    
      try {
        console.log("[TRIAL] Iniciando geração automática de planos.")
    
        const response = await fetch(
          `${appUrl}/api/generate-plans-on-demand`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              userId: firestoreDocId,
            }),
            signal: controller.signal,
          }
        )
    
        const result = await response.json().catch(() => null)
        plansReady = response.ok && result?.success === true && result?.plansReady === true
        if (result?.plansStatus) {
          plansStatus = {
            diet: String(result.plansStatus.diet || "unknown"),
            workout: String(result.plansStatus.workout || "unknown"),
          }
        }

        if (!plansReady) {
          console.warn("[TRIAL] Trial ativo, geração dos planos não concluída:", response.status, plansStatus)
        } else {
          console.log("[TRIAL] Geração dos dois planos confirmada.")
        }
      } catch (err) {
        if (controller.signal.aborted) {
          console.error(
            "[TRIAL] Tempo limite de geração dos planos atingido."
          )
        } else {
          console.error(
            "[TRIAL] Erro ao gerar planos:",
            err
          )
        }
      } finally {
        clearTimeout(timeout)
    
        console.log(
          "[TRIAL] Tempo de espera pela geração:",
          `${((Date.now() - generationStartedAt) / 1000).toFixed(1)} segundos`
        )
      }
    }
    if (!appUrl) console.warn("[TRIAL] APP_URL ausente; geração não iniciada.")

    // ==========================================
    // 11. ENVIAR EMAIL DE BOAS-VINDAS
    // ==========================================

    const loginUrl = `${appUrl}/auth`

    const expirationFormatted =
      trialExpiresAt.toLocaleDateString("pt-BR")

    await resend.emails.send({
      from: "FitGoal <noreply@fitgoal.com.br>",
      replyTo: "suporte@fitgoal.com.br",
      to: cleanEmail,
      subject: plansReady ? "Seu trial gratuito de 7 dias está pronto! 🎉" : "Seu trial gratuito de 7 dias foi ativado",

      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #0f172a; color: #ffffff; padding: 40px; border-radius: 12px;">

          <div style="text-align: center; margin-bottom: 32px;">
            <h1 style="color: #84cc16; font-size: 28px; margin: 0;">FitGoal</h1>
            <p style="color: #94a3b8; margin: 8px 0 0;">
              Plano de Dieta e Treino 100% Personalizado
            </p>
          </div>

          <h2 style="color: #ffffff; font-size: 22px;">
            Olá, ${displayName}! 👋
          </h2>

          <p style="color: #cbd5e1; line-height: 1.6;">
            Seu <strong style="color: #84cc16;">
              trial gratuito de 7 dias
            </strong> foi ativado com sucesso!
            ${plansReady ? "Seus planos estão disponíveis." : "A geração dos planos não foi concluída. Acesse sua conta para verificar os planos disponíveis e tentar gerar novamente os que faltam."}
            Seu trial é válido até
            <strong style="color: #84cc16;">
              ${expirationFormatted}
            </strong>.
          </p>

          <div style="background-color: #1e293b; border-radius: 8px; padding: 20px; margin: 24px 0;">

            <p style="color: #94a3b8; margin: 0 0 8px; font-size: 14px; text-transform: uppercase; letter-spacing: 1px;">
              Seus dados de acesso
            </p>

            <p style="margin: 4px 0; color: #cbd5e1;">
              <strong>Email:</strong> ${cleanEmail}
            </p>

            <p style="margin: 4px 0; color: #cbd5e1;">
              <strong>Senha temporária:</strong>
              <code style="background-color: #0f172a; padding: 2px 8px; border-radius: 4px; color: #84cc16;">
                ${DEFAULT_PASSWORD}
              </code>
            </p>

          </div>

          <p style="color: #94a3b8; font-size: 14px;">
            Recomendamos que você altere sua senha após o primeiro acesso.
          </p>

          <div style="text-align: center; margin: 32px 0;">
            <a href="${loginUrl}" style="background-color: #84cc16; color: #000000; padding: 14px 32px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: bold; font-size: 16px;">
              Acessar Minha Conta Agora
            </a>
          </div>

          <hr style="border: none; border-top: 1px solid #1e293b; margin: 32px 0;" />

          <p style="color: #64748b; font-size: 13px; text-align: center;">
            Equipe FitGoal ·
            <a href="mailto:suporte@fitgoal.com.br" style="color: #84cc16;">
              suporte@fitgoal.com.br
            </a>
          </p>

        </div>
      `,
    }).catch((err) => {
      console.error(
        "[TRIAL] Erro ao enviar email:",
        err
      )
    })

    // ==========================================
    // 12. RETORNAR SUCESSO
    // ==========================================

    console.log(
      "[TRIAL] Trial ativado com sucesso:",
      userId
    )

    return NextResponse.json({
      success: true, // Ativação da assinatura, não confirmação de geração dos planos.
      plansReady,
      plansStatus,
      message: plansReady
        ? "Trial ativado e planos gerados."
        : "Trial ativado. Nem todos os planos foram confirmados; acesse a conta para verificar ou tentar novamente.",
      userId: firestoreDocId,
      isNewUser,
      expirationDate: trialExpiresAt.toISOString(),
      tempPassword: DEFAULT_PASSWORD,
    })

  } catch (error: any) {
    console.error("[start-trial] Erro:", error)

    return NextResponse.json(
      {
        error:
          error?.message ||
          "Erro interno ao ativar trial",
      },
      { status: 500 }
    )
  }
}
