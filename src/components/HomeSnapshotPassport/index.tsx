"use client";

import React, { useState } from "react";
import Link from "next/link";
import { getAddress } from "viem";
import { TandaShieldCrest, type ShieldActorKind } from "@/components/TandaShieldCrest";
import { PhoneLaunchQrDialog, isDesktopBrowser } from "@/components/UnifiedAuthDock";
import { probeCapability } from "@/lib/capability";
import { CANONICAL_B1_COMFORT_CAP, CANONICAL_POH_PLAIN_LABEL } from "@/lib/morphoRateSsot";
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
  eyebrow: string;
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
    tabLabel: "Starter B1",
    eyebrow: "Starter Passport",
    bandId: "B1",
    bandLabel: "Calm Starter",
    actorKind: "newcomer",
    pocActive: false,
    actorBadge: "Band B1 · Starter",
    score100: 50,
    comfortCap: CANONICAL_B1_COMFORT_CAP,
    kaizenStep: "Next step: Complete 1 World Chain split or verify World ID to unlock B2 ($250).",
  },
  {
    id: "steward",
    tabTestId: "specimen-tab-steward",
    tabLabel: "Human Steward",
    eyebrow: "Steward Passport",
    bandId: "B4",
    bandLabel: "Verified Steward",
    actorKind: "poh",
    pocActive: true,
    actorBadge: `${CANONICAL_POH_PLAIN_LABEL} + PoC`,
    score100: 88,
    comfortCap: "$5,000 Human / $500 Guest",
    kaizenStep: "Next step: Review peer circles or export your signed passport badge.",
  },
  {
    id: "hba",
    tabTestId: "specimen-tab-hba",
    tabLabel: "AI Agent",
    eyebrow: "Agent Passport",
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

function checksumShortAddr(addr: string): string {
  if (!addr) return "";
  try {
    const cs = getAddress(addr);
    return `${cs.slice(0, 6)}…${cs.slice(-4)}`;
  } catch {
    return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
  }
}

export function HomeSnapshotPassport({
  signedIn,
  walletAddress,
  standing,
  activeScanMode = false,
  scoreTestId,
  embedded = false,
  isPublicWhale = false,
  onResetSpecimen,
}: {
  signedIn: boolean;
  walletAddress?: string | null;
  standing?: PassportStandingSummary | null;
  activeScanMode?: boolean;
  scoreTestId?: string;
  embedded?: boolean;
  isPublicWhale?: boolean;
  onResetSpecimen?: () => void;
}) {
  const [specimen, setSpecimen] = useState<SpecimenId>("b1");
  const [claimBusy, setClaimBusy] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const launchUrl =
    buildWorldAppLaunch("/profile#standing-statement")?.universal ??
    "https://world.org/mini-app?app_id=app_d3f03e8bce15b7c4580069bf4ea882c2&path=%2Fprofile%23standing-statement";

  const showLivePassport = Boolean((signedIn && walletAddress) || (activeScanMode && standing));

  if (showLivePassport) {
    const subjectAddr = standing?.address ?? walletAddress ?? "";
    const isSelfSubject = Boolean(
      signedIn &&
        walletAddress &&
        subjectAddr &&
        subjectAddr.toLowerCase() === walletAddress.toLowerCase(),
    );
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
      : bandId === "B1"
        ? CANONICAL_B1_COMFORT_CAP
        : `$${(standing?.humanCapUsdc ?? 50).toLocaleString("en-US")} Verified ${bandId} / $${(standing?.guestCapUsdc ?? 25).toLocaleString("en-US")} Guest (up to $500)`;
    const identity = standing?.worldHandle
      ? standing.worldHandle
      : checksumShortAddr(subjectAddr);
    const kaizenText = quarantined
      ? "Escrow exits and 72h self-rescue stay active. Review caution details in Dossier."
      : isPublicWhale
        ? "High-traffic public wallet baseline: escrow remains active inside Band B1."
        : !isSelfSubject
          ? `Band ${bandId} · ${capText}. Read-only multi-chain standing.`
          : !verified
            ? "1-Step Kaizen: Verify World ID once to unlock Human-tier caps up to $15,000."
            : settled === 0
              ? "1-Step Kaizen: Complete your first protected split to activate Band B2 progression."
              : `1-Step Kaizen: ${settled} verified ${settled === 1 ? "split" : "splits"} on file. Open Profile to inspect your full badge.`;

    const shellClass = embedded
      ? "obsidian-tonal-well flex w-full flex-col justify-between gap-3 rounded-xl p-4"
      : "obsidian-passport-card flex w-full flex-col justify-between gap-3 rounded-2xl p-4 sm:aspect-[1.586/1]";

    return (
      <article
        data-testid="home-snapshot-passport"
        aria-label="Personal TandaHBS Snapshot Passport"
        className={shellClass}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <TandaShieldCrest
              bandId={bandId}
              actorKind={actorKind}
              pocActive={pocActive}
              quarantined={quarantined}
              size={34}
            />
            <div className="min-w-0">
              <div className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.12em] text-[#38BDF8]">
                {isSelfSubject || !activeScanMode ? "TandaHBS Passport" : "Scanned Standing"}
              </div>
              <div className="truncate font-mono text-sm font-bold text-slate-50">
                {identity}
              </div>
            </div>
          </div>
          <span
            className={`shrink-0 whitespace-nowrap font-mono text-[11px] font-bold tabular-nums ${
              quarantined
                ? "text-rose-300"
                : isPublicWhale
                  ? "text-sky-300"
                  : "text-[#F59E0B]"
            }`}
          >
            {quarantined
              ? "Blocked ($0 Cap)"
              : isPublicWhale
                ? "Info · Public Wallet"
                : `Band ${bandId} · ${bandLabel}`}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 border-y border-slate-800/70 py-2.5 tabular-nums">
          <div>
            <div className="text-[10px] uppercase tracking-wide text-slate-400">Trust Score</div>
            <div className="font-mono text-lg font-bold text-slate-50">
              <span data-testid={scoreTestId}>{score}</span>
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
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <p className="min-w-0 flex-1 text-[11px] leading-snug text-slate-300">{kaizenText}</p>
          {isSelfSubject || (signedIn && !activeScanMode) ? (
            <Link
              href={verified ? "/profile#standing-statement" : "/profile#worldid-verify"}
              className="obsidian-btn-quiet inline-flex min-h-[44px] shrink-0 items-center rounded-xl px-3.5 text-xs font-semibold text-sky-200"
            >
              {verified ? "Open Passport →" : "Verified Human · PoH →"}
            </Link>
          ) : onResetSpecimen ? (
            <button
              type="button"
              data-tap-tight="true"
              onClick={onResetSpecimen}
              className="obsidian-btn-quiet inline-flex min-h-[44px] shrink-0 items-center rounded-xl px-3.5 text-xs font-semibold text-slate-200"
            >
              Preview Tiers
            </button>
          ) : null}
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

  const specimenShellClass = embedded
    ? "obsidian-tonal-well flex w-full flex-col justify-between gap-3 rounded-xl p-4"
    : "obsidian-passport-card flex w-full flex-col justify-between gap-3 rounded-2xl p-4 sm:aspect-[1.586/1]";

  return (
    <article
      data-testid="home-snapshot-passport"
      aria-label="TandaHBS Snapshot Passport specimen preview"
      className={specimenShellClass}
    >
      <div
        role="tablist"
        aria-label="Passport standing specimens"
        className="obsidian-tablist flex flex-nowrap items-center justify-between gap-1 border-b border-slate-800/80"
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
            className="min-h-[44px] whitespace-nowrap px-1 text-center text-[10.5px] sm:px-2 sm:text-[11px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            {item.tabLabel}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        aria-label={active.tabLabel}
        className="flex flex-col gap-2.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <TandaShieldCrest
              bandId={active.bandId}
              actorKind={active.actorKind}
              pocActive={active.pocActive}
              size={34}
            />
            <div className="min-w-0">
              <div className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.12em] text-[#38BDF8]">
                {active.eyebrow}
              </div>
              <div className="truncate text-sm font-bold text-slate-50">
                {active.actorBadge}
              </div>
            </div>
          </div>
          <span className="shrink-0 whitespace-nowrap font-mono text-[11px] font-bold tabular-nums text-sky-300">
            Band {active.bandId} · {active.score100}/100
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-slate-800/70 py-2 text-xs tabular-nums">
          <span className="font-semibold text-slate-200">Comfort: {active.comfortCap}</span>
          <span className="font-mono text-[10px] text-[#10B981]">$0 Fee · Privacy First</span>
        </div>

        <p className="text-[11px] leading-snug text-slate-300">{active.kaizenStep}</p>
      </div>

      <button
        type="button"
        data-tap-tight="true"
        data-testid="passport-claim-badge-cta"
        disabled={claimBusy}
        onClick={handleClaimBadge}
        className="obsidian-btn-quiet inline-flex min-h-[48px] w-full items-center justify-center rounded-xl px-4 text-xs font-semibold text-slate-100 disabled:opacity-60"
      >
        {claimBusy ? "Opening sign-in…" : "Claim Free Wallet Badge →"}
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
