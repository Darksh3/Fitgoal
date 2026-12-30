// Retire the old direct-card route. No card PAN/CVV may pass through the
// FitGoal server: checkout uses the provider-hosted Asaas invoice page.
export const dynamic = "force-dynamic"
export async function POST() {
  return Response.json({ error: "Cartão disponível apenas pela página segura Asaas.", code: "LEGACY_CARD_DISABLED" }, {
    status: 410, headers: { "Cache-Control": "no-store" },
  })
}
