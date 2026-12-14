import { permanentRedirect } from "next/navigation";

type RawSearchParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined): string | null => {
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === "string" && s.trim().length > 0 ? s.trim() : null;
};

// U6-C (owner 12-14, card t_9d121030): Trust Studio eliminated — the Trust
// Scan lives on Home at #wallet-trust-showcase. /trust 308s there; when a
// subject rides along (?q= / ?handle= / ?username= / ?address= / ?inspect=)
// it maps onto the scanner's ?scan= deep-link law so copied share links
// keep their subject. The native /trust/[wallet] Bureau Card route is
// untouched (SHIP #402 read-only cards); the config-level 308 in
// next.config.ts fires at the edge for client nav.
export default async function TrustRedirect({
  searchParams,
}: {
  searchParams?: Promise<RawSearchParams>;
}) {
  const sp = (await searchParams) ?? {};
  const circleWallets = first(sp.wallets) ?? first(sp.seats) ?? first(sp.to);
  if (circleWallets) {
    permanentRedirect(`/?to=${encodeURIComponent(circleWallets)}#wallet-trust-showcase`);
  }
  const subject =
    first(sp.q) ??
    first(sp.handle) ??
    first(sp.username) ??
    first(sp.address) ??
    first(sp.inspect);
  if (subject) {
    permanentRedirect(`/?scan=${encodeURIComponent(subject)}#wallet-trust-showcase`);
  }
  permanentRedirect("/#wallet-trust-showcase");
}
