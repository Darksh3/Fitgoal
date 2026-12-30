"use client"

import { useEffect, useId, useRef, type ReactNode } from "react"
import { AlertCircle, Inbox, Loader2, RefreshCw, X, type LucideIcon } from "lucide-react"

export const adminPanel = "rounded-2xl border border-white/[0.08] bg-[#121521] shadow-[0_12px_36px_rgba(0,0,0,0.14)]"
export const adminInput = "w-full min-w-0 rounded-xl border border-white/10 bg-[#10121c] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
export const adminPrimary = "rounded-xl bg-lime-300 px-4 py-2.5 text-sm font-semibold text-[#172005] transition-colors hover:bg-lime-200 disabled:opacity-50"
export const adminSecondary = "rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-white/[0.08] disabled:opacity-50"

export function AdminPage({ title, description, actions, children }: { title: string; description?: string; actions?: ReactNode; children: ReactNode }) {
  return <section className="p-4 sm:p-6 lg:p-8 space-y-5 sm:space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0"><h1 className="text-[28px] sm:text-4xl font-semibold tracking-tight text-white">{title}</h1>{description && <p className="mt-1 text-sm leading-relaxed text-slate-400">{description}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
    {children}
  </section>
}

export function AdminNotice({ children, tone = "error", onRetry }: { children: ReactNode; tone?: "error" | "warning" | "success"; onRetry?: () => void }) {
  const color = tone === "error" ? "border-red-400/25 bg-red-500/10 text-red-200" : tone === "warning" ? "border-amber-400/25 bg-amber-500/10 text-amber-100" : "border-lime-300/20 bg-lime-500/10 text-lime-100"
  return <div role={tone === "error" ? "alert" : "status"} className={"flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm "+color}>
    <div className="flex min-w-0 items-start gap-2"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/><div className="min-w-0 break-words">{children}</div></div>
    {onRetry && <button type="button" onClick={onRetry} className={adminSecondary+" inline-flex shrink-0 items-center gap-2"}><RefreshCw className="h-4 w-4"/>Tentar novamente</button>}
  </div>
}

export function AdminLoading({ label = "Carregando dados..." }: { label?: string }) {
  return <div role="status" className={adminPanel+" flex min-h-32 items-center justify-center gap-3 p-6 text-sm text-slate-300"}><Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none text-indigo-300"/>{label}</div>
}

export function AdminEmpty({ title, description, action, icon: Icon = Inbox }: {title: string; description?: string; action?: ReactNode; icon?: LucideIcon}) {
  return <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
    <div className="mb-4 rounded-2xl border border-white/[0.08] bg-white/[0.04] p-3"><Icon className="h-6 w-6 text-indigo-300" aria-hidden/></div>
    <p className="text-base font-semibold text-white">{title}</p>
    {description && <p className="mt-1 max-w-md text-sm leading-relaxed text-slate-400">{description}</p>}
    {action && <div className="mt-5">{action}</div>}
  </div>
}

export function AdminMetric({ label, value, icon: Icon, detail }: { label: string; value: ReactNode; icon?: LucideIcon; detail?: string }) {
  return <div className={adminPanel+" min-w-0 p-4 sm:p-5"}>
    <div className="flex items-start justify-between gap-2"><span className="text-xs sm:text-sm leading-relaxed text-slate-400">{label}</span>{Icon && <span className="rounded-lg bg-indigo-400/10 p-2"><Icon aria-hidden className="h-4 w-4 text-indigo-300"/></span>}</div>
    <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums text-white break-words sm:text-3xl">{value}</p>
    {detail && <p className="mt-2 text-xs text-slate-400">{detail}</p>}
  </div>
}

export function AdminDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [])
  return <dialog ref={ref} aria-labelledby={titleId} onCancel={(event)=>{event.preventDefault(); onClose()}} className="m-auto w-[calc(100%-2rem)] max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-white/15 bg-[#151824] p-5 sm:p-6 text-white shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm">
    <header className="mb-5 flex items-center justify-between gap-3"><h2 id={titleId} className="text-xl font-semibold tracking-tight">{title}</h2><button type="button" aria-label="Fechar detalhes" onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white"><X className="h-5 w-5"/></button></header>
    {children}
  </dialog>
}

export function adminDate(value: unknown, dateTime = false): string {
  if (!value) return "—"
  let date: Date
  if (typeof value === "string" || typeof value === "number") date = new Date(value)
  else if (value instanceof Date) date = value
  else if (typeof value === "object" && value && ("seconds" in value || "_seconds" in value)) {
    const timestamp = value as { seconds?: number; _seconds?: number }
    date = new Date((timestamp.seconds ?? timestamp._seconds ?? NaN) * 1000)
  } else return "—"
  if (Number.isNaN(date.getTime())) return "—"
  return dateTime
    ? date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })
    : date.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
}

export function safeCsvCell(value: unknown): string {
  const text = String(value ?? "")
  return '"' + (/^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text).replace(/"/g, '""') + '"'
}
