"use client"

import { createContext, useContext, useEffect, useState, type ReactNode } from "react"

type InstallEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}
const InstallContext = createContext<{
  installed: boolean
  canPrompt: boolean
  install: () => Promise<void>
}>({ installed: false, canPrompt: false, install: async () => {} })

export function FitGoalInstallProvider({ children }: { children: ReactNode }) {
  const [event, setEvent] = useState<InstallEvent | null>(null)
  const [installed, setInstalled] = useState(false)
  useEffect(() => {
    const media = window.matchMedia("(display-mode: standalone)")
    const check = () => setInstalled(media.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)
    const before = (e: Event) => { e.preventDefault(); setEvent(e as InstallEvent) }
    const complete = () => { setEvent(null); setInstalled(true) }
    check()
    media.addEventListener?.("change", check)
    window.addEventListener("beforeinstallprompt", before)
    window.addEventListener("appinstalled", complete)
    return () => {
      media.removeEventListener?.("change", check)
      window.removeEventListener("beforeinstallprompt", before)
      window.removeEventListener("appinstalled", complete)
    }
  }, [])
  async function install() {
    if (!event) return
    const current = event
    setEvent(null)
    try {
      await current.prompt()
      await current.userChoice
      // appinstalled/standalone is the authoritative completion signal.
    } catch {
      // The browser may expire a pending prompt. Manual instructions remain available.
    }
  }
  return <InstallContext.Provider value={{ installed, canPrompt: Boolean(event), install }}>{children}</InstallContext.Provider>
}

export const useFitGoalInstall = () => useContext(InstallContext)
