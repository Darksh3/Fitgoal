import { NextResponse } from "next/server"
import { adminDb, auth, admin } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { Resend } from "resend"
import { randomBytes } from "node:crypto"
import { generatePlansForAuthorizedUser } from "@/lib/server-plan-generation"

export const maxDuration = 120


const resend = new Resend(process.env.RESEND_API_KEY)

async function getUserByEmailSafe(email: string) {
        try {
                  return await auth.getUserByEmail(email)
        } catch {
                  return null
        }
}

async function getUserByUidSafe(uid: string) {
        try {
                  return await auth.getUser(uid)
        } catch {
                  return null
        }
}

async function getFirestoreUserByEmail(email: string) {
        const usersSnap = await adminDb.collection("users").where("email", "==", email).limit(1).get()
        if (usersSnap.empty) {
                  return null
        }
        const doc = usersSnap.docs[0]
        return { id: doc.id, data: doc.data() }
}

export async function POST(request: Request) {
        const isAdmin = await isAdminRequest()
        if (!isAdmin) {
                  return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
        }

  try {
            const { email, action, userId: userIdParam, userName: userNameParam, days } = await request.json()

          if (!email) {
                      return NextResponse.json({ error: "Email é obrigatório" }, { status: 400 })
          }

          const trialDays = Number.isInteger(Number(days)) && Number(days) > 0 ? Number(days) : 15
            const cleanEmail = email.toLowerCase().trim()

          // ── Envio de email de acesso (ação separada) ──────────────────────────────
          if (action === "send-email") {
                      if (!userIdParam) {
                                    return NextResponse.json({ error: "userId é obrigatório para envio de email" }, { status: 400 })
                      }

              const appUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || ""
                      const loginUrl = `${appUrl}/auth`

              const userDoc = await adminDb.collection("users").doc(userIdParam).get()
                      const userData = userDoc.data()
                      const expirationDate = userData?.expirationDate
                        ? new Date(userData.expirationDate).toLocaleDateString("pt-BR")
                                    : null
                      const displayName = userNameParam || userData?.name || null

              const emailHtml = `
                      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #0f172a; color: #ffffff; padding: 40px; border-radius: 12px;">
                                <div style="text-align: center; margin-bottom: 32px;">
                                            <h1 style="color: #84cc16; font-size: 28px; margin: 0;">FitGoal</h1>
                                                        <p style="color: #94a3b8; margin: 8px 0 0;">Plano de Dieta e Treino 100% Personalizado</p>
                                                                  </div>
                                                                            <h2 style="color: #ffffff; font-size: 22px;">Olá${displayName ? ", " + displayName : ""}! 👋</h2>
                                                                                      <p style="color: #cbd5e1; line-height: 1.6;">
                                                                                                  Seu acesso de <strong style="color: #84cc16;">trial de 15 dias</strong> ao FitGoal foi ativado com sucesso!
                                                                                                              ${expirationDate ? `Você tem acesso completo ao plano até <strong style="color: #84cc16;">${expirationDate}</strong>.` : ""}
                                                                                                                        </p>
                                                                                                                                  <div style="background-color: #1e293b; border-radius: 8px; padding: 20px; margin: 24px 0;">
                                                                                                                                              <p style="color: #94a3b8; margin: 0 0 8px; font-size: 14px; text-transform: uppercase; letter-spacing: 1px;">Seus dados de acesso</p>
                                                                                                                                                          <p style="margin: 4px 0; color: #cbd5e1;"><strong>Email:</strong> ${cleanEmail}</p>
                                                                                                                                                                      <p style="margin: 4px 0; color: #cbd5e1;">Use sua senha pessoal. Caso ainda não tenha uma, use “Esqueceu a senha?” na tela de login para cadastrá-la.</p>
                                                                                                                                                                                </div>
                                                                                                                                                                                          <p style="color: #94a3b8; font-size: 14px;">Não enviamos senhas por email.</p>
                                                                                                                                                                                                    <div style="text-align: center; margin: 32px 0;">
                                                                                                                                                                                                                <a href="${loginUrl}" style="background-color: #84cc16; color: #000000; padding: 14px 32px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: bold; font-size: 16px;">
                                                                                                                                                                                                                              Acessar Minha Conta
                                                                                                                                                                                                                                          </a>
                                                                                                                                                                                                                                                    </div>
                                                                                                                                                                                                                                                              <hr style="border: none; border-top: 1px solid #1e293b; margin: 32px 0;" />
                                                                                                                                                                                                                                                                        <p style="color: #64748b; font-size: 13px; text-align: center;">
                                                                                                                                                                                                                                                                                    Equipe FitGoal · <a href="mailto:suporte@fitgoal.com.br" style="color: #84cc16;">suporte@fitgoal.com.br</a>
                                                                                                                                                                                                                                                                                              </p>
                                                                                                                                                                                                                                                                                                      </div>
                                                                                                                                                                                                                                                                                                            `

              const emailRes = await resend.emails.send({
                            from: "FitGoal <noreply@fitgoal.com.br>",
                            replyTo: "suporte@fitgoal.com.br",
                            to: cleanEmail,
                            subject: "Seu acesso trial ao FitGoal está pronto! 🎉",
                            html: emailHtml,
              })

              if (emailRes.error) {
                            return NextResponse.json({ error: emailRes.error.message || "Erro ao enviar email" }, { status: 500 })
              }

              return NextResponse.json({ success: true, emailId: emailRes.data?.id })
          }

          // ── Buscar lead pelo email ─────────────────────────────────────────────────
          const leadsSnap = await adminDb
              .collection("leads")
              .where("email", "==", cleanEmail)
              .limit(1)
              .get()

          const leadDoc = leadsSnap.empty ? null : leadsSnap.docs[0]
            const leadId = leadDoc?.id || null
            const leadData = leadDoc?.data() || {}

                      const existingUser = await getFirestoreUserByEmail(cleanEmail)
            const existingUserId = existingUser?.id || null

          const subscriptionExpiresAt = existingUser?.data?.subscriptionExpiresAt
            const existingUserExpirationDate = subscriptionExpiresAt?.toDate
              ? subscriptionExpiresAt.toDate().toISOString()
                        : subscriptionExpiresAt || existingUser?.data?.expirationDate || null

          if (action === "lookup") {
                      if (leadDoc) {
                                    return NextResponse.json({
                                                    found: true,
                                                    leadId,
                                                    userId: existingUserId,
                                                    email: leadData.email || cleanEmail,
                                                    name: leadData.name || leadData.firstName || null,
                                                    quizData: {
                                                                      goal: leadData.goal,
                                                                      weight: leadData.weight,
                                                                      height: leadData.height,
                                                                      age: leadData.age,
                                                                      gender: leadData.gender,
                                                                      activityLevel: leadData.activityLevel,
                                                                      workoutTime: leadData.workoutTime,
                                                                      workoutDays: leadData.workoutDays,
                                                                      workoutLocation: leadData.workoutLocation,
                                                                      dietaryRestrictions: leadData.dietaryRestrictions,
                                                                      targetWeight: leadData.targetWeight,
                                                                      fitnessLevel: leadData.fitnessLevel,
                                                    },
                                                    hasPaid: leadData.hasPaid || false,
                                                    hasTrialActivated: leadData.hasTrialActivated || false,
                                                    expirationDate: existingUserExpirationDate,
                                    })
                      } else {
                                    return NextResponse.json({
                                                    found: false,
                                                    leadId: null,
                                                    userId: existingUserId,
                                                    email: cleanEmail,
                                                    name: null,
                                                    quizData: {},
                                                    hasPaid: false,
                                                    hasTrialActivated: false,
                                                    expirationDate: existingUserExpirationDate,
                                    })
                      }
          }

          if (action !== "activate" && action !== "extend") {
                      return NextResponse.json({ error: "Ação inválida" }, { status: 400 })
          }

          const trialExpirationDate = new Date()
            trialExpirationDate.setDate(trialExpirationDate.getDate() + trialDays)

          const newPrivatePassword = randomBytes(32).toString("base64url")

          // Buscar usuário no Firebase Auth pelo email
          let firebaseUser = await getUserByEmailSafe(cleanEmail)

          // Se não encontrou no Auth, tentar pelo UID do lead
          if (!firebaseUser && leadId) {
                      firebaseUser = await getUserByUidSafe(leadId)
          }

          // Se ainda não encontrou, buscar no Firestore users pelo email para pegar o UID
          if (!firebaseUser) {
                      const usersSnap = await adminDb
                        .collection("users")
                        .where("email", "==", cleanEmail)
                        .limit(1)
                        .get()

              if (!usersSnap.empty) {
                            const existingUid = usersSnap.docs[0].id
                            firebaseUser = await getUserByUidSafe(existingUid)

                        // Se o documento existe no Firestore mas não no Auth, criar no Auth com esse UID
                        if (!firebaseUser) {
                                        const existingData = usersSnap.docs[0].data()
                                        const createParams: any = {
                                                          uid: existingUid,
                                                          email: cleanEmail,
                                                          password: newPrivatePassword,
                                                          displayName: existingData.name || leadData.name || cleanEmail.split("@")[0],
                                                          emailVerified: false,
                                        }
                                        const newUser = await auth.createUser(createParams)
                                        firebaseUser = newUser
                        }
              }
          }

          let userId: string
            let isNewUser = false

          if (firebaseUser) {
                      userId = firebaseUser.uid
                      isNewUser = false
                      if (firebaseUser.email && firebaseUser.email.toLowerCase() !== cleanEmail) {
                        return NextResponse.json({ error: "O UID está vinculado a outro email." }, { status: 409 })
                      }
                      if (existingUserId && existingUserId !== userId) {
                        return NextResponse.json({ error: "Dados antigos com UID divergente. Revise a vinculação antes de ativar." }, { status: 409 })
                      }
                      if (!firebaseUser.email) {
                        await auth.updateUser(userId, { email: cleanEmail, password: newPrivatePassword, emailVerified: false })
                      }
          } else {
                      // Criar usuário novo do zero
              const createParams: any = {
                            email: cleanEmail,
                            password: newPrivatePassword,
                            displayName: leadData.name || leadData.firstName || cleanEmail.split("@")[0],
                            emailVerified: false,
              }
                      if (leadId) {
                                    createParams.uid = leadId
                      }
                      const newUser = await auth.createUser(createParams)
                      userId = newUser.uid
                      isNewUser = true
          }

          const userName = leadData.name || leadData.firstName || null

          // FIX: usar o docId correto — se já existe documento no Firestore com outro UID,
          // atualizar ESSE documento para evitar duplicidade e garantir que o usuário
          // ao fazer login carregue os dados corretos.
          if (existingUserId && existingUserId !== userId) {
                        return NextResponse.json({ error: "Dados antigos com UID divergente. Revise a vinculação antes de ativar." }, { status: 409 })
                      }
                      const firestoreDocId = userId

          // Se for apenas extensão de dias e o usuário já existe no Firestore, manter o plano atual.
          if (action === "extend" && existingUserId) {
                      const existingUserDoc = await adminDb.collection("users").doc(existingUserId).get()
                      const currentExpiration = existingUserDoc.data()?.expirationDate
                      const baseExpiration = currentExpiration ? new Date(currentExpiration) : new Date()
                      const extendedDate = new Date(baseExpiration)
                      extendedDate.setDate(extendedDate.getDate() + trialDays)

              await adminDb.collection("users").doc(existingUserId).update({
                            expirationDate: extendedDate.toISOString(),
                            subscriptionExpiresAt: admin.firestore.Timestamp.fromDate(extendedDate),
                            subscriptionStatus: "active",
              })

              if (leadId && !leadData.hasPaid) {
                            await adminDb.collection("leads").doc(leadId).update({
                                            hasTrialActivated: true,
                                            trialActivatedAt: new Date().toISOString(),
                                            linkedUserId: existingUserId,
                            })
              }

              return NextResponse.json({
                            success: true,
                            userId: existingUserId,
                            email: cleanEmail,
                            name: userName,
                            isNewUser: false,
                            tempPassword: null,
                            expirationDate: extendedDate.toISOString(),
                            plansGenerated: true,
                            plansError: null,
              })
          }

          await adminDb.collection("users").doc(firestoreDocId).set(
                {
                              uid: userId,
                              email: cleanEmail,
                              name: userName,
                              subscriptionStatus: "active",
                              plan: "trial",
                              expirationDate: trialExpirationDate.toISOString(),
                              subscriptionExpiresAt: admin.firestore.Timestamp.fromDate(trialExpirationDate),
                              hasPaid: false,
                              trialActivatedBy: "admin",
                              trialActivatedAt: new Date().toISOString(),
                              leadId: leadId,
                              goal: leadData.goal || null,
                              weight: leadData.weight || null,
                              height: leadData.height || null,
                              age: leadData.age || null,
                              gender: leadData.gender || null,
                              activityLevel: leadData.activityLevel || null,
                              workoutTime: leadData.workoutTime || null,
                              workoutDays: leadData.workoutDays || null,
                              workoutLocation: leadData.workoutLocation || null,
                              dietaryRestrictions: leadData.dietaryRestrictions || null,
                              targetWeight: leadData.targetWeight || null,
                              fitnessLevel: leadData.fitnessLevel || null,
                },
                { merge: true }
                    )

          if (leadId) {
                      await adminDb.collection("leads").doc(leadId).update({
                                    hasTrialActivated: true,
                                    trialActivatedAt: new Date().toISOString(),
                                    linkedUserId: firestoreDocId,
                      })
          }

          let plansGenerated = false
          let plansError: string | null = null
          const controller = new AbortController()
          const abort = () => controller.abort()
          request.signal.addEventListener("abort", abort, { once: true })
          const timeoutId = setTimeout(abort, 90_000)
          try {
            if (request.signal.aborted) abort()
            const plansRes = await generatePlansForAuthorizedUser(firestoreDocId, controller.signal)
            const data = await plansRes.json().catch(() => null)
            plansGenerated = data?.plansReady === true
            if (!plansGenerated) plansError = "Assinatura ativa; geração dos planos ainda não concluída."
          } catch {
            plansError = "Não foi possível concluir a geração dos planos."
          } finally {
            clearTimeout(timeoutId)
            request.signal.removeEventListener("abort", abort)
          }

          return NextResponse.json({
                      success: true,
                      userId: firestoreDocId,
                      email: cleanEmail,
                      name: userName,
                      isNewUser,
                      tempPassword: null,
                      expirationDate: trialExpirationDate.toISOString(),
                      plansGenerated,
                      plansError,
          })
  } catch (error: any) {
            console.error("[admin] Error activating trial:", error)
            return NextResponse.json(
                  { error: "Erro interno ao ativar trial" },
                  { status: 500 }
                      )
  }
}

