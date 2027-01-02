"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import type { User } from "firebase/auth"
import { useAuth } from "@/lib/firebaseClient"
import IzaConversation, { IzaMark } from "./iza-conversation"
import styles from "./iza-chat.module.css"

function FloatingIza({ user }: { user: User }) {
  const [open, setOpen] = useState(false)
  const path = usePathname()
  const dialog = useRef<HTMLDialogElement>(null)
  const launcher = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener("openFloatingChat", show)
    return () => window.removeEventListener("openFloatingChat", show)
  }, [])
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
    if (!open && dialog.current?.open) dialog.current?.close()
  }, [open])
  const close = () => setOpen(false)

  return (
    <>
      <button
        ref={launcher}
        type="button"
        className={`${styles.launcher} ${path === "/dashboard/dados" ? styles.launcherAboveSave : ""}`}
        onClick={() => setOpen(true)}
        aria-label="Conversar com o Hal, assistente do FitGoal"
        aria-haspopup="dialog"
        aria-expanded={open}
        hidden={open}
      >
        <IzaMark />
        <span><strong>Hal</strong><small>Assistente IA</small></span>
      </button>
      <dialog
        ref={dialog}
        className={styles.chatDialog}
        aria-label="Conversa com o Hal"
        onCancel={e => {
          e.preventDefault()
          close()
        }}
        onClose={() => { setOpen(false); launcher.current?.focus() }}
        onClick={e => {
          if (e.target === e.currentTarget) {
            const bounds = e.currentTarget.getBoundingClientRect()
            if (e.clientX < bounds.left || e.clientX > bounds.right || e.clientY < bounds.top || e.clientY > bounds.bottom) close()
          }
        }}
      >
        <IzaConversation user={user} active={open} onClose={close} />
      </dialog>
    </>
  )
}

export default function FloatingChat() {
  const { user, loading } = useAuth()
  if (loading || !user) return null
  return <FloatingIza key={user.uid} user={user} />
}
