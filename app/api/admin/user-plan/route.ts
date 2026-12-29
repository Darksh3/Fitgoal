import { NextResponse } from "next/server"
import { adminDb, admin } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { expirationDate, accessStatus, isoDate } from "@/lib/admin-metrics"

const validId=(value: unknown): value is string => typeof value==="string" && value.length>0 && value.length<=128 && !value.includes("/")
export async function GET(request: Request) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  if (!adminDb) return NextResponse.json({error:"Banco indisponível"},{status:503})
  const userId = new URL(request.url).searchParams.get("userId")
  if (!validId(userId)) return NextResponse.json({ error:"Identificador inválido" },{status:400})
  try {
    const snap = await adminDb.collection("users").doc(userId).get()
    if (!snap.exists) return NextResponse.json({error:"Usuário não encontrado"},{status:404})
    const data=snap.data()!
    return NextResponse.json({ subscription:data.planName||data.plan||data.planType||data.subscription||null, expirationDate:expirationDate(data), accessStatus:accessStatus(data,Date.now()), blocked:data.blocked===true||data.isBlocked===true })
  } catch { return NextResponse.json({error:"Erro ao carregar plano"},{status:500}) }
}
export async function POST(request: Request) {
  if (!(await isAdminRequest())) return NextResponse.json({error:"Não autorizado"},{status:401})
  if (!adminDb) return NextResponse.json({error:"Banco indisponível"},{status:503})
  try {
    const {userId,action,daysToAdd,newExpirationDate}=await request.json()
    if (!validId(userId)) return NextResponse.json({error:"Identificador inválido"},{status:400})
    if (action==="add-days"&&(!Number.isInteger(daysToAdd)||daysToAdd<1||daysToAdd>365)) return NextResponse.json({error:"Informe de 1 a 365 dias"},{status:400})
    if (!["add-days","set-expiration"].includes(action)) return NextResponse.json({error:"Ação inválida"},{status:400})
    const ref=adminDb.collection("users").doc(userId)
    const result=await adminDb.runTransaction(async tx=>{
      const snap=await tx.get(ref)
      if (!snap.exists) return {error:"Usuário não encontrado",status:404}
      const existing=snap.data()!
      const previous=expirationDate(existing)
      // Extending a plan is not the same as granting a new paid entitlement.
      if (!previous || existing.subscriptionStatus!=="active") return {error:"Não há plano ativo/expirado elegível para extensão.",status:409}
      let next: string | null
      if (action==="add-days") next=new Date(Math.max(Date.now(),Date.parse(previous))+daysToAdd*86400000).toISOString()
      else next=isoDate(newExpirationDate)
      if (!next || Date.parse(next)>Date.now()+366*86400000+Math.max(0,Date.parse(previous)-Date.now())) return {error:"Data inválida",status:400}
      tx.update(ref,{expirationDate:next,subscriptionExpiresAt:admin.firestore.Timestamp.fromDate(new Date(next))})
      return {success:true,newExpirationDate:next,status:200}
    })
    const {status,...body}=result
    return NextResponse.json(body,{status})
  } catch { return NextResponse.json({error:"Erro ao atualizar plano"},{status:500}) }
}
