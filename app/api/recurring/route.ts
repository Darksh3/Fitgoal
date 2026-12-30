import { checkoutError, checkoutResponse } from "@/lib/checkout-orders"
import { createRecurring, recurringAvailability, recurringStatus, cancelRecurring } from "@/lib/recurring-server"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export async function GET(request:Request){
  if(new URL(request.url).searchParams.get("availability")==="1")return checkoutResponse({available:recurringAvailability()})
  try{return await recurringStatus(request)}catch(e){return checkoutError(e)}
}
export async function POST(request:Request){try{return await createRecurring(request)}catch(e){return checkoutError(e)}}
export async function DELETE(request:Request){try{return await cancelRecurring(request)}catch(e){return checkoutError(e)}}
