import { NextRequest, NextResponse } from "next/server"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { requireUser } from "@/lib/require-user"
import { adminDb } from "@/lib/firebaseAdmin"
export const dynamic="force-dynamic"
export const runtime="nodejs"
const files = {
  "ebook-anti-plateau.pdf": { name:"Ebook-Anti-Plateau.pdf", key:"ebook" },
  "protocolo-sos-fitgoal.pdf": { name:"PROTOCOLO_SOS_FITGOAL.pdf", key:"protocolo" },
} as const
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}
export async function GET(request:NextRequest,{params}:{params:Promise<{filename:string}>}){
  const actor=await requireUser(request)
  if(actor instanceof Response)return actor
  const {filename}=await params
  if(!Object.prototype.hasOwnProperty.call(files,filename))return NextResponse.json({error:"Arquivo não encontrado."},{status:404,headers})
  const file=files[filename as keyof typeof files]
  if(!adminDb)return NextResponse.json({error:"Serviço indisponível."},{status:503,headers})
  try{
    const profile=(await adminDb.collection("users").doc(actor.uid).get()).data()
    if(profile?.orderBumps?.[file.key]!==true)return NextResponse.json({error:"Complemento não adquirido."},{status:403,headers})
    const data=await readFile(path.join(process.cwd(),"private","downloads",file.name))
    return new NextResponse(new Uint8Array(data),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="${file.name}"`}})
  }catch{return NextResponse.json({error:"Não foi possível acessar este arquivo."},{status:503,headers})}
}
