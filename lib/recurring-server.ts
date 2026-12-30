import "server-only"
import { admin, adminDb, auth } from "@/lib/firebaseAdmin"
import { asaasCall, asaasConfig, checkoutError, checkoutIdentity, checkoutResponse, parseOrderBody, readCheckoutBody } from "@/lib/checkout-orders"
import { CheckoutError, PLAN_CATALOG, priorReservationCanRelease, type CheckoutMode } from "@/lib/checkout-catalog"
import { asaasObservation, ownerMatches } from "@/lib/checkout-fulfillment-core"
import { scheduleActivationPreparation } from "@/lib/activation-preparation"
import { planState } from "@/lib/activation-preparation-core"
import {
  type Contract, RECURRENCE_TERMS, MONTHS, slotKey, mappingKey, slotBlocks, recurringConfigured, recurringSelection,
  localDay, hostedCheckoutBody, hostedCheckoutUrl, isCustomer, isCheckout, isSubscription, exactSubscription,
  exactRecurringPayment, cycleReceiptId, isPaid, paidThrough,
} from "@/lib/recurring-core"

const unavailable=()=>new CheckoutError(503,"RECURRING_UNAVAILABLE","Não foi possível confirmar a assinatura. Não faça outra compra; consulte Assinaturas ou o suporte.")
const conflict=(message:string)=>new CheckoutError(409,"RECURRING_CONFLICT",message)
const requireDb=()=>{if(!adminDb||!auth)throw unavailable();return {db:adminDb,firebaseAuth:auth}}
const ts=()=>admin.firestore.FieldValue.serverTimestamp()
type Config=ReturnType<typeof asaasConfig>
type Actor={uid:string;email:string}
const contracts="asaasRecurringContracts"
const locks="asaasRecurringLocks"
const customers="asaasRecurringCustomers"
const checkouts="asaasRecurringCheckouts"
function ms(value:any):number{
  if(value instanceof Date)return value.getTime()
  if(typeof value?.toMillis==="function")return value.toMillis()
  if(typeof value==="string")return Date.parse(value)||0
  return 0
}
function contractFrom(value:any):Contract{
  if(!value||value.version!==1||!value.uid||!value.orderId||!value.email)throw unavailable()
  return value as Contract
}
function assertOwner(contract:Contract,actor:Actor,config:{mode:CheckoutMode}){
  if(contract.uid!==actor.uid || contract.email!==actor.email || contract.mode!==config.mode)throw new CheckoutError(404,"NOT_FOUND","Assinatura não encontrada.")
}
function ownerView(c:Contract){
  return {orderId:c.orderId,status:c.status,planType:c.planType,planName:PLAN_CATALOG[c.planType].name,
    amountCents:c.amountCents,months:MONTHS[c.planType],nextDueDate:c.status==="active"||c.status==="review"?c.nextDueDate??null:null,
    lastPaidDueDate:c.lastPaidDueDate??null,test:c.mode==="test",requiresReview:!!c.requiresReview,
    canCancel:!!c.subscriptionId&&slotBlocks(c.status)||!!c.checkoutId&&c.status==="pending",
    checkoutUrl:c.checkoutId&&c.status==="pending"&&!c.subscriptionId?hostedCheckoutUrl(c.checkoutId,c.mode):null}
}
async function currentContract(actor:Actor, config:{mode:CheckoutMode}){
  const {db}=requireDb()
  const lock=(await db.collection(locks).doc(slotKey(actor.uid,config.mode)).get()).data()
  if(!lock)return null
  const c=contractFrom((await db.collection(contracts).doc(lock.orderId).get()).data())
  assertOwner(c,actor,config)
  return c
}
export function recurringAvailability(){
  return Boolean(adminDb&&auth&&recurringConfigured(process.env))
}

export async function createRecurring(request:Request){
  if(!recurringAvailability())throw new CheckoutError(503,"RECURRING_DISABLED","Renovação automática ainda não está disponível. Escolha pagamento único.")
  const body=await readCheckoutBody(request)
  const actor=await checkoutIdentity(request,body.clientUid)
  if(actor instanceof Response)return actor
  const config=asaasConfig()
  const selected=recurringSelection(body)
  // Reuse the same verified identity, displayed-price and contact validation.
  const {orderId,order,contact}=parseOrderBody(body,actor,"asaas",config.mode)
  const {db}=requireDb()
  const root=db.collection(contracts).doc(orderId)
  const lock=db.collection(locks).doc(slotKey(actor.uid,config.mode))
  const reservation=db.collection("checkoutAddonReservations").doc(slotKey(actor.uid,config.mode))
  const result=await db.runTransaction(async tx=>{
    const old=await tx.get(root)
    const lockData=(await tx.get(lock)).data()
    const reserved=(await tx.get(reservation)).data()
    const profile=(await tx.get(db.collection("users").doc(actor.uid))).data()
    if(!profile||profile.blocked||profile.isBlocked||profile.email?.trim().toLowerCase()!==actor.email)throw conflict("Revise o cadastro antes de contratar.")
    if(old.exists){
      const c=contractFrom(old.data())
      assertOwner(c,actor,config)
      if(c.planType!==selected.planType||c.amountCents!==selected.amountCents||lockData?.orderId!==orderId)throw conflict("Pedido anterior não corresponde à seleção.")
      return {c,isNew:false}
    }
    if(lockData&&slotBlocks(lockData.status))throw conflict("Já existe uma assinatura ou solicitação em andamento. Consulte a aba Assinaturas.")
    if(reserved?.plan){
      const prior=(await tx.get(db.collection("checkoutOrders").doc(reserved.plan))).data()
      if(!priorReservationCanRelease(prior,actor.uid,config.mode))throw conflict("Há um pagamento anterior em processamento. Consulte a compra antes de contratar.")
    }
    const expiry=Math.max(ms(profile.subscriptionExpiresAt),ms(profile.expirationDate),ms(profile.planExpiresAt))
    if(config.mode==="live"&&profile.subscriptionStatus==="active"&&(profile.hasPaid===true||profile.plan!=="trial")&&(!expiry||expiry>Date.now()))throw conflict("Seu plano pago ainda está vigente. Contrate a renovação quando terminar o período atual.")
    const c:Contract={version:1,orderId,uid:actor.uid,email:actor.email,name:order.name,mode:config.mode,...selected,
      firstDueDate:localDay(),acceptedTerms:RECURRENCE_TERMS,acceptedAtMs:Date.now(),status:"creating"}
    tx.create(root,c)
    tx.set(lock,{orderId,status:"creating",mode:config.mode,uid:actor.uid})
    return {c,isNew:true}
  })
  let c=result.c
  if(!result.isNew){
    if(c.status==="canceled"||c.status==="expired")throw new CheckoutError(409,"RECURRING_TERMINAL","Pedido encerrado. Você pode iniciar uma nova assinatura.",{retryNewOrder:true})
    if(!c.checkoutId||c.status!=="pending"||c.subscriptionId)throw conflict("Consulte a assinatura em andamento antes de tentar de novo.")
    return checkoutResponse(ownerView(c))
  }
  // Only the initial transaction creator can make the POST. A timeout is
  // ambiguous; no retry creates another checkout or subscription.
  try{
    const customer=await asaasCall(config,"/customers",{name:order.name,email:order.email,cpfCnpj:contact.cpf,phone:contact.phone,
      postalCode:contact.postalCode,addressNumber:contact.addressNumber,externalReference:orderId})
    if(!isCustomer(customer.id))throw unavailable()
    const customerRef=db.collection(customers).doc(mappingKey(config.mode,customer.id))
    await db.runTransaction(async tx=>{
      const existing=await tx.get(root), map=await tx.get(customerRef)
      if(existing.data()?.status!=="creating"||map.exists)throw unavailable()
      tx.create(customerRef,{orderId,mode:config.mode})
      tx.update(root,{customerId:customer.id})
    })
    c={...c,customerId:customer.id}
  }catch{
    // No hosted checkout has been sent yet; terminal only if DB confirms.
    await db.runTransaction(async tx=>{
      const existing=await tx.get(root), pointer=await tx.get(lock)
      if(existing.data()?.status!=="creating"||pointer.data()?.orderId!==orderId||existing.data()?.checkoutId)throw unavailable()
      tx.update(root,{status:"canceled",canceledAtMs:Date.now()})
      tx.update(lock,{status:"canceled"})
    })
    throw new CheckoutError(409,"RECURRING_TERMINAL","Não foi possível cadastrar o pagador. Revise os dados.",{retryNewOrder:true})
  }
  const origin=config.mode==="live"?"https://fitgoal.com.br":(process.env.VERCEL_URL?"https://"+process.env.VERCEL_URL:"https://fitgoal.com.br")
  const hosted=await asaasCall(config,"/checkouts",hostedCheckoutBody(c,origin))
  if(!isCheckout(hosted.id))throw unavailable()
  await attachCheckout(c,hosted.id)
  c=contractFrom((await root.get()).data())
  return checkoutResponse(ownerView(c))
}

async function attachCheckout(c:Contract,id:string){
  const {db}=requireDb()
  const root=db.collection(contracts).doc(c.orderId)
  const lock=db.collection(locks).doc(slotKey(c.uid,c.mode))
  const map=db.collection(checkouts).doc(mappingKey(c.mode,id))
  await db.runTransaction(async tx=>{
    const current=contractFrom((await tx.get(root)).data())
    const pointer=(await tx.get(lock)).data()
    const mapping=(await tx.get(map)).data()
    if(current.customerId!==c.customerId||(current.checkoutId&&current.checkoutId!==id)||(mapping&&mapping.orderId!==c.orderId))throw unavailable()
    if(pointer?.orderId!==c.orderId){
      if(current.checkoutId===id&&mapping?.orderId===c.orderId&&!slotBlocks(current.status))return
      throw unavailable()
    }
    if(!mapping)tx.create(map,{orderId:c.orderId,mode:c.mode})
    if(!current.checkoutId)tx.update(root,{checkoutId:id,...(current.status==="creating"?{status:"pending"}:{})})
    if(current.status==="creating")tx.update(lock,{status:"pending"})
  })
}

async function byCustomer(config:Config,id:unknown){
  if(!isCustomer(id))return null
  const {db}=requireDb()
  const mapping=(await db.collection(customers).doc(mappingKey(config.mode,id)).get()).data()
  if(!mapping)return null
  const c=contractFrom((await db.collection(contracts).doc(mapping.orderId).get()).data())
  if(c.mode!==config.mode||c.customerId!==id)throw unavailable()
  return c
}
async function setContractStatus(c:Contract,status:Contract["status"],patch:Record<string,unknown>={}){
  const {db}=requireDb()
  await db.runTransaction(async tx=>{
    const ref=db.collection(contracts).doc(c.orderId)
    const lock=db.collection(locks).doc(slotKey(c.uid,c.mode))
    const current=contractFrom((await tx.get(ref)).data())
    const pointer=(await tx.get(lock)).data()
    if(current.subscriptionId&&patch.subscriptionId&&patch.subscriptionId!==current.subscriptionId)throw unavailable()
    // Out-of-order created/paid events cannot reopen a canceled contract.
    if((current.status==="canceled"||current.status==="expired")&&status!=="canceled")return
    // Preserve monotonic payment/cancellation state on delayed events.
    if(slotBlocks(status)){
      if(current.status==="canceling")status="canceling"
      else if(current.requiresReview||current.status==="review")status="review"
      else if(status==="pending"&&current.lastPaidDueDate)status="active"
    }
    tx.update(ref,{...patch,status})
    if(pointer?.orderId===c.orderId)tx.update(lock,{status})
  })
}

/** A signed webhook may identify the checkout; no URL callback grants access. */
export async function handleRecurringCheckoutEvent(event:any){
  if(!event.event.startsWith("CHECKOUT_"))return false
  if(!isCheckout(event.checkout?.id))return true
  const config=asaasConfig()
  const c=await byCustomer(config,event.checkout.customer)
  if(!c)return true
  if(!slotBlocks(c.status))return true
  if(event.checkout.chargeTypes?.length!==1||event.checkout.chargeTypes[0]!=="RECURRENT")throw unavailable()
  const amount=Array.isArray(event.checkout.items)?event.checkout.items.reduce((sum:number,i:any)=>sum+Number(i.value)*Number(i.quantity)*100,0):NaN
  if(Math.abs(amount-c.amountCents)>1e-6||!Number.isFinite(amount)||event.checkout.subscription?.cycle!==c.cycle ||
     (event.checkout.externalReference&&event.checkout.externalReference!==c.orderId))throw unavailable()
  await attachCheckout(c,event.checkout.id)
  if((event.event==="CHECKOUT_CANCELED"&&event.checkout.status==="CANCELED")||(event.event==="CHECKOUT_EXPIRED"&&event.checkout.status==="EXPIRED")){
    // Verify no subscription already exists before releasing the reservation.
    const list=await asaasCall(config,"/subscriptions?limit=2&customer="+encodeURIComponent(c.customerId!))
    if(!Array.isArray(list.data)||list.data.length||list.hasMore===true)throw unavailable()
    await setContractStatus(c,event.event==="CHECKOUT_EXPIRED"?"expired":"canceled",{canceledAtMs:Date.now()})
  }
  return true
}
export async function handleRecurringSubscriptionEvent(event:any){
  if(!event.event.startsWith("SUBSCRIPTION_"))return false
  const config=asaasConfig()
  const c=await byCustomer(config,event.subscription?.customer)
  if(!c)return true
  if(!isSubscription(event.subscription?.id))throw unavailable()
  if(event.event==="SUBSCRIPTION_DELETED"){
    // Verified provider deletion notification; no pending charges remain.
    if(!exactSubscription(c,event.subscription))throw unavailable()
    await setContractStatus(c,"canceled",{subscriptionId:event.subscription.id,canceledAtMs:Date.now()})
    return true
  }
  const sub=await asaasCall(config,"/subscriptions/"+encodeURIComponent(event.subscription.id))
  if(!exactSubscription(c,sub))throw unavailable()
  if(sub.deleted===true||sub.status==="EXPIRED"){
    await setContractStatus(c,"canceled",{subscriptionId:sub.id,canceledAtMs:Date.now()})
  }else{
    // A subscription-created event alone does not grant access.
    const status=c.status==="canceling"?"canceling":c.requiresReview?"review":c.lastPaidDueDate?"active":"pending"
    await setContractStatus(c,status,{subscriptionId:sub.id})
  }
  return true
}

/** Reconcile the actual independently retrieved payment AND subscription.
 * One receipt per payment, one paid receipt per due-date cycle, all writes in
 * one transaction. Test transactions never touch account entitlements. */
export async function handleRecurringPaymentEvent(event:any,reversalHint?:string){
  if(!event.event.startsWith("PAYMENT_")||!isCustomer(event.payment?.customer))return false
  const config=asaasConfig()
  const c=await byCustomer(config,event.payment.customer)
  if(!c)return false
  if(!/^pay_[a-zA-Z0-9_-]{1,180}$/.test(event.payment.id??""))throw unavailable()
  const payment=await asaasCall(config,"/payments/"+encodeURIComponent(event.payment.id))
  if(!isSubscription(payment.subscription))throw unavailable()
  let sub:Record<string,any>
  // After verified cancellation the provider may no longer return the
  // subscription. Persisted binding plus the previously verified contract
  // is sufficient for already-issued charges (including late reversals).
  if(c.status==="canceled"&&c.subscriptionId===payment.subscription){
    sub={id:c.subscriptionId,customer:c.customerId,billingType:"CREDIT_CARD",cycle:c.cycle,value:c.amountCents/100}
  }else{sub=await asaasCall(config,"/subscriptions/"+encodeURIComponent(payment.subscription))}
  if(payment.id!==event.payment.id||!exactRecurringPayment(c,sub,payment))throw unavailable()
  const observation=asaasObservation(payment,config.mode,reversalHint)
  const due:string=payment.originalDueDate??payment.dueDate
  const {db,firebaseAuth}=requireDb()
  const receiptId=cycleReceiptId(config.mode,payment.id)
  const root=db.collection(contracts).doc(c.orderId)
  const lock=db.collection(locks).doc(slotKey(c.uid,c.mode))
  const pRef=db.collection("payments").doc(payment.id)
  const receiptRef=db.collection("paymentReceipts").doc(receiptId)
  const cycleRef=root.collection("cycles").doc(due)
  const userRef=db.collection("users").doc(c.uid)
  const leadRef=db.collection("leads").doc(c.uid)
  const account=await firebaseAuth.getUser(c.uid).catch(err=>{if(err?.code==="auth/user-not-found")return null;throw err})
  const result=await db.runTransaction(async tx=>{
    const current=contractFrom((await tx.get(root)).data())
    const pointer=(await tx.get(lock)).data()
    const prior=(await tx.get(pRef)).data()
    const receipt=(await tx.get(receiptRef)).data()
    const cycle=(await tx.get(cycleRef)).data()
    const user=(await tx.get(userRef)).data()
    const lead=(await tx.get(leadRef)).data()
    if(!exactRecurringPayment(current,sub,payment)|| (prior&&(prior.recurringOrderId!==c.orderId||prior.userId!==c.uid||prior.mode!==c.mode)) ||
      (receipt&&(receipt.gatewayId!==payment.id||receipt.uid!==c.uid||receipt.mode!==c.mode)))throw unavailable()
    const paid=isPaid(observation.state)
    const review=Boolean(observation.reviewReason||prior?.requiresReview||current.requiresReview||
      (paid&&cycle&&cycle.paymentId!==payment.id)|| (paid&&!receipt&&!ownerMatches({uid:c.uid,email:c.email} as any,account)) ||
      (paid&&!receipt&&(!user||user.blocked||user.isBlocked||user.email?.trim().toLowerCase()!==c.email)) ||
      (paid&&!receipt&&pointer?.orderId!==c.orderId)||(paid&&!receipt&&!slotBlocks(current.status)&&!current.subscriptionId))
    let paymentStatus=review?(observation.state==="REFUNDED"||observation.state==="CHARGEBACK"?observation.state:prior?.status==="REFUNDED"||prior?.status==="CHARGEBACK"?prior.status:"REVIEW_REQUIRED"):
      receipt?(prior?.status==="RECEIVED"||observation.state==="RECEIVED"?"RECEIVED":"CONFIRMED"):observation.state
    const paidConfirmed=paid&&!review&&!receipt
    let status=current.status
    if(!slotBlocks(status)){/* never reactivate canceled contracts */}
    else if(review)status="review"
    else if(status!=="canceling"&&(paidConfirmed||current.lastPaidDueDate))status="active"
    const initial=!current.lastPaidDueDate
    const patch:any={subscriptionId:sub.id,status,...(review?{requiresReview:true}:{})}
    if(paidConfirmed&&(!current.lastPaidDueDate||due>current.lastPaidDueDate)){
      patch.lastPaidDueDate=due;patch.nextDueDate=paidThrough(current,due,0).nextDueDate;patch.lastPaymentId=payment.id
    }
    tx.update(root,patch)
    if(pointer?.orderId===c.orderId)tx.update(lock,{status})
    tx.set(pRef,{version:1,recurringOrderId:c.orderId,orderId:receiptId,userId:c.uid,uid:c.uid,leadId:c.uid,
      paymentId:payment.id,asaasPaymentId:payment.id,gateway:"asaas",mode:c.mode,test:c.mode==="test",
      planType:c.planType,amountCents:c.amountCents,value:c.amountCents/100,amount:c.amountCents/100,currency:"BRL",
      billingType:"CREDIT_CARD",source:"asaas_recurring",dueDate:due,customerEmail:c.email,customerName:c.name,
      status:paymentStatus,providerStatus:observation.providerState,requiresReview:review,
      ...(paidConfirmed?{confirmedAt:ts()}:{}),...(prior?{}:{createdAt:ts()}),updatedAt:ts()},{merge:true})
    if(!paidConfirmed)return false
    const existingExpiry=Math.max(ms(user?.subscriptionExpiresAt),ms(user?.expirationDate),ms(user?.planExpiresAt))
    const {expiresAtMs}=paidThrough(current,due,existingExpiry)
    tx.create(cycleRef,{paymentId:payment.id,dueDate:due,receiptId})
    tx.create(receiptRef,{version:1,orderId:receiptId,gatewayId:payment.id,gateway:"asaas",mode:c.mode,uid:c.uid,
      amountCents:c.amountCents,entitlementGranted:c.mode==="live",simulatedFulfillment:c.mode==="test",fulfilledAtMs:Date.now(),
      ...(c.mode==="live"?{expiresAtMs}:{})})
    if(c.mode==="live"){
      const expiration=new Date(expiresAtMs).toISOString()
      tx.update(userRef,{subscriptionStatus:"active",subscriptionExpiresAt:admin.firestore.Timestamp.fromMillis(expiresAtMs),
        expirationDate:expiration,planExpiresAt:expiration,plan:c.planType,planType:c.planType,planName:PLAN_CATALOG[c.planType].name,
        planDuration:PLAN_CATALOG[c.planType].days,hasPaid:true,isPremium:true,isSetupComplete:true,hasGeneratedPlans:planState(user).ready,paidAt:ts(),updatedAt:ts()})
      if(lead&&(!lead.uid||lead.uid===c.uid)&&(!lead.email||lead.email.trim().toLowerCase()===c.email)){
        tx.update(leadRef,{status:"customer",stage:"cliente",hasPaid:true,userUid:c.uid,planType:c.planType,planName:PLAN_CATALOG[c.planType].name,
          subscriptionStatus:"active",subscriptionExpiresAt:admin.firestore.Timestamp.fromMillis(expiresAtMs),convertedAt:lead.convertedAt??ts(),paymentDate:ts(),updatedAt:ts()})
      }
    }
    return c.mode==="live"&&initial
  })
  if(result)await scheduleActivationPreparation(c.uid,true).catch(()=>{})
  return true
}

export async function recurringStatus(request:Request){
  const actor=await checkoutIdentity(request)
  if(actor instanceof Response)return actor
  // Status is a server-owned Firestore read even if the provider is down
  // or the feature has been disabled for new purchases.
  const mode:CheckoutMode=process.env.ASAAS_ENVIRONMENT==="sandbox"?"test":"live"
  if(mode==="live"&&process.env.VERCEL_ENV!=="production")return checkoutResponse({contract:null,available:false})
  const c=await currentContract(actor,{mode})
  if(c?.status==="active"&&c.lastPaidDueDate&&c.mode==="live"&&process.env.CHECKOUT_LIVE_ENABLED==="true")await scheduleActivationPreparation(c.uid,true).catch(()=>{})
  return checkoutResponse({contract:c?ownerView(c):null,available:recurringAvailability()})
}
export async function cancelRecurring(request:Request){
  const actor=await checkoutIdentity(request)
  if(actor instanceof Response)return actor
  const config=asaasConfig()
  const c=await currentContract(actor,config)
  if(!c)throw new CheckoutError(404,"NOT_FOUND","Assinatura não encontrada.")
  if(c.status==="canceled"||c.status==="expired")return checkoutResponse(ownerView(c))
  if(!c.subscriptionId&&!c.checkoutId)throw unavailable()
  // A pending checkout may already have been paid. Look up by our dedicated
  // provider customer before selecting the cancellation operation.
  let subId=c.subscriptionId
  if(!subId&&c.customerId){
    const list=await asaasCall(config,"/subscriptions?limit=2&customer="+encodeURIComponent(c.customerId))
    if(!Array.isArray(list.data)||list.hasMore===true||list.data.length>1)throw unavailable()
    if(list.data.length===1){
      if(!exactSubscription(c,list.data[0]))throw unavailable()
      subId=list.data[0].id
    }
  }
  if(subId){
    await setContractStatus(c,"canceling",{subscriptionId:subId})
    const response=await fetch(config.baseUrl+"/subscriptions/"+encodeURIComponent(subId),{
      method:"DELETE",headers:{access_token:config.key,"User-Agent":"FitGoal-Checkout/1"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)})
    const data=await response.json().catch(()=>null)
    if(!response.ok||data?.deleted!==true||data?.id!==subId)throw unavailable()
    await setContractStatus(c,"canceled",{subscriptionId:subId,canceledAtMs:Date.now()})
  }else{
    // The signed CHECKOUT_CANCELED event releases the checkout reservation.
    // Do not pretend a browser redirect or request acceptance is cancellation.
    await asaasCall(config,"/checkouts/"+encodeURIComponent(c.checkoutId!)+"/cancel",{})
  }
  const updated=await currentContract(actor,config)
  return checkoutResponse(ownerView(updated!))
}
