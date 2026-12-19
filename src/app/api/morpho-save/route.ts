import { NextResponse } from "next/server";
import { CHAIN } from "@/config/chainProfile";
import type { UpstreamDegradationId } from "@/lib/multichainTrustEngine";
import { buildFreshnessWatermark } from "@/lib/server/trustAttestationSigner";

// api/morpho-save — server-side proxy to LIVE chain-480 (World Chain) Re7 USDC/WLD
// ERC-4626 vault rates + Merkl rewards, enriched with CSO freshnessWatermark
// (`maxReorgDepthBlocks: 64`) and explicit `degradedUpstream` tracking.
//
// Sources:
//   PRIMARY  Merkl v4 REST  GET https://api.merkl.xyz/v4/opportunities?chainId=480
//   FALLBACK Morpho GraphQL POST https://blue-api.morpho.org/graphql
//
// Laws: server-side proxy; CSP unchanged; FAIL CLOSED on total upstream failure ->
// rate="Live rate syncing" (never hardcoded rates, never false-quarantining user funds).

export const dynamic = "force-dynamic";

const MERKL_V4 = "https://api.merkl.xyz/v4/opportunities?chainId=480";
const MORPHO_GRAPHQL = "https://blue-api.morpho.org/graphql";
const CHAIN_ID = 480; // World Chain
const UPSTREAM_TIMEOUT_MS = 8_000;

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
  type?: string; identifier?: string; name?: string; status?: string; tvl?: number; address?: string;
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
  openApy: number | null; pohBoostedApy: number | null; pohBoostDelta: number;
  pohCapUnits: number; pohCampaignLive: boolean;
  netApy: number | null; dailyRewardsUsd: number | null; rewardsSymbol: string | null;
  source: "merkl" | "morpho";
}

async function fetchJson(url: string, init: RequestInit, timeoutMs = UPSTREAM_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWorldChainHeadBlock(): Promise<number | null> {
  try {
    const res = await fetchJson(
      CHAIN.rpcUrl,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
      },
      2500,
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: unknown };
    return typeof json?.result === "string" && /^0x[0-9a-fA-F]+$/.test(json.result)
      ? parseInt(json.result, 16)
      : null;
  } catch {
    return null;
  }
}

const POH_CAP_UNITS = 1000;

function merklToVaults(list: MerklOpp[]): SaveVault[] {
  const liveVaults = list.filter((o) => o.type === "MORPHOVAULT" && o.status === "LIVE" && o.identifier);
  const processors = list.filter(
    (o) => o.type === "ERC20LOGPROCESSOR" && o.status === "LIVE" && o.identifier,
  );
  return liveVaults.map((o) => {
    const asset = o.tokens?.find((t) => t.symbol === "USDC" || t.symbol === "WLD") ?? o.tokens?.[0];
    const vaultAddr = String(o.address ?? o.identifier ?? "").toLowerCase();
    const boost = processors.find((p) =>
      String(p.identifier ?? "").toLowerCase().startsWith(`${vaultAddr}worldchainid`),
    );
    const openApy =
      typeof o.totalApy === "number" ? o.totalApy : typeof o.apy === "number" ? o.apy : null;
    const boostDelta = boost
      ? typeof boost.totalApy === "number"
        ? boost.totalApy
        : typeof boost.apy === "number"
          ? boost.apy
          : 0
      : 0;
    const campaignLive = boostDelta > 0;
    return {
      id: o.identifier as string,
      chainId: CHAIN_ID,
      assetSymbol: asset?.symbol ?? null,
      assetAddress: asset?.address ?? null,
      decimals: asset?.decimals ?? null,
      totalAssetsUsd: typeof o.tvl === "number" ? o.tvl : null,
      apy: openApy,
      openApy,
      pohBoostedApy: campaignLive && openApy !== null ? openApy + boostDelta : openApy,
      pohBoostDelta: campaignLive ? boostDelta : 0,
      pohCapUnits: POH_CAP_UNITS,
      pohCampaignLive: campaignLive,
      netApy: typeof o.apy === "number" ? o.apy : null,
      dailyRewardsUsd: typeof o.dailyRewards === "number" ? o.dailyRewards : null,
      rewardsSymbol: o.rewardsRecord?.tokens?.[0]?.symbol ?? null,
      source: "merkl" as const,
    };
  });
}

export async function GET() {
  const [merklRes, morphoRes, headRes] = await Promise.allSettled([
    fetchJson(MERKL_V4, { method: "GET", headers: { accept: "application/json" } }),
    fetchJson(MORPHO_GRAPHQL, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: MORPHO_QUERY }),
    }),
    fetchWorldChainHeadBlock(),
  ]);

  let vaults: SaveVault[] = [];
  let primarySource: "merkl" | "morpho" | null = null;
  const degradedUpstream: UpstreamDegradationId[] = [];

  const worldChainHeadBlock = headRes.status === "fulfilled" ? headRes.value : null;
  if (worldChainHeadBlock === null) {
    degradedUpstream.push("world_chain_rpc");
  }

  let merklOk = false;
  if (merklRes.status === "fulfilled" && merklRes.value.ok) {
    try {
      const list = (await merklRes.value.json()) as MerklOpp[];
      const mv = merklToVaults(Array.isArray(list) ? list : []);
      if (mv.length) {
        vaults = mv;
        primarySource = "merkl";
        merklOk = true;
      }
    } catch { /* fall through to morpho */ }
  }
  if (!merklOk) {
    degradedUpstream.push("merkl_v4");
  }

  let morphoOk = false;
  if (morphoRes.status === "fulfilled" && morphoRes.value.ok) {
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
          dailyRewardsUsd: null, rewardsSymbol: null,
          openApy: typeof v.state?.apy === "number" ? v.state.apy : null,
          pohBoostedApy: null, pohBoostDelta: 0, pohCapUnits: 1000, pohCampaignLive: false,
          source: "morpho" as const,
        }));
      if (mv.length) {
        morphoOk = true;
        if (!vaults.length) {
          vaults = mv;
          primarySource = "morpho";
        }
      }
    } catch { /* fail closed below */ }
  }
  if (!morphoOk) {
    degradedUpstream.push("morpho_graphql");
  }

  const freshnessWatermark = buildFreshnessWatermark({
    worldChainHeadBlock,
    degradedUpstream,
  });

  if (!vaults.length) {
    return NextResponse.json(
      {
        ok: false,
        degraded: true,
        rate: "Live rate syncing",
        reason: "upstream_unavailable",
        asOfUtc: freshnessWatermark.asOfIso,
        freshnessWatermark,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      degraded: !merklOk,
      chainId: CHAIN_ID,
      rate: "live",
      vaults,
      source: primarySource,
      verified: "2026-12-14",
      asOfUtc: freshnessWatermark.asOfIso,
      freshnessWatermark,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=20, s-maxage=60, stale-while-revalidate=300",
      },
    },
  );
}
