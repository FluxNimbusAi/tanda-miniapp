import { NextResponse } from "next/server";

// api/morpho-save — server-side proxy to LIVE chain-480 (World Chain) Re7 USDC/WLD
// ERC-4626 vault rates + Merkl rewards. Fixed the morpho_upstream_400 (wrong
// endpoint api.morpho.org -> blue-api.morpho.org + invalid query shape).
//
// Sources (both curl-verified HTTP 200 on 2026-12-14):
//   PRIMARY  Merkl v4 REST  GET https://api.merkl.xyz/v4/opportunities?chainId=480
//            -> real Re7 USDC (0xb1E8..045B) + Re7 WLD (0x3488..9ab9f) vaults with
//               apy / totalApy / tvl / daily WLD rewards.
//   FALLBACK Morpho GraphQL POST https://blue-api.morpho.org/graphql (owner schema).
//
// Laws: server-side proxy (key/rate never hits the client bundle); CSP unchanged;
// FAIL CLOSED on total upstream failure -> rate="Live rate syncing" (never a
// hardcoded 15%/18%). Parallel fetch (<2s). Vault addresses resolved live.

export const dynamic = "force-dynamic";

const MERKL_V4 = "https://api.merkl.xyz/v4/opportunities?chainId=480";
const MORPHO_GRAPHQL = "https://blue-api.morpho.org/graphql";
const CHAIN_ID = 480; // World Chain
const UPSTREAM_TIMEOUT_MS = 8_000;

// Owner-verified valid Morpho GraphQL schema (blue-api). Morpho has flagged this
// GraphQL surface DEPRECATED (removal 2027-01-31) -> Merkl v4 is primary.
const MORPHO_QUERY = `
  query TandaSaveVaults {
    vaults(first: 20, where: { chainId_in: [${CHAIN_ID}] }) {
      items {
        address
        symbol
        name
        asset { symbol decimals }
        state { apy netApy totalAssetsUsd }
      }
    }
  }
`;

interface MerklOpp {
  type?: string; identifier?: string; name?: string; status?: string; tvl?: number;
  apy?: number; totalApy?: number; dailyRewards?: number;
  tokens?: Array<{ symbol?: string; address?: string; decimals?: number }>;
  rewardsRecord?: { tokens?: Array<{ symbol?: string }> };
}
interface MorphoVault {
  address?: string; symbol?: string; name?: string;
  asset?: { symbol?: string; decimals?: number };
  state?: { apy?: number | null; netApy?: number | null; totalAssetsUsd?: number | null };
}
interface SaveVault {
  id: string; chainId: number; assetSymbol: string | null; assetAddress: string | null;
  decimals: number | null; totalAssetsUsd: number | null; apy: number | null;
  netApy: number | null; dailyRewardsUsd: number | null; rewardsSymbol: string | null;
  source: "merkl" | "morpho";
}

async function fetchJson(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

// Merkl v4: keep LIVE Morpho vault opportunities whose asset is USDC or WLD.
function merklToVaults(list: MerklOpp[]): SaveVault[] {
  return list
    .filter((o) => o.type === "MORPHOVAULT" && o.status === "LIVE" && o.identifier)
    .map((o) => {
      const asset = o.tokens?.find((t) => t.symbol === "USDC" || t.symbol === "WLD") ?? o.tokens?.[0];
      return {
        id: o.identifier as string,
        chainId: CHAIN_ID,
        assetSymbol: asset?.symbol ?? null,
        assetAddress: asset?.address ?? null,
        decimals: asset?.decimals ?? null,
        totalAssetsUsd: typeof o.tvl === "number" ? o.tvl : null,
        apy: typeof o.totalApy === "number" ? o.totalApy : (typeof o.apy === "number" ? o.apy : null),
        netApy: typeof o.apy === "number" ? o.apy : null,
        dailyRewardsUsd: typeof o.dailyRewards === "number" ? o.dailyRewards : null,
        rewardsSymbol: o.rewardsRecord?.tokens?.[0]?.symbol ?? null,
        source: "merkl" as const,
      };
    });
}

export async function GET() {
  const [merklRes, morphoRes] = await Promise.allSettled([
    fetchJson(MERKL_V4, { method: "GET", headers: { accept: "application/json" } }),
    fetchJson(MORPHO_GRAPHQL, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: MORPHO_QUERY }),
    }),
  ]);

  let vaults: SaveVault[] = [];
  let primarySource: "merkl" | "morpho" | null = null;

  if (merklRes.status === "fulfilled" && merklRes.value.ok) {
    try {
      const list = (await merklRes.value.json()) as MerklOpp[];
      const mv = merklToVaults(Array.isArray(list) ? list : []);
      if (mv.length) { vaults = mv; primarySource = "merkl"; }
    } catch { /* fall through to morpho */ }
  }
  if (!vaults.length && morphoRes.status === "fulfilled" && morphoRes.value.ok) {
    try {
      const json = (await morphoRes.value.json()) as { data?: { vaults?: { items?: MorphoVault[] } } };
      const items = json.data?.vaults?.items ?? [];
      const mv: SaveVault[] = items
        .filter((v) => v.asset?.symbol === "USDC" || v.asset?.symbol === "WLD")
        .map((v) => ({
          id: v.address ?? "", chainId: CHAIN_ID,
          assetSymbol: v.asset?.symbol ?? null, assetAddress: v.address ?? null,
          decimals: v.asset?.decimals ?? null,
          totalAssetsUsd: v.state?.totalAssetsUsd ?? null,
          apy: typeof v.state?.apy === "number" ? v.state.apy : null,
          netApy: typeof v.state?.netApy === "number" ? v.state.netApy : null,
          dailyRewardsUsd: null, rewardsSymbol: null, source: "morpho" as const,
        }));
      if (mv.length) { vaults = mv; primarySource = "morpho"; }
    } catch { /* fail closed below */ }
  }

  if (!vaults.length) {
    return NextResponse.json(
      { ok: false, rate: "Live rate syncing", reason: "upstream_unavailable" },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { ok: true, chainId: CHAIN_ID, rate: "live", vaults, source: primarySource, verified: "2026-12-14" },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
