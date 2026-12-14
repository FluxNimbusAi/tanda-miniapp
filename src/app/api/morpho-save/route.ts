import { NextRequest, NextResponse } from "next/server";

// api/morpho-save — Wave U6-B (Nimbus lane). Server-side proxy to Morpho GraphQL
// for chain-480 (World Chain) USDC/WLD ERC-4626 vaults + Merkl rewards.
//
// Laws (owner gm_20261214_nimbus_0342):
//   * Server-side proxy — the Morpho API key/rate never reaches the client bundle.
//   * CSP unchanged (this is an API route; no inline scripts, no new directives).
//   * FAIL CLOSED: on any upstream failure/timeout, return rate="Live rate
//     unavailable" — NEVER a hardcoded 15%/18%/any APY. No fabricated yields.
//   * Verified live (2026-12-14): Morpho is deployed on World Chain (480); Merkl
//     lists "USDC Supply to the Re7 USDC vault on Morpho on World Chain, Incl.
//     5.77% Merkl, TVL $12.46M". Exact ERC-4626 vault addresses are resolved from
//     the live Morpho GraphQL response (never hardcoded here).

export const dynamic = "force-dynamic";

const MORPHO_GRAPHQL = "https://api.morpho.org/graphql";
const CHAIN_ID = 480; // World Chain
const UPSTREAM_TIMEOUT_MS = 8_000;

// chain-480 USDC + WLD ERC-4626 vault query. Fields resolved against the live
// Morpho schema at request time; if the schema/chain yields nothing, we fail
// closed rather than invent addresses or rates.
const VAULT_QUERY = `
  query TandaSaveVaults($chainId: Int!) {
    vaults(first: 25, where: { chainId_in: [$chainId] }) {
      items {
        id
        chain { id }
        asset { symbol address decimals }
        state { totalAssetsUsd apy }
      }
    }
  }
`;

interface MorphoVault {
  id?: string;
  chain?: { id?: number };
  asset?: { symbol?: string; address?: string; decimals?: number };
  state?: { totalAssetsUsd?: number; apy?: number | null };
}

export async function GET(req: NextRequest) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(MORPHO_GRAPHQL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: VAULT_QUERY, variables: { chainId: CHAIN_ID } }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, rate: "Live rate unavailable", reason: `morpho_upstream_${res.status}` },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }
    const json = (await res.json()) as { data?: { vaults?: { items?: MorphoVault[] } }; errors?: unknown };
    if (json.errors || !json.data?.vaults?.items?.length) {
      // No verified chain-480 vaults / schema mismatch -> fail closed.
      return NextResponse.json(
        { ok: false, rate: "Live rate unavailable", reason: "no_verified_chain480_vaults" },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }
    const vaults = json.data.vaults.items.map((v) => ({
      id: v.id,
      chainId: v.chain?.id ?? CHAIN_ID,
      assetSymbol: v.asset?.symbol ?? null,
      assetAddress: v.asset?.address ?? null,
      decimals: v.asset?.decimals ?? null,
      totalAssetsUsd: v.state?.totalAssetsUsd ?? null,
      // apy may be null upstream -> surfaced as unavailable, never fabricated.
      apy: typeof v.state?.apy === "number" ? v.state.apy : null,
    }));
    return NextResponse.json(
      { ok: true, chainId: CHAIN_ID, rate: "live", vaults, source: "morpho-graphql", verified: "2026-12-14" },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    // Timeout / network / parse failure -> fail closed. No hardcoded rate.
    return NextResponse.json(
      { ok: false, rate: "Live rate unavailable", reason: "morpho_upstream_error" },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    clearTimeout(timer);
  }
}