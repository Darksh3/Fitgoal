import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { adminDietEditor } from "@/lib/admin-plan-edit"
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
    const valid=(plan:any)=>Array.isArray(plan?.meals)&&plan.meals.length>0
    let diet=[user.dietPlan,user.plans?.dietPlan].find(valid)
    let source=diet?"user":null
    if(!diet){
      // Same-UID lead fallback matches the customer diet screen.
      const lead=(await adminDb.collection("leads").doc(id).get()).data()||{}
      diet=[lead.dietPlan,lead.plans?.dietPlan].find(valid)
      if(diet)source="lead"
    }
    const adjustment=user.manualDietAdjustments
    return NextResponse.json({ diet:diet||null,source,
      adjustments:{addedFoods:Array.isArray(adjustment?.addedFoods)?adjustment.addedFoods:[],removedFoods:Array.isArray(adjustment?.removedFoods)?adjustment.removedFoods:[]},
      editor:source==="user"?adminDietEditor(user):{editable:false,reason:"Gere e sincronize a dieta na conta antes de editar."},
      needsReview:user.finalResults?.valuesMatch===false||user.finalResults?.macrosMatch===false,
    },{headers:{"Cache-Control":"private, no-store"}})
  }catch{return NextResponse.json({error:"Não foi possível consultar a dieta"},{status:500})}
}
export async function POST(request:Request){return saveAdminPlan(request,"dietPlan")}
