// The HttpOnly session is intentionally inaccessible to browser JavaScript.
export async function isAdminAuthenticated(): Promise<boolean> {
  const response = await fetch("/api/admin/session", { credentials: "same-origin", cache: "no-store" })
  if (response.status === 401 || response.status === 403) return false
  if (!response.ok) throw new Error("Não foi possível verificar a sessão.")
  return (await response.json()).authenticated === true
}

export async function clearAdminToken(): Promise<void> {
  const response = await fetch("/api/admin/logout", { method: "POST", credentials: "same-origin", cache: "no-store" })
  if (!response.ok) throw new Error("Não foi possível encerrar a sessão.")
}
