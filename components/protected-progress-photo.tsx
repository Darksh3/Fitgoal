"use client"
import { useEffect, useState } from "react"
import type { User } from "firebase/auth"

export function ProtectedProgressPhoto({ src, user, alt, className }: { src?: string; user: User | null | undefined; alt: string; className?: string }) {
  const [resolved, setResolved] = useState<string | null>(null)
  const privatePhoto = !!src?.startsWith("/api/progress-photo/")
  useEffect(() => {
    let active = true
    let objectUrl: string | undefined
    setResolved(null)
    if (privatePhoto && user && src) {
      user.getIdToken().then(token => fetch(src, { headers: { Authorization: "Bearer " + token }, cache: "no-store" }))
        .then(response => { if (!response.ok) throw new Error(); return response.blob() })
        .then(blob => { if (active) { objectUrl = URL.createObjectURL(blob); setResolved(objectUrl) } })
        .catch(() => {})
    }
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [src, user, privatePhoto])
  const oldPublicUrl = !privatePhoto && typeof src === "string" && /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/progress-photos\//i.test(src) ? src : null
  return <img src={(privatePhoto ? resolved : oldPublicUrl) || "/placeholder.svg"} alt={alt} className={className} />
}
