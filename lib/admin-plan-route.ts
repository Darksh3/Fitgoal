import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { AdminEditError, adminPlanRevision, editAdminDiet, editAdminWorkout, type PlanKind } from "@/lib/admin-plan-edit"
const headers={"Cache-Control":"private, no-store"}
export async function saveAdminPlan(request:Request,kind:PlanKind){
  if(!(await isAdminRequest()))return NextResponse.json({error:"Não autorizado"},{status:401,headers})
  if(!adminDb)return NextResponse.json({error:"Banco indisponível"},{status:503,headers})
  try{
    const body=await request.json(),{userId,revision,layout}=body??{}
    if(typeof userId!=="string"||!userId||userId.length>128||userId.includes("/")||typeof revision!=="string"||!/^\w{64}$/.test(revision)||!Array.isArray(layout)||JSON.stringify(layout).length>100000)return NextResponse.json({error:"Edição inválida"},{status:400,headers})
    const ref=adminDb.collection("users").doc(userId)
    const auditRef=adminDb.collection("adminPlanEdits").doc()
    const changedAt=new Date().toISOString()
    await adminDb.runTransaction(async tx=>{
      const snap=await tx.get(ref)
      if(!snap.exists)throw new AdminEditError("Usuário não encontrado",404)
      const user=snap.data()??{}
      if(adminPlanRevision(user,kind)!==revision)throw new AdminEditError("O cliente ou outro administrador alterou o plano. Atualize antes de salvar.",409)
      const result=kind==="dietPlan"?editAdminDiet(userId,user,layout):editAdminWorkout(user,layout)
      // Preserve previous state for authorized server-side recovery. The
      // collection is denied to browser clients by the default rules.
      tx.set(auditRef,{userId,kind,changedAt,previousRevision:revision,previousPlan:user[kind]??user.plans?.[kind]??null,
        ...(kind==="dietPlan"?{previousAdjustments:user.manualDietAdjustments??null,previousResults:user.finalResults??null}:{})})
      tx.update(ref,{[kind]:result.plan,["plans."+kind]:result.plan,...result.extra,updatedAt:changedAt,lastAdminPlanEdit:{kind,changedAt,auditId:auditRef.id}})
    })
    return NextResponse.json({success:true},{headers})
  }catch(e){
    if(e instanceof AdminEditError)return NextResponse.json({error:e.message},{status:e.status,headers})
    if(e instanceof SyntaxError)return NextResponse.json({error:"Edição inválida"},{status:400,headers})
    return NextResponse.json({error:"Não foi possível salvar o plano. Nenhuma alteração foi confirmada."},{status:500,headers})
  }
}
