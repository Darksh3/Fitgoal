import { after } from "next/server"
import { drainControlledAsaasWebhooks } from "@/lib/controlled-asaas-webhook"
import { timingSafeEqual,createHash } from "node:crypto"
import { adminDb,auth } from "@/lib/firebaseAdmin"
import { Resend } from "resend"
import { asaasConfig,asaasCall } from "@/lib/checkout-orders"
import { dayDistance,localDay,exactSubscription,type Contract } from "@/lib/recurring-core"
import { SUPPORT_EMAIL } from "@/lib/fitgoal-contact"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export const maxDuration=150
const digest=(s:string)=>createHash("sha256").update(s).digest()
export async function GET(request:Request){
  const secret=process.env.CRON_SECRET
  if(!secret||secret.length<16||!timingSafeEqual(digest(request.headers.get("authorization")||""),digest("Bearer "+secret)))return Response.json({error:"Não autorizado"},{status:401})
  // Independent retry of persisted personal-test jobs; existing recurring reminders remain unchanged.
  if(process.env.VERCEL_ENV==="production"&&process.env.ASAAS_ENVIRONMENT==="production"&&adminDb)after(async()=>{try{await drainControlledAsaasWebhooks()}catch{/* next cron retries */}})
  if(process.env.VERCEL_ENV!=="production"||process.env.ASAAS_ENVIRONMENT!=="production"||!adminDb||!auth||!process.env.RESEND_API_KEY)return Response.json({skipped:true})
  const db=adminDb
  const resend=new Resend(process.env.RESEND_API_KEY)
  const today=localDay()
  let sent=0,failed=0
  const dueDates=[1,7].map(days=>new Date(Date.parse(today+"T12:00:00Z")+days*86400000).toISOString().slice(0,10))
  // One-field indexed query; filter active, live contracts on the server.
  const snap=await db.collection("asaasRecurringContracts").where("nextDueDate","in",dueDates).limit(501).get()
  if(snap.size>500)return Response.json({error:"Volume exige paginação de lembretes."},{status:503})
  for(const doc of snap.docs){
    const c=doc.data() as Contract
    if(c.mode!=="live"||c.status!=="active"||c.requiresReview||!c.subscriptionId||!c.nextDueDate)continue
    const remaining=dayDistance(today,c.nextDueDate)
    if(remaining!==1&&remaining!==7)continue
    const key=doc.id+"_"+c.nextDueDate+"_"+remaining
    const ref=db.collection("asaasRecurringReminders").doc(key)
    try{
      if((await ref.get()).exists)continue
      const config=asaasConfig()
      const sub=await asaasCall(config,"/subscriptions/"+encodeURIComponent(c.subscriptionId))
      if(!exactSubscription(c,sub)||sub.status!=="ACTIVE"||sub.deleted===true)continue
      // Confirm the upcoming open charge instead of emailing a guessed date.
      const list=await asaasCall(config,"/subscriptions/"+encodeURIComponent(c.subscriptionId)+"/payments?status=PENDING")
      if(!Array.isArray(list.data)||!list.data.some((p:any)=>p.dueDate===c.nextDueDate&&p.status==="PENDING"&&Math.abs(Number(p.value)*100-c.amountCents)<1e-6))continue
      const account=await auth.getUser(c.uid)
      if(account.disabled||!account.emailVerified||account.email?.trim().toLowerCase()!==c.email)continue
      const reserved=await db.runTransaction(async tx=>{
        const fresh=(await tx.get(doc.ref)).data()
        const existing=await tx.get(ref)
        if(existing.exists||fresh?.status!=="active"||fresh.nextDueDate!==c.nextDueDate||fresh.requiresReview)return false
        tx.create(ref,{status:"sending",contractId:c.orderId,dueDate:c.nextDueDate,daysBefore:remaining,createdAt:new Date()})
        return true
      })
      if(!reserved)continue
      const price=(c.amountCents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})
      const date=new Date(c.nextDueDate+"T12:00:00-03:00").toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})
      const body="Sua assinatura FitGoal está prevista para renovar em "+date+", no valor de "+price+". Se desejar interromper as próximas cobranças, cancele a renovação em https://fitgoal.com.br/dashboard/assinatura antes da data prevista. O acesso já pago permanece disponível."
      const result=await resend.emails.send({from:"Equipe FitGoal <noreply@fitgoal.com.br>",to:c.email,replyTo:SUPPORT_EMAIL,subject:"FitGoal · sua renovação está próxima",text:body,
        html:'<div style="background:#151e29;color:#f4f7fb;padding:30px;border-radius:16px;font-family:Arial"><img src="https://fitgoal.com.br/brand/logo-primary.png" alt="FitGoal" width="150" style="display:block;max-width:100%;height:auto;margin-bottom:20px"><h2>Renovação em '+remaining+(remaining===1?' dia':' dias')+'</h2><p>Próxima cobrança prevista: <strong>'+date+' · '+price+'</strong></p><p>Você pode cancelar a renovação antes da próxima cobrança, mantendo o acesso já pago.</p><a href="https://fitgoal.com.br/dashboard/assinatura" style="display:inline-block;padding:13px 20px;background:#b5f23d;color:#111827;border-radius:9px;text-decoration:none;font-weight:700">Gerenciar assinatura</a></div>'},{idempotencyKey:"fitgoal-renewal-"+key})
      await ref.update({status:result.data?.id&&!result.error?"sent":"failed",updatedAt:new Date()})
      if(result.data?.id&&!result.error)sent++;else failed++
    }catch{failed++}
  }
  return Response.json({sent,failed},{status:failed?503:200})
}
