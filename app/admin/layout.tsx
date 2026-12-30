"use client"

import { useEffect, useState } from "react"
import { AdminSidebar } from "@/components/admin/admin-sidebar"
import { AdminTopbar } from "@/components/admin/admin-topbar"
import { ProtectedAdminRoute } from "@/components/admin/protected-admin-route"
import { usePathname } from "next/navigation"
import "./admin-theme.css"

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const pathname = usePathname()

  useEffect(() => { setSidebarOpen(false) }, [pathname])

  useEffect(() => {
    if (!sidebarOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSidebarOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [sidebarOpen])

  if (pathname === "/admin/login") return children

  return (
    <ProtectedAdminRoute>
      <div
        data-admin-shell
        className="flex min-h-screen bg-[#0c0e16] text-slate-100"
        style={{ backgroundImage: "radial-gradient(ellipse at 90% 0%, rgba(74, 68, 174, 0.10), transparent 34rem)" }}
      >
        <AdminSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <div className="flex min-w-0 flex-1 flex-col lg:ml-64">
          <AdminTopbar onToggleSidebar={() => setSidebarOpen(open => !open)} sidebarOpen={sidebarOpen} />
          <main id="admin-main" className="min-w-0 flex-1 overflow-x-auto">
            <div className="mx-auto w-full max-w-[1600px]">
              {children}
            </div>
          </main>
        </div>

        {sidebarOpen && (
          <button
            type="button"
            aria-label="Fechar navegação administrativa"
            tabIndex={-1}
            className="fixed inset-0 z-40 bg-[#06070d]/75 backdrop-blur-[2px] lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}
      </div>
    </ProtectedAdminRoute>
  )
}
