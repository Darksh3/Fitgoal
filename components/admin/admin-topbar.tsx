"use client"

import { AdminNotifications } from "@/components/admin/admin-notifications"
import { useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { LogOut, ShieldCheck, Menu, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { clearAdminToken } from "@/lib/adminAuth"
import { getAdminPageLabel } from "@/components/admin/admin-sidebar"

interface AdminTopbarProps {
  onToggleSidebar: () => void
  sidebarOpen: boolean
}

export function AdminTopbar({ onToggleSidebar, sidebarOpen }: AdminTopbarProps) {
  const router = useRouter()
  const pathname = usePathname()
  const [logoutError, setLogoutError] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const handleLogout = async () => {
    setLogoutError(false); setLoggingOut(true)
    try { await clearAdminToken(); router.replace("/admin/login"); router.refresh() }
    catch { setLogoutError(true) } finally { setLoggingOut(false) }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.065] bg-[#0e1019]/90 backdrop-blur-xl">
      <div className="mx-auto flex min-h-[72px] max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarOpen ? "Fechar menu" : "Abrir menu"}
            aria-expanded={sidebarOpen}
            aria-controls="admin-sidebar"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.035] text-slate-200 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-lime-300 lg:hidden"
          >
            <Menu className="size-5" aria-hidden="true" />
          </button>
          <p className="truncate text-sm font-semibold text-slate-100 sm:text-[15px]">{getAdminPageLabel(pathname)}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <AdminNotifications pathname={pathname}/>
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-full border border-indigo-300/15 bg-indigo-400/10">
              <ShieldCheck className="size-[17px] text-indigo-200" aria-hidden="true" />
            </div>
            <span className="hidden text-xs font-medium text-slate-300 sm:block">Administrador</span>
          </div>
          <span className="mx-1 hidden h-6 w-px bg-white/10 sm:block" aria-hidden="true" />
          <Button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            aria-label="Sair da conta administrativa"
            variant="ghost"
            size="sm"
            className="h-9 gap-2 rounded-lg px-2.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-300 focus-visible:ring-lime-300 sm:px-3"
          >
            {loggingOut ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <LogOut className="size-4" aria-hidden="true" />}
            <span className="hidden sm:inline">{loggingOut ? "Saindo..." : "Sair"}</span>
          </Button>
        </div>
      </div>
      {logoutError && <p role="alert" className="mx-auto max-w-[1600px] px-4 pb-3 text-sm text-rose-300 sm:px-6 lg:px-8">Não foi possível sair. Tente novamente.</p>}
    </header>
  )
}
