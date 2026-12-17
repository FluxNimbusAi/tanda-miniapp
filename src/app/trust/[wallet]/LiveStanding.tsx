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
import type { FreshnessWatermark } from "@/lib/multichainTrustEngine";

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
  trustScore?: { score100?: number | null } | null;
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

  return (
    <div className="mt-1 flex w-full flex-col items-start gap-2">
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
        <Link
          href={`/create?to=${encodeURIComponent(wallet)}`}
          data-testid="trust-bureau-cta"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-sky-500 px-4 text-sm font-semibold text-white"
        >
          Start a Protected Split -&gt;
        </Link>
      ) : null}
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
              href={`https://wa.me/?text=${encodeURIComponent(`My TandaHBS Verified Freelancer trust score — https://fluxnimbusai.com/tandabill/trust/?wallet=${encodeURIComponent(wallet)}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              data-tap-tight
              data-testid="standing-badge-whatsapp"
              className="inline-flex h-8 items-center rounded-lg bg-[#172554] px-2.5 text-[11px] font-semibold text-[#DBEAFE]"
            >
              WhatsApp
            </a>
            <a
              href={`https://t.me/share/url?url=${encodeURIComponent(`https://fluxnimbusai.com/tandabill/trust/?wallet=${encodeURIComponent(wallet)}`)}&text=${encodeURIComponent("My TandaHBS Verified Freelancer trust score")}`}
              target="_blank"
              rel="noopener noreferrer"
              data-tap-tight
              data-testid="standing-badge-telegram"
              className="inline-flex h-8 items-center rounded-lg bg-[#3B82F6] px-2.5 text-[11px] font-semibold text-white"
            >
              Telegram
            </a>
            <a
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent("My TandaHBS Verified Freelancer trust score")}&url=${encodeURIComponent(`https://fluxnimbusai.com/tandabill/trust/?wallet=${encodeURIComponent(wallet)}`)}`}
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
