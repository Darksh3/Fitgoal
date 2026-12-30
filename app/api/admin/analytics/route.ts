import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { METRIC_SCAN_LIMIT } from "@/lib/admin-metrics"
import { segmentRecord,distribution,metric } from "../segment-data"

export async function GET(){
  if(!(await isAdminRequest()))return NextResponse.json({error:"Não autorizado"},{status:401})
  if(!adminDb)return NextResponse.json({error:"Banco indisponível"},{status:503})
  try{
    const snapshot=await adminDb.collection("leads").limit(METRIC_SCAN_LIMIT+1).get()
    if(snapshot.size>METRIC_SCAN_LIMIT)return NextResponse.json({error:"Limite da consolidação atingido; consulte uma base paginada."},{status:409})
    const rows=snapshot.docs.map(d=>segmentRecord(d.data()))
    return NextResponse.json({stats:{
      totalLeads:rows.length,
      ageStats:metric(rows.map(r=>r.age),n=>n<=25?"18–25":n<=35?"26–35":n<=45?"36–45":n<=55?"46–55":"56+"),
      weightStats:metric(rows.map(r=>r.weight),n=>n<40?"< 40 kg":n<=60?"40–60 kg":n<=80?"> 60–80 kg":n<=100?"> 80–100 kg":n<=120?"> 100–120 kg":"> 120 kg"),
      genderDistribution:distribution(rows.map(r=>r.gender)),bodyTypeDistribution:distribution(rows.map(r=>r.bodyType)),
      objectivesDistribution:distribution(rows.flatMap(r=>r.objectives.length?r.objectives:[null])),
      experienceDistribution:distribution(rows.map(r=>r.trainingExperience)),
    },timestamp:new Date().toISOString()},{headers:{"Cache-Control":"private, no-store"}})
  }catch{return NextResponse.json({error:"Não foi possível calcular os segmentos."},{status:500})}
}
