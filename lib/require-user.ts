import { auth } from "@/lib/firebaseAdmin"

type VerifiedIdentity = {
  uid: string
  email?: string
  emailVerified?: boolean
  authTime?: number
}

// The marker exists only inside this server process. It is intentionally not
// an HTTP header or a token supplied by a client.
const trustedGenerationRequests = new WeakMap<Request, string>()

export function markTrustedGenerationRequest(request: Request, uid: string): void {
  if (!uid || typeof uid !== "string" || new URL(request.url).pathname !== "/api/generate-plans-on-demand") {
    throw new Error("Invalid internal generation request")
  }
  trustedGenerationRequests.set(request, uid)
}

export async function requireUser(request: Request, claimedUserId?: string): Promise<VerifiedIdentity | Response> {
  const matches = (uid: string) => claimedUserId === undefined || claimedUserId === uid
  const internalUid = trustedGenerationRequests.get(request)
  if (internalUid) {
    trustedGenerationRequests.delete(request)
    return matches(internalUid)
      ? { uid: internalUid }
      : Response.json({ error: "Acesso negado." }, { status: 403 })
  }

  if (!auth) return Response.json({ error: "Autenticação indisponível." }, { status: 503 })
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!token) return Response.json({ error: "Autenticação necessária." }, { status: 401 })
  try {
    const decoded = await auth.verifyIdToken(token, true)
    if (!matches(decoded.uid)) {
      return Response.json({ error: "Acesso negado." }, { status: 403 })
    }
    return {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.email_verified,
      authTime: decoded.auth_time,
    }
  } catch {
    return Response.json({ error: "Sessão inválida ou expirada." }, { status: 401 })
  }
}
