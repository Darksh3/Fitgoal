import { markTrustedGenerationRequest } from "@/lib/require-user"

/**
 * Only invoke after an authenticated server workflow authorizes this exact UID.
 * Calls in-process so Vercel Preview cannot accidentally call Production's API.
 */
export async function generatePlansForAuthorizedUser(uid: string, signal?: AbortSignal, scope: "diet" | "workout" | "both" = "both"): Promise<Response> {
  const request = new Request("http://fitgoal.internal/api/generate-plans-on-demand", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: uid, scope }),
    signal,
  })
  markTrustedGenerationRequest(request, uid)
  const { POST } = await import("@/app/api/generate-plans-on-demand/route")
  return POST(request)
}
