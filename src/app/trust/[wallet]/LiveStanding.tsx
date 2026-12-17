"use client";

// Wave U1 (#415, Card T2/D1) + CSO Category-4 Anti-False-Quarantine Upgrade:
// Live Bureau Card standing island.
// Laws:
//   1) A truly quarantined subject (`standing.quarantined === true`, or explicit
//      non-degraded `score === 0`) must NEVER be offered "Start a Protected Split".
//   2) Upstream World ID / Chain-480 RPC / indexer lag (`degraded === true` or
//      `freshnessWatermark.degradedUpstream.length > 0`) must NEVER falsely brand
//      an honest wallet "Quarantined ($0 Cap)" — render an honest degraded-sync
//      notice instead while preserving B1 starter standing.
import { useEffect, useState } from "react";
import Link from "next/link";
import type {
  FairnessAuditResult,
  FreshnessWatermark,
  HistoricInsightsResult,
  TwoPartTrustResult,
} from "@/lib/multichainTrustEngine";

type Standing = {
  address?: string;
  worldHandle?: string | null;
  quarantined?: boolean;
  // CSO-P0-01/P1-02a: server-derived PoH verification + caution flags.
  verified?: boolean;
  cautionIndicators?: unknown[] | null;
  degraded?: boolean;
  freshnessWatermark?: FreshnessWatermark | null;
  bandId?: string | null;
  bandLabel?: string | null;
  band?: { id?: string; label?: string; humanCapUsdc?: number; guestCapUsdc?: number } | null;
  trustScore100?: number | null;
  trustScore?: {
    score100?: number | null;
    assurance01?: number | null;
    ci90Halfwidth?: number | null;
  } | null;
  twoPartScore?: TwoPartTrustResult["twoPartScore"] | null;
  historicInsights?: HistoricInsightsResult | null;
  internalRewards?: TwoPartTrustResult["internalRewards"] | null;
  multichainScan?: TwoPartTrustResult["multichainScan"] | null;
  fairnessAudit?: FairnessAuditResult | null;
};

export function LiveStanding({ wallet }: { wallet: string }) {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [standing, setStanding] = useState<Standing | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [bandId, setBandId] = useState<string | null>(null);
  const [bandLabel, setBandLabel] = useState<string | null>(null);
  const [asOf, setAsOf] = useState<string | null>(null);
  // G1-F (decree t_9d121222): Verified Freelancer Escrow Badge copy feedback.
  const [badgeCopied, setBadgeCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    (async () => {
      try {
        const res = await fetch(
          `/api/hbs-standing?q=${encodeURIComponent(wallet)}`,
          { signal: ctrl.signal },
        );
        if (!res.ok) throw new Error(`status ${res.status}`);
        const data = (await res.json()) as Standing;
        if (cancelled) return;
        const s =
          typeof data.trustScore100 === "number"
            ? data.trustScore100
            : typeof data.trustScore?.score100 === "number"
              ? data.trustScore.score100
              : null;
        setStanding(data);
        setScore(s);
        setBandId(data.bandId ?? data.band?.id ?? null);
        setBandLabel(data.bandLabel ?? data.band?.label ?? null);
        setAsOf(data.freshnessWatermark?.asOfIso ?? new Date().toISOString());
        setState("ok");
      } catch {
        if (!cancelled) setState("error");
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [wallet]);

  if (state === "loading") {
    return (
      <div className="mt-1" data-testid="trust-bureau-loading">
        <p className="text-xs text-slate-400">Loading live standing…</p>
      </div>
    );
  }
  if (state === "error") {
    return (
      <div className="mt-1" data-testid="trust-bureau-error">
        <p role="alert" className="text-xs text-rose-300">
          Live standing unavailable. Open TandaBill and run the scan to
          refresh this card.
        </p>
      </div>
    );
  }

  const degradedFeeds = standing?.freshnessWatermark?.degradedUpstream ?? [];
  const isDegraded = standing?.degraded === true || degradedFeeds.length > 0;
  // Anti-False-Quarantine Law: never treat upstream sync lag as a $0 quarantine veto.
  const quarantined =
    standing?.quarantined === true ||
    (standing?.quarantined === undefined && !isDegraded && score !== null && score === 0);

  // CSO-P1-02a (card t_9d121251): [Copy Verified Freelancer Escrow Badge] is
  // gated STRICTLY to B2+ (humanCap >= $250), PoH-verified (server-derived
  // verified_human), non-caution and non-quarantined wallets — a 0-tx B1
  // burner must NEVER render or copy the Verified Freelancer badge.
  const freelancerBadgeEligible =
    !quarantined &&
    (standing?.band?.humanCapUsdc ?? 0) >= 250 &&
    standing?.verified === true &&
    (standing?.cautionIndicators?.length ?? 0) === 0;

  const ciHalf =
    typeof standing?.trustScore?.ci90Halfwidth === "number"
      ? standing.trustScore.ci90Halfwidth
      : typeof standing?.fairnessAudit?.ci90Halfwidth === "number"
        ? standing.fairnessAudit.ci90Halfwidth
        : null;
  const assurance01 =
    typeof standing?.trustScore?.assurance01 === "number"
      ? standing.trustScore.assurance01
      : null;
  const conformalLcb =
    !quarantined && score !== null && ciHalf !== null
      ? Math.max(0, Number((score - ciHalf).toFixed(1)))
      : null;

  const tp = standing?.twoPartScore ?? null;
  const hi = standing?.historicInsights ?? null;
  const ir = standing?.internalRewards ?? null;
  const mc = standing?.multichainScan ?? null;
  const shareReportUrl = `https://fluxnimbusai.com/tandabill/trust/?wallet=${encodeURIComponent(
    standing?.worldHandle ?? wallet,
  )}`;

  return (
    <div className="mt-1 flex w-full flex-col items-start gap-2.5">
      {isDegraded && !quarantined ? (
        <div
          role="status"
          data-testid="trust-bureau-degraded-banner"
          className="w-full rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-xs text-amber-200"
        >
          <p className="font-semibold">Upstream telemetry syncing (starter standing preserved)</p>
          <p className="mt-0.5 text-[11px] text-amber-100/85">
            {degradedFeeds.includes("world_usernames") || degradedFeeds.includes("world_id_service")
              ? "World ID / directory lookup is experiencing temporary lag — your starter B1 escrow standing ($50 Human / $25 Guest) remains active."
              : "Network history feeds are syncing — your starter B1 escrow standing ($50 Human / $25 Guest) remains active with zero false quarantine."}
          </p>
        </div>
      ) : null}
      {standing?.worldHandle ? (
        <p className="text-xs text-slate-400">
          World ID:{" "}
          <span className="font-semibold text-slate-200">
            {standing.worldHandle}
          </span>
        </p>
      ) : null}
      {score !== null && (!isDegraded || score > 0 || quarantined) ? (
        <div className="flex flex-wrap items-center gap-2">
          <p
            className="text-sm text-slate-300"
            data-testid="trust-bureau-score"
          >
            TandaHBS Wallet Trust Score:{" "}
            <span
              className={
                quarantined ? "font-bold text-rose-300" : "font-bold text-sky-300"
              }
            >
              {score}/100
            </span>
            {quarantined ? (
              <span className="text-xs font-semibold text-rose-300">
                {" "}
                · Quarantined ($0 Cap)
              </span>
            ) : bandId || bandLabel ? (
              <span className="text-xs text-slate-400">
                {" "}
                · {bandId ?? ""}
                {bandLabel ? ` ${bandLabel}` : ""}
              </span>
            ) : null}
          </p>
          {!quarantined && (
            <span
              data-testid="trust-bureau-conformal-lcb"
              className="inline-flex items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-emerald-300"
            >
              {conformalLcb !== null
                ? `Conformal LCB ${conformalLcb}/100${
                    assurance01 !== null ? ` · Assurance ${Math.round(assurance01 * 100)}%` : ""
                  }`
                : assurance01 !== null && assurance01 > 0.15
                  ? `Conformal LCB · Assurance ${Math.round(assurance01 * 100)}%`
                  : "Conformal LCB · Calm B1 Prior"}
            </span>
          )}
        </div>
      ) : (
        <p className="text-xs text-slate-400">
          {isDegraded
            ? "Starter B1 first trust standing active while live feeds finish syncing."
            : "TandaHBS score not published for this subject yet."}
        </p>
      )}
      {asOf && state === "ok" ? (
        <p className="text-[10px] text-slate-500" data-testid="trust-bureau-asof">
          Live standing as of {asOf}
          {typeof standing?.freshnessWatermark?.worldChainHeadBlock === "number"
            ? ` · World Chain #${standing.freshnessWatermark.worldChainHeadBlock} (reorg guard ${standing.freshnessWatermark.maxReorgDepthBlocks} blocks)`
            : ""}
        </p>
      ) : null}
      {state === "ok" ? (
        <span
          className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[10px] font-medium text-sky-200"
          data-testid="trust-bureau-attestation-badge"
        >
          EIP-712 Signed Standing Attestation · {"<"}1ms checkout verify
        </span>
      ) : null}

      {/* Wave U1: Permanently expanded 8-Subcategory Breakdown, 4-Horizon Cadence & $TANDA Index (above CTAs) */}
      {tp && (
        <div
          data-testid="standing-deep-breakdown"
          className="w-full space-y-2.5 rounded-xl border border-sky-500/25 bg-slate-900/60 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-xs font-bold text-sky-300">
              8-Subcategory Breakdown, 4-Horizon Cadence &amp; $TANDA Index
            </span>
            <span className="text-[10px] font-semibold text-amber-300">
              $TANDA never buys or affects TandaHBS standing
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-lg border border-sky-500/25 bg-slate-950/60 p-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-sky-300">
                <span>Part I · Cross-Chain Hygiene</span>
                <span className="font-mono">{tp.part1WalletUsage.score100}/100</span>
              </div>
              <div className="mt-2 space-y-1.5">
                {tp.part1WalletUsage.subcategories.map((sub) => (
                  <div key={sub.id} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-200">{sub.label}</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {sub.score100}/100 · {sub.tier}
                      </span>
                    </div>
                    <progress className="hbs-meter" max={100} value={sub.score100} aria-label={sub.label} />
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-lg border border-rose-500/25 bg-slate-950/60 p-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-rose-300">
                <span>Part II · Chain-480 Escrow Reliability</span>
                <span className="font-mono text-emerald-300">{tp.part2TandaBillUsage.score100}/100</span>
              </div>
              <div className="mt-2 space-y-1.5">
                {tp.part2TandaBillUsage.subcategories.map((sub) => (
                  <div key={sub.id} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-200">{sub.label}</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {sub.score100}/100 · {sub.tier}
                      </span>
                    </div>
                    <progress className="hbs-meter" max={100} value={sub.score100} aria-label={sub.label} />
                  </div>
                ))}
              </div>
            </div>
          </div>
          {hi?.cadence480?.available && (
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <div className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1">
                <div className="text-[10px] text-slate-400">1y+ Prior</div>
                <div className="font-mono text-xs font-bold tabular-nums text-slate-100">{hi.cadence480.prior1y}</div>
              </div>
              <div className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1">
                <div className="text-[10px] text-slate-400">90d-1y</div>
                <div className="font-mono text-xs font-bold tabular-nums text-slate-100">{hi.cadence480.window90_365d}</div>
              </div>
              <div className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1">
                <div className="text-[10px] text-slate-400">30d-90d</div>
                <div className="font-mono text-xs font-bold tabular-nums text-slate-100">{hi.cadence480.window30_90d}</div>
              </div>
              <div className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1">
                <div className="text-[10px] text-slate-400">Last 30d</div>
                <div className="font-mono text-xs font-bold tabular-nums text-sky-300">{hi.cadence480.window0_30d}</div>
              </div>
            </div>
          )}
          {ir && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-slate-200">
              <span className="font-semibold text-amber-300">
                Composite {ir.compositeScore100}/100 · Band {ir.internalBand}:
              </span>{" "}
              {ir.synthesisNote}
            </div>
          )}
        </div>
      )}

      {/* Wave U1: Permanently expanded 6-Chain Live Proof (above CTAs) */}
      {mc && mc.networks.length > 0 && (
        <div
          data-testid="standing-multichain-proof"
          className="w-full space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
            <span className="font-bold text-sky-300">
              Free · 6 Chains Scanned · Balances Stay Private ({mc.chainsActive}/{mc.chainsScanned} active ·{" "}
              {mc.totalVerifiedTxs.toLocaleString("en-US")} verified transfers)
            </span>
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300">
              {hi?.accountArchitecture && (
                <span className="rounded-full border border-sky-500/30 bg-slate-950/70 px-2 py-0.5">
                  {hi.accountArchitecture}
                </span>
              )}
              {typeof standing?.freshnessWatermark?.worldChainHeadBlock === "number" && (
                <span className="font-mono text-slate-400">
                  Finalized #480:{standing.freshnessWatermark.worldChainHeadBlock}
                </span>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {mc.networks.map((n) => (
              <div
                key={n.key}
                className={`rounded-lg border p-2 text-xs ${
                  n.eip7702Delegated
                    ? "border-rose-500/50 bg-rose-500/10"
                    : n.active
                      ? "border-emerald-500/40 bg-emerald-500/10"
                      : "border-slate-800 bg-slate-950/60"
                }`}
              >
                <div className="text-[10px] text-slate-400">
                  {n.pohRoot ? `PoH Root · ${n.chainId}` : `Chain ${n.chainId}`}
                </div>
                <div className="font-semibold text-slate-100">{n.name}</div>
                <div className="mt-0.5 font-mono text-[11px] text-sky-300">
                  {n.eip7702Delegated
                    ? "7702 Caution"
                    : !n.reachable
                      ? "Offline fallback"
                      : n.active
                        ? `${(n.txCount ?? 0).toLocaleString("en-US")} tx`
                        : "0 tx"}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {quarantined ? (
        <div
          className="rounded-xl border border-rose-500/50 bg-rose-500/15 p-3"
          data-testid="trust-bureau-quarantine"
        >
          <p className="text-sm font-bold text-rose-300">Blocked $0 Cap</p>
          <p className="mt-1 text-xs text-slate-300">
            Registry veto — TandaHBS score is 0. Split CTAs are disabled for
            this subject.
          </p>
        </div>
      ) : score !== null && score > 0 ? (
        <div
          data-testid="standing-wiifm-strip"
          aria-label="Recommended next steps"
          className="grid w-full grid-cols-1 gap-2 sm:grid-cols-3"
        >
          <Link
            href={`/create?to=${encodeURIComponent(wallet)}`}
            data-testid="trust-bureau-cta"
            data-tap-tight="true"
            className="inline-flex h-9 min-h-[36px] items-center justify-center rounded-lg border border-[#38BDF8] bg-[#0C2D48] px-3 text-xs font-bold text-[#38BDF8]"
          >
            Split in Escrow →
          </Link>
          <Link
            href="/save"
            data-testid="standing-cta-tandasave"
            data-tap-tight="true"
            className="inline-flex h-9 min-h-[36px] items-center justify-center rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/12 px-3 text-xs font-bold text-[#38BDF8]"
          >
            Earn on TandaSave →
          </Link>
          <Link
            href="/profile#worldid-verify"
            data-testid="standing-cta-tanda-verify"
            data-tap-tight="true"
            className="inline-flex h-9 min-h-[36px] items-center justify-center rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/12 px-3 text-xs font-bold text-[#38BDF8]"
          >
            Verify &amp; Earn $TANDA →
          </Link>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-tap-tight="true"
          data-testid="standing-copy-protected-link"
          onClick={() => {
            void navigator.clipboard?.writeText(shareReportUrl).catch(() => {});
            setLinkCopied(true);
            setTimeout(() => setLinkCopied(false), 2000);
          }}
          className="inline-flex h-9 min-h-[36px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-slate-200"
        >
          {linkCopied ? "Link copied ✓" : "Copy Protected Link"}
        </button>
        <button
          type="button"
          data-tap-tight="true"
          data-testid="standing-native-share"
          onClick={() => {
            void (async () => {
              if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
                try {
                  await navigator.share({
                    title: "TandaHBS Trust Standing",
                    text: "Verified 6-chain escrow standing receipt (balances stay private).",
                    url: shareReportUrl,
                  });
                  return;
                } catch {
                  /* sheet dismissed */
                }
              }
              void navigator.clipboard?.writeText(shareReportUrl).catch(() => {});
              setLinkCopied(true);
              setTimeout(() => setLinkCopied(false), 2000);
            })();
          }}
          className="inline-flex h-9 min-h-[36px] items-center justify-center rounded-lg border border-sky-500/40 bg-slate-900 px-3 text-xs font-semibold text-sky-300"
        >
          Share Standing
        </button>
      </div>

      {/* CSO-P1-02a (card t_9d121251): Copy Verified Freelancer Escrow Badge —
          gated strictly to B2+ (humanCap >= $250), PoH-verified, non-caution
          and non-quarantined wallets (0-tx B1 burners never render/copy). */}
      {freelancerBadgeEligible ? (
        <div className="flex flex-col gap-1.5" data-testid="standing-freelancer-badge">
          <button
            type="button"
            data-testid="standing-badge-copy"
            onClick={() => {
              const badgeMd = `[![TandaHBS](https://fluxnimbusai.com/api/trust-og?wallet=${encodeURIComponent(wallet)})](https://fluxnimbusai.com/tandabill/trust/?wallet=${encodeURIComponent(wallet)})`;
              void navigator.clipboard?.writeText(badgeMd).catch(() => {});
              setBadgeCopied(true);
              setTimeout(() => setBadgeCopied(false), 2200);
            }}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 text-xs font-bold text-emerald-300"
          >
            {badgeCopied ? "Badge copied ✓" : "Copy Verified Freelancer Escrow Badge"}
          </button>
          <div className="flex flex-wrap justify-center gap-1.5" data-testid="standing-share-chips">
            <a
              href={`https://t.me/share/url?url=${encodeURIComponent(shareReportUrl)}&text=${encodeURIComponent("Verified TandaHBS escrow standing receipt")}`}
              target="_blank"
              rel="noopener noreferrer"
              data-tap-tight
              data-testid="standing-badge-telegram"
              className="inline-flex h-8 items-center rounded-lg bg-[#3B82F6] px-2.5 text-[11px] font-semibold text-white"
            >
              Telegram
            </a>
            <a
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent("Verified TandaHBS escrow standing receipt")}&url=${encodeURIComponent(shareReportUrl)}`}
              target="_blank"
              rel="noopener noreferrer"
              data-tap-tight
              data-testid="standing-badge-x"
              className="inline-flex h-8 items-center rounded-lg bg-[#93C5FD] px-2.5 text-[11px] font-semibold text-[#0B0D12]"
            >
              X
            </a>
          </div>
        </div>
      ) : null}
    </div>
  );
}
