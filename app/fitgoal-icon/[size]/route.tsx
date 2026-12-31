// Keep existing installed-app and bookmarked icon URLs compatible.
export async function GET(request: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params
  if (!["180", "192", "512"].includes(size)) return new Response("Not found", { status: 404 })
  return Response.redirect(new URL("/brand/app-icon-" + size + ".png", request.url), 307)
}
