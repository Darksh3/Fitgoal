import { ImageResponse } from "next/og"

export async function GET(_request: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: rawSize } = await params
  if (!["180", "192", "512"].includes(rawSize)) return new Response("Not found", { status: 404 })
  const size = Number(rawSize)
  return new ImageResponse(
    <div style={{
      display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center",
      background: "#0c131d",
    }}>
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        width: size * .65, height: size * .65, borderRadius: size * .16,
        background: "linear-gradient(145deg, #d7ff72, #a8e938)", color: "#101810",
        fontSize: size * .29, fontWeight: 800, letterSpacing: -size * .035, paddingRight: size * .026,
      }}>FG</div>
    </div>,
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400, stale-while-revalidate=86400" } },
  )
}
