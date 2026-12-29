"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export default function AdminLogin() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState("")
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setIsLoading(true)

    try {
      if (!email.trim()) {
        setError("Informe o email")
        return
      }

      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, email }),
        credentials: "include",
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "Email ou senha incorretos")
      }

      router.replace("/admin/dashboard")
      router.refresh()
    } catch (err: any) {
      setError(err.message || "Falha ao autenticar")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <main
      className="flex min-h-screen items-center justify-center bg-[#0c0e16] px-4 py-8 text-slate-100 sm:px-6"
      style={{ backgroundImage: "radial-gradient(ellipse at 20% 12%, rgba(74, 67, 181, 0.24), transparent 35rem), radial-gradient(ellipse at 90% 90%, rgba(39, 65, 121, 0.15), transparent 34rem)" }}
    >
      <div className="w-full max-w-[430px]">
        <div className="mb-8 flex items-center justify-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-[14px] bg-lime-300 text-[#142007] shadow-[0_0_30px_rgba(190,242,100,0.16)]">
            <span className="text-2xl font-black italic leading-none" aria-hidden="true">F</span>
          </div>
          <p className="text-2xl font-bold tracking-tight text-white">FitGoal<span className="text-lime-300">.</span></p>
        </div>

        <section
          className="rounded-[26px] border border-white/10 bg-[#141724]/90 p-6 shadow-[0_30px_100px_rgba(0,0,0,0.32)] backdrop-blur-xl sm:p-8"
          aria-labelledby="admin-login-title"
        >
          <div className="mb-7">
            <span className="mb-5 flex size-11 items-center justify-center rounded-xl border border-indigo-300/15 bg-indigo-400/10 text-indigo-200">
              <ShieldCheck className="size-6" aria-hidden="true" />
            </span>
            <h1 id="admin-login-title" className="text-[27px] font-bold leading-tight tracking-tight text-white">Acesso administrativo</h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">Entre com suas credenciais de administrador.</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email" className="text-sm font-medium text-slate-300">E-mail</Label>
              <Input
                id="email"
                type="email"
                placeholder="Seu e-mail administrativo"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 rounded-xl border-white/10 bg-[#0c0f19] text-base text-white placeholder:text-slate-600 focus-visible:border-lime-300/70 focus-visible:ring-lime-300/20 sm:text-sm"
                disabled={isLoading}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm font-medium text-slate-300">Senha</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Sua senha"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-12 rounded-xl border-white/10 bg-[#0c0f19] pr-12 text-base text-white placeholder:text-slate-600 focus-visible:border-lime-300/70 focus-visible:ring-lime-300/20 sm:text-sm"
                  disabled={isLoading}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(visible => !visible)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  aria-pressed={showPassword}
                  className="absolute inset-y-1 right-1 flex w-10 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white/5 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-lime-300"
                  disabled={isLoading}
                >
                  {showPassword ? <EyeOff className="size-[18px]" aria-hidden="true" /> : <Eye className="size-[18px]" aria-hidden="true" />}
                </button>
              </div>
            </div>

            {error && <div role="alert" className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-4 py-3 text-sm leading-relaxed text-rose-200">{error}</div>}

            <Button
              type="submit"
              className="h-12 w-full justify-center gap-2 rounded-xl bg-lime-300 text-[15px] font-bold text-[#142007] shadow-[0_7px_25px_rgba(190,242,100,0.10)] transition hover:bg-lime-200 focus-visible:ring-lime-300 disabled:opacity-60"
              disabled={isLoading}
              aria-busy={isLoading}
            >
              {isLoading ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" /> Autenticando...</> : <>Entrar <ArrowRight className="size-4" aria-hidden="true" /></>}
            </Button>
          </form>
        </section>
      </div>
    </main>
  )
}
