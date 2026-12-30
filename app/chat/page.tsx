import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import ChatInterface from "@/components/chat-interface"
import styles from "@/components/iza-chat.module.css"

export default function ChatPage() {
  return (
    <main className={styles.standalone}>
      <div className={styles.standaloneInner}>
        <Link href="/dashboard" className={styles.back}><ArrowLeft size={16} aria-hidden="true" /> Visão geral</Link>
        <ChatInterface />
      </div>
    </main>
  )
}
