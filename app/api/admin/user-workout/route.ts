import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { adminWorkoutEditor } from "@/lib/admin-plan-edit"
import { saveAdminPlan } from "@/lib/admin-plan-route"

export async function GET(request: Request) {
  if (!(await isAdminRequest())) return NextResponse.json({error:"Não autorizado"},{status:401})
  if (!adminDb) return NextResponse.json({error:"Banco indisponível"},{status:503})
  const id=new URL(request.url).searchParams.get("userId")
  if(!id||id.length>128||id.includes("/"))return NextResponse.json({error:"Identificador inválido"},{status:400})
  try{
    const snap=await adminDb.collection("users").doc(id).get()
    if(!snap.exists)return NextResponse.json({error:"Usuário não encontrado"},{status:404})
    const user=snap.data()||{}
    const workout=[user.workoutPlan,user.plans?.workoutPlan].find(plan=>Array.isArray(plan?.days)&&plan.days.length>0)
    return NextResponse.json({workout:workout||null,editor:adminWorkoutEditor(user)},{headers:{"Cache-Control":"private, no-store"}})
  }catch{return NextResponse.json({error:"Não foi possível consultar o treino"},{status:500})}
}
export async function POST(request:Request){return saveAdminPlan(request,"workoutPlan")}
