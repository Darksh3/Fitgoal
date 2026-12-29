export async function POST() {
  return Response.json({ error: "Endpoint de diagnóstico desativado" }, { status: 410 })
}
