import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { METRIC_SCAN_LIMIT, normalizePayment, overviewPeriod, paymentStats } from "@/lib/admin-metrics"
import { aggregateUsage, firstMeteredDay, type UsageRow } from "@/lib/ai-cost-metrics"
import { usageCollection } from "@/lib/ai-cost-meter"

export const dynamic = "force-dynamic"
const headers={"Cache-Control":"private, no-store"}
const limit=20000
export async function GET(request:Request) {
  if (!(await isAdminRequest())) return NextResponse.json({error:"Não autorizado"},{status:401,headers})
  const db=adminDb
  if(!db)return NextResponse.json({error:"Banco de dados indisponível"},{status:503,headers})
  let period:ReturnType<typeof overviewPeriod>
  try{period=overviewPeriod(new URL(request.url).searchParams,Date.now())}catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Período inválido"},{status:400,headers})}
  try{
    const production=process.env.VERCEL_ENV==="production"
    const [usage,payments]=await Promise.all([
      db.collection(usageCollection()).where("day",">=",period.from).where("day","<=",period.to).limit(limit+1).get(),
      production?db.collection("payments").select("status","value","amount","currency","gateway","asaasPaymentId","confirmedDate","confirmedAt","paymentDate","test","isTest","planType","plan","planName","livemode").limit(METRIC_SCAN_LIMIT+1).get().catch(()=>null):Promise.resolve(null),
    ])
    if(usage.size>limit)return NextResponse.json({error:"Período muito amplo para a consolidação atual. Reduza o intervalo."},{status:409,headers})
    const report=aggregateUsage(usage.docs.map(d=>d.data() as UsageRow))
    // Look up only identity labels, never profile/health data. Keep deleted
    // accounts in historical costs, and restrict extra reads to the top 200.
    const names=new Map<string,string>()
    const refs=report.users.slice(0,200).map(u=>db.collection("users").doc(u.key))
    for(let i=0;i<refs.length;i+=100){
      const part=await db.getAll(...refs.slice(i,i+100),{fieldMask:["name"]}).catch(()=>[])
      for(const doc of part){const name=doc.get("name");if(typeof name==="string")names.set(doc.id,name.slice(0,150))}
    }
    let grossRevenue:number|null=null
    if(payments&&payments.size<=METRIC_SCAN_LIMIT){
      const confirmed=payments.docs.map(d=>normalizePayment(d.id,d.data())).filter(p=>!p.test&&p.status==="CONFIRMED")
      if(confirmed.every(p=>p.confirmedDate))grossRevenue=paymentStats(confirmed.filter(p=>Date.parse(p.confirmedDate!)>=period.start&&Date.parse(p.confirmedDate!)<=period.end)).totalValue
    }
    return NextResponse.json({...report,users:report.users.map(u=>({...u,name:names.get(u.key)??null})),grossRevenue,production,firstMeteredDay,
      period:{from:period.from,to:period.to,label:period.label},updatedAt:new Date().toISOString()},{headers})
  }catch{ return NextResponse.json({error:"Não foi possível consolidar os custos."},{status:500,headers}) }
}
