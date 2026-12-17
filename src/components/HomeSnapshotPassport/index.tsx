"use client";

import React, { useState } from "react";
import Link from "next/link";
import { TandaShieldCrest, type ShieldActorKind } from "@/components/TandaShieldCrest";
import { PhoneLaunchQrDialog, isDesktopBrowser } from "@/components/UnifiedAuthDock";
import { probeCapability } from "@/lib/capability";
import { signInAtIntent } from "@/lib/signInIntent";
import { buildWorldAppLaunch } from "@/lib/worldAppLaunch";

export interface PassportStandingSummary {
  address?: string | null;
  worldHandle?: string | null;
  verified?: boolean;
  quarantined?: boolean;
  bandId?: string;
  bandLabel?: string;
  score100?: number;
  humanCapUsdc?: number;
  guestCapUsdc?: number;
  settledBills?: number;
  compositeScore100?: number;
}

type SpecimenId = "b1" | "steward" | "hba";

interface SpecimenPreset {
  id: SpecimenId;
  tabTestId: string;
  tabLabel: string;
  bandId: string;
  bandLabel: string;
  actorKind: ShieldActorKind;
  pocActive: boolean;
  actorBadge: string;
  score100: number;
  comfortCap: string;
  kaizenStep: string;
}

const SPECIMEN_PRESETS: readonly SpecimenPreset[] = [
  {
    id: "b1",
    tabTestId: "specimen-tab-b1",
    tabLabel: "Newcomer B1",
    bandId: "B1",
    bandLabel: "Calm Starter",
    actorKind: "newcomer",
    pocActive: false,
    actorBadge: "Band B1 · Starter",
    score100: 50,
    comfortCap: "$50 Human / $25 Guest",
    kaizenStep: "Next step: Complete 1 World Chain split or verify World ID to unlock B2 ($250).",
  },
  {
    id: "steward",
    tabTestId: "specimen-tab-steward",
    tabLabel: "PoH + PoC Steward",
    bandId: "B4",
    bandLabel: "Verified Steward",
    actorKind: "poh",
    pocActive: true,
    actorBadge: "PoH world.org + PoC Crown",
    score100: 88,
    comfortCap: "$5,000 Human / $500 Guest",
    kaizenStep: "Next step: Review peer circles or export your signed passport badge.",
  },
  {
    id: "hba",
    tabTestId: "specimen-tab-hba",
    tabLabel: "Human-Backed Agent",
    bandId: "B2",
    bandLabel: "Sponsored HBA",
    actorKind: "hba",
    pocActive: true,
    actorBadge: "Human-Backed Agent (Sponsor)",
    score100: 74,
    comfortCap: "$250 HBA / $25 Standalone",
    kaizenStep: "Next step: Anchor your accountable human sponsor on Profile to unlock B2+.",
  },
] as const;

function shortAddr(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function HomeSnapshotPassport({
  signedIn,
  walletAddress,
  standing,
}: {
  signedIn: boolean;
  walletAddress?: string | null;
  standing?: PassportStandingSummary | null;
}) {
  const [specimen, setSpecimen] = useState<SpecimenId>("b1");
  const [claimBusy, setClaimBusy] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const launchUrl =
    buildWorldAppLaunch("/profile#standing-statement")?.universal ??
    "https://world.org/mini-app?app_id=app_d3f03e8bce15b7c4580069bf4ea882c2&path=%2Fprofile%23standing-statement";

  if (signedIn && walletAddress) {
    const quarantined = Boolean(standing?.quarantined);
    const bandId = standing?.bandId ?? "B1";
    const bandLabel = standing?.bandLabel ?? "Starter";
    const score = quarantined ? 0 : (standing?.score100 ?? 50);
    const verified = Boolean(standing?.verified);
    const settled = standing?.settledBills ?? 0;
    const actorKind: ShieldActorKind = quarantined ? "quarantined" : verified ? "poh" : "newcomer";
    const pocActive = !quarantined && settled > 0;
    const capText = quarantined
      ? "$0 Cap · Quarantined"
      : `$${(standing?.humanCapUsdc ?? 50).toLocaleString("en-US")} Human / $${(standing?.guestCapUsdc ?? 25).toLocaleString("en-US")} Guest`;
    const identity = standing?.worldHandle
      ? standing.worldHandle
      : shortAddr(standing?.address ?? walletAddress);
    const kaizenText = quarantined
      ? "Escrow exits and 72h self-rescue stay active. Review caution details below."
      : !verified
        ? "1-Step Kaizen: Verify World ID once to unlock Human-tier caps up to $15,000."
        : settled === 0
          ? "1-Step Kaizen: Complete your first protected split to activate Band B2 progression."
          : `1-Step Kaizen: ${settled} verified ${settled === 1 ? "split" : "splits"} on file. Open Profile to inspect your full badge.`;

    return (
      <article
        data-testid="home-snapshot-passport"
        aria-label="Personal TandaHBS Snapshot Passport"
        className="obsidian-passport-card mb-4 flex w-full flex-col justify-between gap-2.5 rounded-2xl p-4 sm:aspect-[1.586/1]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <TandaShieldCrest
              bandId={bandId}
              actorKind={actorKind}
              pocActive={pocActive}
              quarantined={quarantined}
              size={34}
            />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#38BDF8]">
                TandaHBS Passport · Live
              </div>
              <div className="truncate font-mono text-sm font-bold text-slate-50">
                {identity}
              </div>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
              quarantined
                ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
                : "border-[#10B981]/45 bg-[#10B981]/12 text-[#10B981]"
            }`}
          >
            {quarantined ? "Blocked ($0 Cap)" : `Band ${bandId} · ${bandLabel}`}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800/80 bg-[#070B14]/75 px-3 py-2 tabular-nums">
          <div>
            <div className="text-[10px] uppercase tracking-wide text-slate-400">Trust Score</div>
            <div className="font-mono text-lg font-bold text-slate-50">
              {score}
              <span className="text-xs font-normal text-slate-400">/100</span>
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wide text-slate-400">Comfort Cap</div>
            <div className="truncate text-xs font-semibold text-slate-100">{capText}</div>
          </div>
        </div>

        <div
          data-testid="passport-kaizen-unlock"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-2"
        >
          <p className="min-w-0 flex-1 text-[11px] leading-snug text-slate-300">{kaizenText}</p>
          <Link
            href={verified ? "/profile#standing-statement" : "/profile#worldid-verify"}
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-xl bg-[#38BDF8] px-3 text-xs font-bold text-[#070B14] hover:brightness-110"
            style={{ color: "#070B14" }}
          >
            {verified ? "Open Passport →" : "Verify PoH →"}
          </Link>
        </div>
      </article>
    );
  }

  const active = SPECIMEN_PRESETS.find((p) => p.id === specimen) ?? SPECIMEN_PRESETS[0];

  const handleClaimBadge = () => {
    if (probeCapability() === "plain" && isDesktopBrowser()) {
      setQrOpen(true);
      return;
    }
    setClaimBusy(true);
    void signInAtIntent("/profile#standing-statement").finally(() => setClaimBusy(false));
  };

  return (
    <article
      data-testid="home-snapshot-passport"
      aria-label="TandaHBS Snapshot Passport specimen preview"
      className="obsidian-passport-card mb-4 flex w-full flex-col justify-between gap-2.5 rounded-2xl p-4 sm:aspect-[1.586/1]"
    >
      <div
        role="tablist"
        aria-label="Passport standing specimens"
        className="obsidian-tablist grid grid-cols-3 gap-1 border-b border-slate-800/80"
      >
        {SPECIMEN_PRESETS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            data-tap-tight="true"
            data-testid={item.tabTestId}
            aria-selected={specimen === item.id}
            onClick={() => setSpecimen(item.id)}
            className="min-h-[44px] truncate px-1.5 text-center text-[11px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            {item.tabLabel}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        aria-label={active.tabLabel}
        className="flex flex-col gap-2"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <TandaShieldCrest
              bandId={active.bandId}
              actorKind={active.actorKind}
              pocActive={active.pocActive}
              size={34}
            />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#38BDF8]">
                Illustrative Passport · {active.bandLabel}
              </div>
              <div className="truncate text-sm font-bold text-slate-50">
                {active.actorBadge}
              </div>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-sky-400/40 bg-sky-400/10 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-sky-300">
            Band {active.bandId} · {active.score100}/100
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-[#070B14]/75 px-3 py-2 text-xs tabular-nums">
          <span className="font-semibold text-slate-200">Comfort: {active.comfortCap}</span>
          <span className="font-mono text-[10px] text-[#10B981]">$0 Fee · Privacy First</span>
        </div>

        <p className="text-[11px] leading-snug text-slate-300">{active.kaizenStep}</p>
      </div>

      <button
        type="button"
        data-cta
        data-testid="passport-claim-badge-cta"
        disabled={claimBusy}
        onClick={handleClaimBadge}
        className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-rose-500 px-4 text-sm font-bold text-[#070B14] transition hover:bg-rose-600 disabled:opacity-60"
      >
        {claimBusy ? "Opening sign-in…" : "Claim Your Free Wallet Badge →"}
      </button>

      {qrOpen && (
        <PhoneLaunchQrDialog
          open={qrOpen}
          url={launchUrl}
          onClose={() => setQrOpen(false)}
          title="Claim your TandaHBS badge"
        />
      )}
    </article>
  );
}

export default HomeSnapshotPassport;
