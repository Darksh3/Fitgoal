"use client"
import { sendEmailVerification, type User } from "firebase/auth"

export async function sendFitGoalVerification(account: User) {
  const response = await fetch("/api/auth/send-verification", {
    method: "POST",
    headers: { Authorization: "Bearer " + await account.getIdToken(true) },
    cache: "no-store",
  })
  const data = await response.json().catch(() => null)
  if (response.ok && data?.success === true) return
  // Keep registration available if the branded sender is misconfigured; don't
  // fall back on throttling or unknown delivery results (can duplicate mail).
  if (response.status === 503 && data?.fallbackAllowed === true) {
    await sendEmailVerification(account)
    return
  }
  throw new Error(data?.error || "Não foi possível enviar a confirmação agora.")
}
