import { NextRequest, NextResponse } from "next/server"
import { adminDb, auth } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { accessStatus, expirationDate, isoDate, limitParam, adminPhone, leadRegistrationDate } from "@/lib/admin-metrics"

const validId = (id: unknown): id is string => typeof id === "string" && id.length > 0 && id.length <= 128 && !id.includes("/")
function presentUser(id: string, data: Record<string, any>, lead: Record<string, any> = {}) {
  return {
    id, uid: id, phone:adminPhone(data.phone,data.personalData?.phone,data.quizData?.phone,lead.phone,lead.quizData?.phone), email: data.email || lead.email || null, name: data.name || lead.name || null,
    subscriptionStatus: data.subscriptionStatus ?? null, accessStatus: accessStatus(data, Date.now()),
    plan: data.planName || data.plan || data.planType || data.subscription || null,
    visitedResults: data.visitedResults ?? lead.visitedResults ?? false,
    visitedCheckout: data.visitedCheckout ?? lead.visitedCheckout ?? false,
    createdAt: isoDate(data.createdAt)??leadRegistrationDate(lead).date??isoDate(data.trialActivatedAt), createdAtEstimated:!isoDate(data.createdAt), expirationDate: expirationDate(data),
    blocked: data.blocked === true || data.isBlocked === true,
  }
}
export async function GET(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  if (!adminDb) return NextResponse.json({ error: "Banco de dados indisponível" }, { status: 503 })
  try {
    const { searchParams } = new URL(request.url)
    const userId = searchParams.get("userId")
    const users = adminDb.collection("users")
    if (userId !== null) {
      if (!validId(userId)) return NextResponse.json({ error: "Identificador inválido" }, { status: 400 })
      const doc = await users.doc(userId).get()
      if (!doc.exists) return NextResponse.json({ users: [], total: 0 })
      const data = doc.data()!
      const leadId = validId(data.leadId) ? data.leadId : userId
      const lead = await adminDb.collection("leads").doc(leadId).get()
      const view=presentUser(doc.id,data,lead.data()||{})
      if((!isoDate(data.createdAt)||!view.phone)&&auth){
        const account=await auth.getUser(userId).catch(()=>null)
        const created=isoDate(account?.metadata.creationTime)
        if(created&&!isoDate(data.createdAt)){view.createdAt=created;view.createdAtEstimated=false}
        if(!view.phone&&account?.phoneNumber)view.phone=adminPhone(account.phoneNumber)
      }
      return NextResponse.json({ users: [view], total: 1 },{headers:{"Cache-Control":"private, no-store"}})
    }
    const limit = limitParam(searchParams.get("limit"), 200)
    const snapshot = await users.limit(limit + 1).get()
    const docs = snapshot.docs.slice(0, limit)
    const leadRefs = [...new Set(docs.map(d => validId(d.data().leadId) ? d.data().leadId : d.id))].map(id => adminDb!.collection("leads").doc(id))
    const leadDocs = leadRefs.length ? await adminDb.getAll(...leadRefs) : []
    const leadMap = new Map(leadDocs.map(d => [d.id, d.data()]))
    const result = docs.map(d => presentUser(d.id, d.data(), leadMap.get(validId(d.data().leadId) ? d.data().leadId : d.id) || {}))
    return NextResponse.json({ users: result, total: result.length, partial: snapshot.size > limit })
  } catch {
    return NextResponse.json({ error: "Erro ao carregar usuários" }, { status: 500 })
  }
}
export async function POST(request: Request) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  if (!adminDb || !auth) return NextResponse.json({ error: "Serviço indisponível" }, { status: 503 })
  try {
    const { userId, action, email, password, blocked } = await request.json()
    if (!validId(userId)) return NextResponse.json({ error: "Identificador inválido" }, { status: 400 })
    const ref = adminDb.collection("users").doc(userId)
    if (!(await ref.get()).exists) return NextResponse.json({ error: "Usuário não encontrado" }, { status: 404 })
    if (action === "update-email" && typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      await auth.updateUser(userId, { email })
      await ref.update({ email })
      return NextResponse.json({ success: true, message: "Email atualizado" })
    }
    if (action === "update-password" && typeof password === "string" && password.length >= 8) {
      await auth.updateUser(userId, { password })
      await auth.revokeRefreshTokens(userId)
      return NextResponse.json({ success: true, message: "Senha atualizada" })
    }
    if (action === "toggle-block" && typeof blocked === "boolean") {
      await auth.updateUser(userId, { disabled: blocked })
      if (blocked) await auth.revokeRefreshTokens(userId)
      await ref.update({ blocked, isBlocked: blocked })
      return NextResponse.json({ success: true, message: blocked ? "Usuário bloqueado" : "Usuário desbloqueado" })
    }
    return NextResponse.json({ error: "Ação ou dados inválidos" }, { status: 400 })
  } catch {
    return NextResponse.json({ error: "Erro ao atualizar usuário" }, { status: 500 })
  }
}
