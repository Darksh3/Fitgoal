import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { isoDate, isTestRecord, normalizePayment } from "@/lib/admin-metrics"
export const dynamic="force-dynamic"
const headers={"Cache-Control":"private, no-store"}
export async function GET(){
  if(!(await isAdminRequest()))return NextResponse.json({error:"Não autorizado"},{status:401,headers})
  if(!adminDb)return NextResponse.json({error:"Banco indisponível"},{status:503,headers})
  try{
    const newFeedback=adminDb.collection("feedback").where("status","==","new")
    const [count,feedback,leads,trials,payments]=await Promise.all([
      newFeedback.count().get(),
      // Only recent messages, without exposing the message text in the header.
      adminDb.collection("feedback").orderBy("createdAt","desc").limit(20).get(),
      adminDb.collection("leads").select("createdAt","test","isTest","livemode").orderBy("createdAt","desc").limit(5).get(),
      adminDb.collection("users").select("trialActivatedAt","test","isTest","livemode").orderBy("trialActivatedAt","desc").limit(5).get(),
      adminDb.collection("payments").select("updatedAt","confirmedAt","confirmedDate","status","test","isTest","livemode").orderBy("updatedAt","desc").limit(5).get(),
    ])
    const start=Date.now()-7*86400000
    const recent=(date:string|null)=>!!date&&Date.parse(date)>=start&&Date.parse(date)<=Date.now()
    const activity=[
      ...leads.docs.filter(d=>!isTestRecord(d.data())).map(d=>({key:"lead:"+d.id,title:"Novo cadastro",date:isoDate(d.data().createdAt),href:"/admin/leads"})),
      ...trials.docs.filter(d=>!isTestRecord(d.data())).map(d=>({key:"trial:"+d.id,title:"Teste gratuito ativado",date:isoDate(d.data().trialActivatedAt),href:"/admin/trial"})),
      ...payments.docs.map(d=>normalizePayment(d.id,d.data())).filter(p=>!p.test&&["CONFIRMED","FAILED","OVERDUE"].includes(p.status)).map(p=>({key:"payment:"+p.id,title:p.status==="CONFIRMED"?"Pagamento marcado como confirmado":"Pagamento com falha ou vencido",date:p.status==="CONFIRMED"?p.confirmedDate:p.activityDate,href:"/admin/payments"})),
    ].filter(row=>recent(row.date)).sort((a,b)=>(b.date??"").localeCompare(a.date??"")).slice(0,10)
    return NextResponse.json({unreadFeedback:count.data().count,feedback:feedback.docs.filter(d=>d.data().status==="new").slice(0,5).map(d=>({key:d.id,title:"Novo feedback",date:isoDate(d.data().createdAt),href:"/admin/feedback"})),activity},{headers})
  }catch{return NextResponse.json({error:"Não foi possível consultar as notificações."},{status:500,headers})}
}
