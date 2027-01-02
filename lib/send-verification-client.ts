"use client"
import { sendEmailVerification, type User } from "firebase/auth"
import { FITGOAL_ORIGIN } from "@/lib/fitgoal-contact"

export async function sendFitGoalVerification(account: User, purpose: "trial" | "account" = "account") {
  const response = await fetch("/api/auth/send-verification", {
    method: "POST",
    headers: { Authorization: "Bearer " + await account.getIdToken(true), "Content-Type": "application/json" },
    body: JSON.stringify({ purpose }),
    cache: "no-store",
  })
  const data = await response.json().catch(() => null)
  if (response.ok && data?.success === true) return
  // Keep registration available if the branded sender is misconfigured; don't
  // fall back on throttling or unknown delivery results (can duplicate mail).
  if (response.status === 503 && data?.fallbackAllowed === true) {
    await sendEmailVerification(account, {url: FITGOAL_ORIGIN + (purpose === "trial" ? "/trial" : "/auth")})
    return
  }
  throw new Error(data?.error || "Não foi possível enviar a confirmação agora.")
}
