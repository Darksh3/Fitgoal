import "server-only"
import { Resend } from "resend"
import { SUPPORT_EMAIL } from "@/lib/fitgoal-contact"
import { transactionalEmail } from "@/lib/fitgoal-email"

// A fixed branded sender, already used by the app. Never put a user's email in
// the From field or supply arbitrary HTML/links from an HTTP request.
export async function sendTransactionalEmail(kind: "verify" | "ready", recipient: string, link: string, idempotencyKey: string) {
  if (!process.env.RESEND_API_KEY) return { sent: false, configured: false, rejected: true }
  const resend = new Resend(process.env.RESEND_API_KEY)
  const body = transactionalEmail(kind, link)
  try {
    const result = await resend.emails.send({
      from: "Equipe FitGoal <noreply@fitgoal.com.br>",
      replyTo: SUPPORT_EMAIL,
      to: recipient,
      ...body,
    }, { idempotencyKey })
    return { sent: Boolean(result.data?.id && !result.error), configured: true, rejected: Boolean(result.error && !result.data) }
  } catch {
    // Unknown delivery status: do not send another email automatically.
    return { sent: false, configured: true, rejected: false }
  }
}
