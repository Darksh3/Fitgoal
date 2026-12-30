"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard, Users, Zap, TrendingUp, Settings, Wallet, ListTodo, X,
  Layers, Lightbulb, MessageSquare, Gift, ChartNoAxesCombined, ScanLine, Activity,
} from "lucide-react"

const navGroups = [
  {
    label: "Operação",
    items: [
      { label: "Visão geral", href: "/admin", icon: LayoutDashboard },
      { label: "Leads", href: "/admin/leads", icon: Zap },
      { label: "Usuários", href: "/admin/users", icon: Users },
      { label: "Pagamentos", href: "/admin/payments", icon: Wallet },
      { label: "Custos de IA", href: "/admin/ai-costs", icon: Activity },
      { label: "Planos", href: "/admin/plans", icon: ListTodo },
      { label: "Trial gratuito", href: "/admin/trial", icon: Gift },
    ],
  },
  {
    label: "Crescimento",
    items: [
      { label: "Funil", href: "/admin/funnel", icon: TrendingUp },
      { label: "Análise do quiz", href: "/admin/quiz-analytics", icon: ChartNoAxesCombined },
      { label: "Segmentos", href: "/admin/segments", icon: ScanLine },
    ],
  },
  {
    label: "Produto",
    items: [
      { label: "Jornada do quiz", href: "/admin/quiz-builder", icon: Layers },
      { label: "Estúdio de prompts", href: "/admin/prompt-studio", icon: Lightbulb },
      { label: "Feedback", href: "/admin/feedback", icon: MessageSquare },
      { label: "Configurações", href: "/admin/settings", icon: Settings },
    ],
  },
]

function isActiveRoute(pathname: string, href: string) {
  if (href === "/admin") return pathname === "/admin" || pathname === "/admin/dashboard"
  if (href === "/admin/users" && pathname === "/admin/users-detail") return true
  return pathname === href || pathname.startsWith(href + "/")
}

export function getAdminPageLabel(pathname: string) {
  return navGroups.flatMap(group => group.items).find(item => isActiveRoute(pathname, item.href))?.label || "Admin"
}

interface AdminSidebarProps {
  isOpen: boolean
  onClose: () => void
}

export function AdminSidebar({ isOpen, onClose }: AdminSidebarProps) {
  const pathname = usePathname()

  return (
    <aside
      id="admin-sidebar"
      className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-white/[0.07] bg-[#10121c] shadow-[12px_0_48px_rgba(0,0,0,0.18)] transition-[transform,visibility] duration-200 motion-reduce:transition-none lg:visible lg:translate-x-0 ${
        isOpen ? "visible translate-x-0" : "invisible -translate-x-full"
      }`}
    >
      <div className="flex h-[84px] shrink-0 items-center justify-between px-5">
        <Link href="/admin" onClick={onClose} className="group flex items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime-300">
          <div className="flex size-10 items-center justify-center rounded-[13px] bg-lime-300 text-[#142007] shadow-[0_0_26px_rgba(190,242,100,0.13)] transition group-hover:bg-lime-200">
            <span aria-hidden="true" className="text-xl font-black italic leading-none tracking-tight">F</span>
          </div>
          <div>
            <p className="text-[19px] font-bold leading-tight tracking-tight text-white">FitGoal<span className="text-lime-300">.</span></p>
            <p className="mt-0.5 text-[11px] font-medium text-slate-400">Admin</p>
          </div>
        </Link>
        <button
          type="button"
          aria-label="Fechar menu"
          onClick={onClose}
          className="rounded-lg p-2 text-slate-400 transition hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-lime-300 lg:hidden"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Navegação administrativa" className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 pb-6 pt-2">
        {navGroups.map(group => (
          <div key={group.label}>
            <h2 className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">{group.label}</h2>
            <ul className="space-y-1">
              {group.items.map(item => {
                const Icon = item.icon
                const isActive = isActiveRoute(pathname, item.href)
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onClose}
                      aria-current={isActive ? "page" : undefined}
                      className={`relative flex min-h-[42px] items-center gap-3 rounded-xl border px-3 py-2.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-lime-300 ${
                        isActive
                          ? "border-indigo-300/15 bg-gradient-to-r from-indigo-500/20 to-indigo-500/[0.06] text-white"
                          : "border-transparent text-slate-400 hover:bg-white/[0.045] hover:text-slate-100"
                      }`}
                    >
                      {isActive && <span aria-hidden="true" className="absolute inset-y-2.5 left-0 w-0.5 rounded-full bg-lime-300" />}
                      <Icon className={`size-[18px] shrink-0 ${isActive ? "text-lime-300" : "text-slate-500"}`} aria-hidden="true" />
                      {item.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  )
}
