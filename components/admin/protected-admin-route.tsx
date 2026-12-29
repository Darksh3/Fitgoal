"use client"

import { createContext, useContext, useEffect, useState } from "react"
import { useRouter, usePathname } from "next/navigation"
import { isAdminAuthenticated } from "@/lib/adminAuth"

const AdminSession = createContext(false)

function SessionBoundary({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [verifiedPath, setVerifiedPath] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let current = true
    setError(false)
    isAdminAuthenticated().then(ok => {
      if (!current) return
      if (ok) setVerifiedPath(pathname)
      else { setVerifiedPath(null); router.replace("/admin/login") }
    }).catch(() => { if (current) { setVerifiedPath(null); setError(true) } })
    return () => { current = false }
  }, [router, pathname, retry])

  if (error) return <div className="p-8 text-slate-100" role="alert">
    Não foi possível verificar sua sessão. <button className="underline" onClick={() => setRetry(n => n + 1)}>Tentar novamente</button>
  </div>
  if (verifiedPath !== pathname) return <div className="min-h-screen grid place-items-center bg-slate-950 text-slate-300" role="status">Verificando acesso...</div>
  return <AdminSession.Provider value={true}>{children}</AdminSession.Provider>
}
export function ProtectedAdminRoute({ children }: { children: React.ReactNode }) {
  const parentVerified = useContext(AdminSession)
  return parentVerified ? <>{children}</> : <SessionBoundary>{children}</SessionBoundary>
}
