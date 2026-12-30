import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebaseAdmin"
import { isAdminRequest } from "@/lib/adminServerVerify"
import { METRIC_SCAN_LIMIT } from "@/lib/admin-metrics"
import { segmentRecord, distribution, average } from "../segment-data"
const ranges=[["ageMin","ageMax","age"],["weightMin","weightMax","weight"],["imcMin","imcMax","imc"]] as const
const choices=["gender","bodyType","objectives","trainingExperience","paymentStatus"] as const
export async function POST(request:Request){
  if(!(await isAdminRequest()))return NextResponse.json({error:"Não autorizado"},{status:401})
  if(!adminDb)return NextResponse.json({error:"Banco indisponível"},{status:503})
  try{
    const filters=await request.json()
    if(!filters||typeof filters!=="object"||Array.isArray(filters))return NextResponse.json({error:"Filtros inválidos"},{status:400})
    for(const [min,max] of ranges){
      const a=filters[min],b=filters[max]
      if([a,b].some(x=>x!==undefined&&(typeof x!=="number"||!Number.isFinite(x)||x<0))||(a!==undefined&&b!==undefined&&a>b))return NextResponse.json({error:"Intervalos inválidos"},{status:400})
    }
    for(const key of choices)if(filters[key]!==undefined&&(!Array.isArray(filters[key])||filters[key].length>20||filters[key].some((v:unknown)=>typeof v!=="string"||v.length>60)))return NextResponse.json({error:"Categorias inválidas"},{status:400})
    const snapshot=await adminDb.collection("leads").limit(METRIC_SCAN_LIMIT+1).get()
    if(snapshot.size>METRIC_SCAN_LIMIT)return NextResponse.json({error:"Limite da consolidação atingido; consulte uma base paginada."},{status:409})
    const rows=snapshot.docs.map(d=>segmentRecord(d.data())).filter(row=>
      ranges.every(([a,b,key])=>filters[a]===undefined&&filters[b]===undefined||(row[key]!==null&&(filters[a]===undefined||row[key]!>=filters[a])&&(filters[b]===undefined||row[key]!<=filters[b])))&&
      choices.every(key=>!filters[key]?.length||(key==="objectives"?row.objectives.some(item=>filters[key].includes(item)):filters[key].includes(row[key])))
    )
    return NextResponse.json({totalFiltered:rows.length,stats:{totalCount:rows.length,avgAge:average(rows.map(r=>r.age)),avgWeight:average(rows.map(r=>r.weight)),genderDistribution:distribution(rows.map(r=>r.gender))},timestamp:new Date().toISOString()},{headers:{"Cache-Control":"private, no-store"}})
  }catch{return NextResponse.json({error:"Não foi possível calcular o segmento."},{status:500})}
}
