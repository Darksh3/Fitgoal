"use client"

// A stable per-user order key survives page reloads in this tab. Keep the key
// when a gateway request times out; never create a second charge blindly.
const memory = new Map<string, { id: string; paymentId?: string }>()
const prefix = "fitgoal-checkout-attempt-v1:"
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export function attemptKey(uid: string, method: string, plan: string | null, bumps: {ebook?:boolean;protocolo?:boolean}) {
  return prefix + JSON.stringify([uid, method, plan, bumps.ebook === true, bumps.protocolo === true])
}
function read(key:string) {
  try {
    const raw = sessionStorage.getItem(key)
    if (raw) {
      const value=JSON.parse(raw)
      if (typeof value?.id === "string" && uuid.test(value.id)) return value as {id:string;paymentId?:string}
    }
  } catch {}
  return memory.get(key)
}
function save(key:string, value:{id:string;paymentId?:string}) {
  memory.set(key,value)
  try { sessionStorage.setItem(key,JSON.stringify(value)) } catch {}
}
export function getCheckoutRequestId(key:string) {
  const existing=read(key)
  if(existing) return existing.id
  const id=crypto.randomUUID()
  save(key,{id})
  return id
}
export function recordCheckoutPayment(key:string, paymentId:string) {
  const existing=read(key)
  if(existing && typeof paymentId==="string") save(key,{...existing,paymentId})
}
export function clearConfirmedCheckoutAttempt(uid:string,paymentId:string) {
  const keys=new Set(memory.keys())
  try { for(let i=0;i<sessionStorage.length;i++){const key=sessionStorage.key(i);if(key?.startsWith(prefix))keys.add(key)} } catch {}
  for(const key of keys) {
    try {
      const [owner]=JSON.parse(key.slice(prefix.length))
      if(owner===uid && read(key)?.paymentId===paymentId) {
        memory.delete(key)
        sessionStorage.removeItem(key)
      }
    } catch {}
  }
}

// Use only after the server confirms it canceled BEFORE sending a charge.
export function discardUnsubmittedAttempt(key:string,id:string){
  if(read(key)?.id!==id||read(key)?.paymentId)return
  memory.delete(key)
  try{sessionStorage.removeItem(key)}catch{}
}
