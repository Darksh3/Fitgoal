import { NextRequest, NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { adminPhone, leadRegistrationDate, leadFunnelFlags, limitParam, METRIC_SCAN_LIMIT } from "@/lib/admin-metrics"
const headers={"Cache-Control":"private, no-store"}
export async function GET(request: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({error:"Não autorizado"},{status:401,headers})
  if (!adminDb) return NextResponse.json({error:"Banco de dados indisponível"},{status:503,headers})
  try {
    const {searchParams}=new URL(request.url)
    const stage=searchParams.get("stage")||"all", limit=limitParam(searchParams.get("limit"),100), days=limitParam(searchParams.get("daysAgo"),0,365)
    // Firestore orderBy excludes documents without the ordering field. Scan
    // the same bounded collection as overview, resolve known dates and sort.
    const snapshot=await adminDb.collection("leads").limit(METRIC_SCAN_LIMIT+1).get()
    if(snapshot.size>METRIC_SCAN_LIMIT)return NextResponse.json({error:"Limite de consolidação atingido."},{status:409,headers})
    const now=Date.now()
    const records=snapshot.docs.map(doc=>{
      const d={...doc.data(),documentCreatedAt:doc.createTime}, date=leadRegistrationDate(d,now), flags=leadFunnelFlags(d)
      const phone=adminPhone(d.phone,d.personalData?.phone,d.quizData?.phone)
      return {id:doc.id,email:d.email??"",name:d.name??d.firstName??"",phone:phone?.display??null,whatsapp:phone?.whatsapp??null,
        stage:flags.paid?"cliente":flags.trial?"trial":d.stage??(flags.completed?"quiz_completed":d.status??"novo"),
        goal:typeof d.goal==="string"?d.goal:null,primaryGoals:Array.isArray(d.primaryGoals??d.quizData?.goal)?(d.primaryGoals??d.quizData?.goal):[],
        utm_source:d.utm_source??null,utm_campaign:d.utm_campaign??null,createdAt:date.date,dateSource:date.source,hasPaid:flags.paid}
    })
    const filtered=records.filter(l=>(stage==="all"||l.stage===stage)&&(!days||(l.createdAt&&Date.parse(l.createdAt)>=now-days*86400000)))
      .sort((a,b)=>(b.createdAt??"").localeCompare(a.createdAt??"")||a.id.localeCompare(b.id))
    return NextResponse.json({leads:filtered.slice(0,limit),total:filtered.length,partial:filtered.length>limit,timestamp:new Date(now).toISOString()},{headers})
  }catch{return NextResponse.json({error:"Erro ao carregar leads"},{status:500,headers})}
}
