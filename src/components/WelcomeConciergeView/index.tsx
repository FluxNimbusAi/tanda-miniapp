"use client";

import { useId, useState } from "react";
import Link from "next/link";
import type { CeLocale } from "@/lib/ceKaizenAirlock";
import type { WelcomeDoor } from "@/lib/userConcierge";
import { UserConciergeCard } from "@/components/UserConciergeCard";

export interface WelcomeConciergeViewProps {
  door: WelcomeDoor;
  who: string | null;
  lang: CeLocale;
  signedIn: boolean;
  userHandle: string | null;
  walletAddress: string | null;
}

interface QuickStandingResult {
  address: string;
  worldHandle: string | null;
  bandId: string;
  bandLabel: string;
  humanCapUsdc: number;
  guestCapUsdc: number;
  trustScore100: number | null;
  trustBureauUrl: string;
  verdict: string;
}

const PEER_INPUT_RE = /^(0x[a-fA-F0-9]{40}|@?[a-zA-Z0-9][a-zA-Z0-9_.-]{0,31})$/;

export function WelcomeConciergeView({
  door,
  who,
  lang,
  signedIn,
  userHandle,
  walletAddress,
}: WelcomeConciergeViewProps) {
  const baseId = useId();
  const [peerInput, setPeerInput] = useState(who ? `@${who}` : "");
  const [peerTouched, setPeerTouched] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupResult, setLookupResult] = useState<QuickStandingResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const trimmedPeer = peerInput.trim();
  const peerInputInvalid =
    peerTouched && trimmedPeer.length > 0 && !PEER_INPUT_RE.test(trimmedPeer);

  async function onCheckTrust(e: React.FormEvent) {
    e.preventDefault();
    setPeerTouched(true);
    setLookupError(null);
    setLookupResult(null);
    if (!trimmedPeer || !PEER_INPUT_RE.test(trimmedPeer)) {
      setLookupError("Enter a World @username or a 42-character 0x wallet address.");
      return;
    }
    setLookingUp(true);
    try {
      const res = await fetch(
        `/api/hbs-standing?q=${encodeURIComponent(trimmedPeer)}`,
        { signal: AbortSignal.timeout(6000) },
      );
      const data = (await res.json().catch(() => null)) as
        | {
            error?: string;
            address?: string;
            worldHandle?: string | null;
            band?: { id?: string; label?: string; humanCapUsdc?: number; guestCapUsdc?: number };
            trustScore?: { score100?: number };
            trustBureauUrl?: string;
            fairEscrowGuideline?: { verdict?: string };
          }
        | null;
      if (!res.ok || !data?.address || !data.band) {
        setLookupError(
          data?.error ?? "Unable to load that TandaHBS standing record right now.",
        );
        return;
      }
      setLookupResult({
        address: data.address,
        worldHandle: data.worldHandle ?? null,
        bandId: data.band.id ?? "B1",
        bandLabel: data.band.label ?? "Starter",
        humanCapUsdc: Number(data.band.humanCapUsdc ?? 50),
        guestCapUsdc: Number(data.band.guestCapUsdc ?? 25),
        trustScore100:
          typeof data.trustScore?.score100 === "number"
            ? data.trustScore.score100
            : null,
        trustBureauUrl:
          data.trustBureauUrl ??
          `https://fluxnimbusai.com/tandabill/trust/?lang=${lang}&q=${encodeURIComponent(trimmedPeer)}`,
        verdict:
          data.fairEscrowGuideline?.verdict ??
          "Zero custody escrow with claimSettlement() and 72h refundExpired().",
      });
    } catch {
      setLookupError("Connection timed out while checking TandaHBS Trust — try again.");
    } finally {
      setLookingUp(false);
    }
  }

  const peerHintId = `${baseId}-peer-hint`;
  const peerErrId = `${baseId}-peer-err`;
  const prefillQuery = who ? `&to=${encodeURIComponent(`@${who}`)}` : "";

  return (
    <div className="flex w-full flex-col gap-4">
      <nav
        aria-label="Breadcrumbs"
        data-testid="welcome-breadcrumbs"
        className="flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center font-medium text-sky-400 underline-offset-4 hover:underline"
        >
          ← Back to Home
        </Link>
        <Link
          href="/proofs"
          className="inline-flex min-h-[44px] items-center font-medium text-sky-400 underline-offset-4 hover:underline"
        >
          Live Explorer →
        </Link>
      </nav>

      <header className="rounded-2xl border border-card-edge/40 bg-surface p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-400">
          {who ? `@${who} invited you` : "Two Open Front Doors · World Chain 480"}
        </p>
        <h1 className="mt-1 text-lg font-bold text-foreground" data-testid="welcome-heading">
          {door === "trust"
            ? "Check Any Peer on TandaHBS Trust"
            : door === "tandabill"
              ? "Split Group Bills Safely on TandaBill"
              : "Welcome to TandaBill & TandaHBS Trust"}
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
          Everything here works with zero lock-in: $0.00 (0 bps) live MVP fee, 5-minute exact-amount Permit2 approvals, pull payouts via{" "}
          <code className="text-sky-300">claimSettlement()</code>, and automatic 72-hour self-rescue via{" "}
          <code className="text-sky-300">refundExpired()</code>.
        </p>
      </header>

      <section
        aria-labelledby={`${baseId}-doors-heading`}
        className="grid gap-3"
        data-testid="welcome-dual-doors"
      >
        <h2 id={`${baseId}-doors-heading`} className="sr-only">
          Choose a door
        </h2>

        {/* Door 1: TandaBill Escrow Splits */}
        <article
          data-testid="welcome-door-tandabill"
          className={`rounded-2xl border p-4 ${
            door === "tandabill" || door === "both"
              ? "border-action-edge/70 bg-surface"
              : "border-white/10 bg-surface"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-foreground">Door 1 · TandaBill Escrow Splits</h3>
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              $0.00 Fee · 72h Self-Rescue
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            Lock shared expenses in an isolated per-bill contract. Both Verified Humans (50–15,000 USDC) and Guest / BiStander friends (25–500 USDC) receive equal escrow safety.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Link
              href={`/try?invited=1&lang=${lang}`}
              data-testid="welcome-try-cta"
              style={{ color: "var(--background)" }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-rose-500 px-4 text-xs font-bold text-background"
            >
              Try 60s Interactive Guide
            </Link>
            <Link
              href={`/create?preset=micro${prefillQuery}`}
              data-testid="welcome-create-cta"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 text-xs font-semibold text-sky-300"
            >
              {who ? `Start 0.02 USDC Split w/ @${who}` : "Create 0.02 USDC Micro-Split"}
            </Link>
          </div>
        </article>

        {/* Door 2: TandaHBS 6-Chain Trust Standing */}
        <article
          data-testid="welcome-door-trust"
          className={`rounded-2xl border p-4 ${
            door === "trust" || door === "both"
              ? "border-card-edge/70 bg-surface"
              : "border-white/10 bg-surface"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-foreground">Door 2 · TandaHBS 6-Chain Trust</h3>
            <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
              Zero-Wallet Check
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            Verify any World @username or 0x wallet across 6 EVM chains before splitting funds. Resetting to a fresh wallet yields 0 advantage.
          </p>

          <form onSubmit={(e) => void onCheckTrust(e)} className="mt-3 flex flex-col gap-2">
            <label htmlFor={`${baseId}-peer-input`} className="text-xs font-semibold text-foreground">
              Inspect a peer or inviter
            </label>
            <p id={peerHintId} className="text-[11px] text-slate-400">
              Format: @username or 0x followed by 40 hex characters.
            </p>
            <div className="flex gap-2">
              <input
                id={`${baseId}-peer-input`}
                type="text"
                value={peerInput}
                onChange={(e) => setPeerInput(e.target.value)}
                onBlur={() => setPeerTouched(true)}
                placeholder="@alice or 0x..."
                aria-invalid={peerInputInvalid ? "true" : "false"}
                aria-describedby={
                  peerInputInvalid ? `${peerHintId} ${peerErrId}` : peerHintId
                }
                data-testid="welcome-trust-input"
                className="min-w-0 flex-1 rounded-xl text-xs"
              />
              <button
                type="submit"
                data-btn-tone="sky"
                disabled={lookingUp}
                data-testid="welcome-trust-submit"
                className="min-h-[44px] shrink-0 rounded-xl px-4 text-xs font-bold"
              >
                {lookingUp ? "Checking…" : "Check Standing"}
              </button>
            </div>
            {peerInputInvalid && (
              <p id={peerErrId} className="text-xs text-rose-400">
                Error: Enter a valid World @username or 42-character 0x address.
              </p>
            )}
          </form>

          {lookupError && (
            <p role="alert" data-testid="welcome-trust-error" className="mt-2 text-xs text-rose-400">
              {lookupError}
            </p>
          )}

          {lookupResult && (
            <div
              data-testid="welcome-trust-result"
              className="mt-3 rounded-xl border border-sky-500/30 bg-surface-2 p-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  {lookupResult.worldHandle ?? `${lookupResult.address.slice(0, 8)}…${lookupResult.address.slice(-4)}`}
                </span>
                <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                  {lookupResult.bandId} · {lookupResult.bandLabel}
                </span>
              </div>
              <p className="mt-1.5 text-slate-300">{lookupResult.verdict}</p>
              <p className="mt-1 font-mono text-[11px] text-slate-400">
                Human cap {lookupResult.humanCapUsdc.toLocaleString("en-US")} USDC · Guest cap {lookupResult.guestCapUsdc.toLocaleString("en-US")} USDC
                {lookupResult.trustScore100 !== null
                  ? ` · 6-Chain Score ${lookupResult.trustScore100}/100`
                  : ""}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <a
                  href={lookupResult.trustBureauUrl}
                  target="_blank"
                  rel="noreferrer"
                  data-testid="welcome-trust-bureau-link"
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 text-xs font-semibold text-sky-300"
                >
                  Open Full Trust Bureau Report →
                </a>
              </div>
            </div>
          )}
        </article>
      </section>

      <UserConciergeCard
        variant="welcome"
        initialDoor={door}
        initialLocale={lang}
        invitedBy={who}
        verified={signedIn}
        walletAddress={walletAddress}
        userHandle={userHandle}
      />
    </div>
  );
}
