// Owner Wave-12B P0: app.tandabill.world /api/og?bill=X serves the canonical
// 1200x630 settled-card PNG from the shared OG renderer (fluxnimbusai-web /api/og).
// Data law: every figure originates from the OG renderer's own receipt-backed dataset;
// unknown bill -> 404, never a fake. Same cache posture as upstream.
const UPSTREAM = "https://fluxnimbusai-web.vercel.app/api/og";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const bill = (u.searchParams.get("bill") || "").toUpperCase();
  if (!/^[A-Z0-9]{1,12}$/.test(bill)) {
    return new Response(JSON.stringify({ error: "no settled bill by that id" }), { status: 404, headers: { "content-type": "application/json" } });
  }
  const res = await fetch(`${UPSTREAM}?bill=${bill}`, {
    cache: "no-store",
    headers: { accept: "image/png" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    return new Response(JSON.stringify({ error: "no settled bill by that id" }), { status: 404, headers: { "content-type": "application/json" } });
  }
  return new Response(await res.arrayBuffer(), {
    status: 200,
    headers: {
      "content-type": "image/png",
      "cache-control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
