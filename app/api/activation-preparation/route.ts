import { requireUser } from "@/lib/require-user"
import { preparationStatus, scheduleActivationPreparation } from "@/lib/activation-preparation"

export const maxDuration = 150
async function handle(request: Request, resume: boolean) {
  const identity = await requireUser(request)
  if (identity instanceof Response) return identity
  if (!identity.emailVerified) return Response.json({error:"Confirme seu e-mail."}, {status:403})
  try {
    const status = resume ? await scheduleActivationPreparation(identity.uid, false) : await preparationStatus(identity.uid)
    return Response.json(status, {headers:{"Cache-Control":"private, no-store"}})
  } catch { return Response.json({error:"Preparação indisponível no momento."}, {status:503}) }
}
export const GET = (request: Request) => handle(request,false)
export const POST = (request: Request) => handle(request,true)
