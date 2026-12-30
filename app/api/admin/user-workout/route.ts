import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"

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
    return NextResponse.json({workout:workout||null},{headers:{"Cache-Control":"private, no-store"}})
  }catch{return NextResponse.json({error:"Não foi possível consultar o treino"},{status:500})}
}
export async function POST(){
  if (!(await isAdminRequest())) return NextResponse.json({error:"Não autorizado"},{status:401})
  return NextResponse.json({error:"Edição administrativa de treinos indisponível até integração ao validador."},{status:405})
}
