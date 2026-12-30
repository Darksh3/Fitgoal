import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { limitParam, isoDate } from "@/lib/admin-metrics"
import { planNutrition } from "@/lib/client-plan-view"

export async function GET(request:Request){
  if(!(await isAdminRequest()))return NextResponse.json({error:"Não autorizado"},{status:401})
  if(!adminDb)return NextResponse.json({error:"Banco indisponível"},{status:503})
  try{
    const params=new URL(request.url).searchParams
    const id=params.get("userId")
    if(id!==null&&(!id||id.length>128||id.includes("/")))return NextResponse.json({error:"Identificador inválido"},{status:400})
    const limit=limitParam(params.get("limit"),500)
    const collection=adminDb.collection("users")
    const docs=id?[await collection.doc(id).get()]:(await collection.limit(limit+1).get()).docs
    const plans:any[]=[]
    for(const doc of docs.slice(0,limit)){
      if(!doc.exists)continue
      const user=doc.data()||{}
      for(const type of ["diet","workout"] as const){
        const key=type==="diet"?"dietPlan":"workoutPlan"
        const list=type==="diet"?"meals":"days"
        const plan=[user[key],user.plans?.[key]].find(p=>Array.isArray(p?.[list])&&p[list].length>0)
        if(!plan)continue
        const review=["good","bad","review"].includes(plan.adminStatus)?plan.adminStatus:null
        const changes=user.manualDietAdjustments
        const totals=type==="diet"?planNutrition(plan,{addedFoods:Array.isArray(changes?.addedFoods)?changes.addedFoods:[],removedFoods:Array.isArray(changes?.removedFoods)?changes.removedFoods:[]}):null
        plans.push({
          id:doc.id+"-"+key,userId:doc.id,userName:typeof user.name==="string"?user.name:null,userEmail:typeof user.email==="string"?user.email:null,type,
          createdAt:isoDate(plan.createdAt??plan.generatedAt),updatedAt:isoDate(plan.updatedAt),adminStatus:review,
          adminNotes:typeof plan.adminNotes==="string"?plan.adminNotes:null,
          ...(type==="diet"?{calorias:totals?.calories??null,macros:{proteina:totals?.protein??null,carboidratos:totals?.carbs??null,gordura:totals?.fats??null}}:{weekDays:plan.days.length}),
        })
      }
    }
    plans.sort((a,b)=>(b.createdAt||"").localeCompare(a.createdAt||"")||a.id.localeCompare(b.id))
    return NextResponse.json({plans:plans.slice(0,limit),partial:docs.length>limit||plans.length>limit,total:plans.length,timestamp:new Date().toISOString()},{headers:{"Cache-Control":"private, no-store"}})
  }catch{return NextResponse.json({error:"Não foi possível consultar planos"},{status:500})}
}
