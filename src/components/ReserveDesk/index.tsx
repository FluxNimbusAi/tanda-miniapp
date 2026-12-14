"use client";

// U6-C World-Earn x Morpho TandaSave Dashboard (owner order gm_20261214 supersedes 0411).
// Replaces the old Reserve & Escrow Desk /create-redirector with a real
// Obsidian / Neon-Pink / Baby-Blue / Bitcoin-Orange earn dashboard wired to
// /api/morpho-save (server-side Morpho GraphQL proxy, chain-480 Re7 USDC/WLD
// ERC-4626 vaults + Merkl).
//
// Laws:
//   * NEVER hardcode 15%/18%/any APY — rates come from /api/morpho-save and fail
//     closed to "Live rate syncing" when upstream is null.
//   * Live on-chain writes gated behind NEXT_PUBLIC_SAVE_WRITES_LIVE === "true"
//     (default OFF until QA + owner "GO save-live"). Interactive PREVIEW states
//     render today; the write path is inert until the flag flips.
//   * World ID verified human protocol tier — never a paid boost.
//   * Non-custodial: "Powered by autonomous, non-custodial Morpho vaults on World Chain".

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createPublicClient, http, type Address } from "viem";
import { CHAIN } from "@/config/chainProfile";

const USDC = "0x79A02482A880bCE3F13e09Da970dC34db4CD24d1" as Address;
const WLD = "0x2cFc85d8E48F8EAB294be644d9E25C3030863003" as Address;
const client = createPublicClient({ transport: http(CHAIN.rpcUrl) });
const ERC20_BALANCE = [
  { name: "balanceOf", type: "function", stateMutability: "view",
    inputs: [{ name: "account", type: "address" }], outputs: [{ name: "", type: "uint256" }] },
] as const;

const WRITES_LIVE = process.env.NEXT_PUBLIC_SAVE_WRITES_LIVE === "true";

// Brand palette: Obsidian Black surface, Neon Pink accent, Baby Blue secondary, Bitcoin Orange tertiary.
const PINK = "#FF3B9A";
const BABY_BLUE = "#8FD0FF";
const ORANGE = "#F7931A";

type MorphoVault = {
  id?: string; chainId?: number; assetSymbol?: string | null; assetAddress?: string | null;
  decimals?: number | null; totalAssetsUsd?: number | null; apy?: number | null;
};
type MorphoResp = { ok: boolean; rate?: string; vaults?: MorphoVault[]; reason?: string };

function fmt(raw: bigint | null, decimals: number): string {
  if (raw === null) return "—";
  const v = Number(raw) / 10 ** decimals;
  return v >= 1000 ? v.toLocaleString(undefined, { maximumFractionDigits: 0 }) : v.toFixed(2);
}

export function ReserveDesk({ address }: { address?: string | null }) {
  const router = useRouter();
  const [tab, setTab] = useState<"deposit" | "withdraw" | "claim">("deposit");
  const [morpho, setMorpho] = useState<MorphoResp | null>(null);
  const [lookup, setLookup] = useState("");
  const [usdc, setUsdc] = useState<bigint | null>(null);
  const [wld, setWld] = useState<bigint | null>(null);
  const [apyOpen, setApyOpen] = useState(false);

  const loadBalances = useCallback(async (addr: string) => {
    try {
      const [u, w] = await Promise.all([
        client.readContract({ address: USDC, abi: ERC20_BALANCE, functionName: "balanceOf", args: [addr as Address] }),
        client.readContract({ address: WLD, abi: ERC20_BALANCE, functionName: "balanceOf", args: [addr as Address] }),
      ]);
      setUsdc(u); setWld(w);
    } catch { setUsdc(null); setWld(null); }
  }, []);

  useEffect(() => { if (address) void loadBalances(address); }, [address, loadBalances]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const r = await fetch("/api/morpho-save", { cache: "no-store" });
        const j = (await r.json()) as MorphoResp;
        if (!cancelled) setMorpho(j);
      } catch { if (!cancelled) setMorpho({ ok: false, rate: "Live rate syncing", reason: "fetch_error" }); }
    })();
    return () => { cancelled = true; };
  }, []);

  const usdcVault = morpho?.vaults?.find((v) => (v.assetSymbol ?? "").toUpperCase().includes("USDC"));
  const wldVault = morpho?.vaults?.find((v) => (v.assetSymbol ?? "").toUpperCase().includes("WLD"));
  // APY strictly from live vault data; null -> fail closed, never fabricated.
  const usdcApy = typeof usdcVault?.apy === "number" ? usdcVault.apy : null;
  const wldApy = typeof wldVault?.apy === "number" ? wldVault.apy : null;
  const rateLabel = (apy: number | null) => (apy === null ? "Live rate syncing" : `${apy.toFixed(2)}%`);

  return (
    <section
      data-testid="save-dashboard"
      className="mt-4 rounded-2xl border border-line p-4"
      style={{ background: "#0B0B0F" }}
      aria-label="TandaSave Earn Dashboard"
    >
      {/* ===== Portfolio Header ===== */}
      <div data-testid="save-portfolio-header" className="space-y-3">
        <div className="flex items-center gap-2">
          <span data-testid="save-chain-badge" className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{ border: `1px solid ${PINK}80`, color: PINK }}>{CHAIN.chipName}</span>
          <h2 className="text-sm font-bold" style={{ color: "#F5F5F7" }}>TandaSave · Earn</h2>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div data-testid="save-total-balance" className="rounded-xl p-3" style={{ border: "1px solid #26262e", background: "#141419" }}>
            <p className="text-[10px] uppercase tracking-wide" style={{ color: "#8a8a93" }}>Total Save Balance</p>
            {address ? (
              <p className="mt-1 text-base font-bold" style={{ color: "#F5F5F7" }}>
                {fmt(usdc, 6)} USDC · {fmt(wld, 18)} WLD
              </p>
            ) : (
              <div className="mt-1 flex items-center gap-1">
                <input data-testid="save-lookup-input" inputMode="text" value={lookup}
                  onChange={(e) => setLookup(e.target.value)} placeholder="@username or 0x"
                  aria-label="Balance lookup"
                  className="min-h-[36px] w-full rounded-lg px-2 text-xs"
                  style={{ border: "1px solid #26262e", background: "#0B0B0F", color: "#F5F5F7" }} />
                <button type="button" data-testid="save-lookup-go" disabled={!lookup}
                  onClick={() => { if (lookup) void loadBalances(lookup.startsWith("0x") ? lookup : lookup); }}
                  className="min-h-[36px] rounded-lg px-2 text-xs font-bold"
                  style={{ background: lookup ? PINK : "#26262e", color: lookup ? "#0B0B0F" : "#8a8a93" }}>Go</button>
              </div>
            )}
          </div>

          <div data-testid="save-total-apy" className="rounded-xl p-3" style={{ border: "1px solid #26262e", background: "#141419" }}>
            <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide" style={{ color: "#8a8a93" }}>
              Your Total APY
              <button type="button" data-testid="save-apy-info" aria-expanded={apyOpen}
                onClick={() => setApyOpen((v) => !v)}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px]"
                style={{ border: `1px solid ${BABY_BLUE}80`, color: BABY_BLUE }}>i</button>
            </p>
            <p className="mt-1 text-base font-bold" style={{ color: BABY_BLUE }}>
              {usdcApy === null && wldApy === null
                ? "Live rate syncing"
                : usdcApy !== null && wldApy !== null
                  ? `USDC ${usdcApy.toFixed(2)}% · WLD ${wldApy.toFixed(2)}%`
                  : `${(usdcApy ?? wldApy ?? 0).toFixed(2)}%`}
            </p>
            {apyOpen && (
              <p data-testid="save-apy-tooltip" className="mt-1 text-[10px]" style={{ color: "#8a8a93" }}>
                Variable rate from live Morpho vaults on World Chain. Rates fluctuate; not a guarantee.
              </p>
            )}
          </div>
        </div>

        <div data-testid="save-lifetime-earnings" className="grid grid-cols-2 gap-2">
          <div className="rounded-xl p-3" style={{ border: "1px solid #26262e", background: "#141419" }}>
            <p className="text-[10px] uppercase tracking-wide" style={{ color: "#8a8a93" }}>USDC/WLD Earned (Morpho)</p>
            <p className="mt-1 text-sm font-bold" style={{ color: ORANGE }}>Live rate syncing</p>
          </div>
          <div className="rounded-xl p-3" style={{ border: "1px solid #26262e", background: "#141419" }}>
            <p className="text-[10px] uppercase tracking-wide" style={{ color: "#8a8a93" }}>$TANDA Earned (stewardship)</p>
            <p className="mt-1 text-sm font-bold" style={{ color: PINK }}>Live rate syncing</p>
          </div>
        </div>
      </div>

      {/* ===== Action Tabs / Drawers ===== */}
      <div role="tablist" aria-label="Save actions" className="mt-4 flex gap-2">
        {([["deposit","Deposit"],["withdraw","Withdraw"],["claim","Claim Rewards"]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={`save-tab-${k}`}
            onClick={() => setTab(k)}
            className="min-h-[44px] flex-1 rounded-full px-3 text-xs font-bold"
            style={tab === k ? { background: PINK, color: "#0B0B0F" } : { border: "1px solid #26262e", background: "#141419", color: "#8a8a93" }}>
            {label}
          </button>
        ))}
      </div>

      <div data-testid={`save-action-${tab}`} className="mt-3 rounded-xl p-3" style={{ border: "1px solid #26262e", background: "#141419" }}>
        {tab === "deposit" && (
          <div className="space-y-2">
            <p className="text-xs" style={{ color: "#c9c9d1" }}>Deposit USDC or WLD into a non-custodial Morpho vault on World Chain.</p>
            <button type="button" data-testid="save-deposit-cta" disabled={!WRITES_LIVE}
              onClick={() => { if (WRITES_LIVE) router.push("/create?view=save-deposit"); }}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full text-sm font-bold"
              style={WRITES_LIVE ? { background: PINK, color: "#0B0B0F" } : { background: "#26262e", color: "#8a8a93" }}>
              {WRITES_LIVE ? "Deposit →" : "Deposit (preview — writes off until GO save-live)"}
            </button>
          </div>
        )}
        {tab === "withdraw" && (
          <div className="space-y-2">
            <p className="text-xs" style={{ color: "#c9c9d1" }}>Withdraw your reserve. Use Max for the full available balance.</p>
            <div className="flex items-center gap-2">
              <button type="button" data-testid="save-withdraw-max" disabled={!WRITES_LIVE}
                className="min-h-[36px] rounded-lg px-3 text-xs font-bold"
                style={WRITES_LIVE ? { border: `1px solid ${ORANGE}`, color: ORANGE } : { border: "1px solid #26262e", color: "#8a8a93" }}>Use Max</button>
              <span className="text-[10px]" style={{ color: "#8a8a93" }}>Liquidity note: vault withdrawals settle on World Chain.</span>
            </div>
            <button type="button" data-testid="save-withdraw-cta" disabled={!WRITES_LIVE}
              onClick={() => { if (WRITES_LIVE) router.push("/create?view=save-withdraw"); }}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full text-sm font-bold"
              style={WRITES_LIVE ? { background: PINK, color: "#0B0B0F" } : { background: "#26262e", color: "#8a8a93" }}>
              {WRITES_LIVE ? "Withdraw →" : "Withdraw (preview — writes off until GO save-live)"}
            </button>
          </div>
        )}
        {tab === "claim" && (
          <div className="space-y-2">
            <p className="text-xs" style={{ color: "#c9c9d1" }}>Claim rewards: WLD (Morpho/Merkl) + $TANDA (TandaSave stewardship).</p>
            <button type="button" data-testid="save-claim-cta" disabled={!WRITES_LIVE}
              onClick={() => { if (WRITES_LIVE) router.push("/create?view=save-claim"); }}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full text-sm font-bold"
              style={WRITES_LIVE ? { background: PINK, color: "#0B0B0F" } : { background: "#26262e", color: "#8a8a93" }}>
              {WRITES_LIVE ? "Claim Rewards →" : "Claim (preview — writes off until GO save-live)"}
            </button>
          </div>
        )}
      </div>

      {/* ===== Program Cards (live /api/morpho-save, fail closed) ===== */}
      <div className="mt-4 grid grid-cols-1 gap-2">
        <div data-testid="save-program-usdc" className="rounded-xl p-3" style={{ border: `1px solid ${BABY_BLUE}40`, background: "#141419" }}>
          <p className="text-xs font-bold" style={{ color: BABY_BLUE }}>Digital Dollars (USDC)</p>
          <p className="mt-1 text-[11px]" style={{ color: "#c9c9d1" }}>
            Re7 World Chain ERC-4626 vault · <span data-testid="save-usdc-rate" style={{ color: BABY_BLUE }}>{rateLabel(usdcApy)}</span>
          </p>
        </div>
        <div data-testid="save-program-wld" className="rounded-xl p-3" style={{ border: `1px solid ${ORANGE}40`, background: "#141419" }}>
          <p className="text-xs font-bold" style={{ color: ORANGE }}>Worldcoin (WLD)</p>
          <p className="mt-1 text-[11px]" style={{ color: "#c9c9d1" }}>
            World Chain ERC-4626 vault · Merkl rewards · <span data-testid="save-wld-rate" style={{ color: ORANGE }}>{rateLabel(wldApy)}</span>
          </p>
        </div>
      </div>

      {/* World ID human tier + Morpho acknowledgement + disclaimers */}
      <p data-testid="save-human-tier" className="mt-3 text-[11px]" style={{ color: "#8a8a93" }}>
        World ID verified human protocol tier — never a paid boost.
      </p>
      <p data-testid="save-morpho-ack" className="mt-1 text-[11px]" style={{ color: "#8a8a93" }}>
        Powered by autonomous, non-custodial Morpho vaults on World Chain.
      </p>
      <p data-testid="save-disclaimers" className="mt-2 text-[10px]" style={{ color: "#6a6a73" }}>
        Variable APY · smart-contract risk · non-custodial. Your funds stay under your control; nothing is a guaranteed yield.
      </p>

      {/* Subtle footer link — demoted escrow-split path */}
      <button type="button" data-testid="save-escrow-footer"
        onClick={() => router.push(`/create?amount=25&token=USDC`)}
        className="mt-3 inline-flex min-h-[36px] items-center text-[11px]"
        style={{ color: "#6a6a73" }}>
        Use funds for an escrow split →
      </button>
    </section>
  );
}