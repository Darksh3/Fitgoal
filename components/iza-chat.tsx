"use client"

import FloatingChat from "./floating-chat"

/** Legacy entry point. All Hal interactions now use the authenticated, read-only
 * conversation; plan changes are separately confirmed user actions, never automatic. */
export default function IzaChat(_props: { onNewAnalysis?: (analysis: unknown) => void }) {
  return <FloatingChat />
}
