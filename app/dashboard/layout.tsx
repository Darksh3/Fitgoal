import type React from "react"
import FloatingChat from "@/components/floating-chat"

const DashboardLayout = ({ children }: { children: React.ReactNode }) => {
  return (
    <div>
      <main>{children}</main>
      <FloatingChat />
    </div>
  )
}

export default DashboardLayout
