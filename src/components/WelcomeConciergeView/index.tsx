"use client";

import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { VALID_CE_LOCALES, type CeLocale } from "@/lib/ceKaizenAirlock";
import {
  CULTURAL_SPLIT_PRESETS,
  TANDAHBS_BAND_SCALE,
  WELCOME_UI_COPY,
  buildWelcomePath,
  rehearseGroupSplit,
  writeConciergeMemory,
  type CulturalPresetId,
  type WelcomeDoor,
} from "@/lib/userConcierge";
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
  isCaution: boolean;
  cautionLabel: string | null;
}

const PEER_INPUT_RE = /^(0x[a-fA-F0-9]{40}|@?[a-zA-Z0-9][a-zA-Z0-9_.-]{0,31})$/;
const SETTLED_PROOF_WALLET = "0xc0901cfd785c31dcb7c4f93620f46ead11910222";
const LOCALE_SHORT: Record<CeLocale, string> = {
  en: "EN",
  es: "ES",
  pt: "PT",
  id: "ID",
};

export function WelcomeConciergeView({
  door,
  who,
  lang,
  signedIn,
  userHandle,
  walletAddress,
}: WelcomeConciergeViewProps) {
  const baseId = useId();
  const [activeLang, setActiveLang] = useState<CeLocale>(lang);

  // Door 1: Interactive group split rehearsal
  const [activePreset, setActivePreset] = useState<CulturalPresetId | "custom">("practice");
  const [amountInput, setAmountInput] = useState("0.02");
  const [seats, setSeats] = useState(2);

  // Door 2: Counterparty trust standing
  const [peerInput, setPeerInput] = useState(who ? `@${who}` : "");
  const [peerTouched, setPeerTouched] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupResult, setLookupResult] = useState<QuickStandingResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    setActiveLang(lang);
  }, [lang]);

  const ui = WELCOME_UI_COPY[activeLang];

  function handleLocaleChange(nextLocale: CeLocale) {
    setActiveLang(nextLocale);
    writeConciergeMemory({ locale: nextLocale });
    if (typeof window !== "undefined") {
      try {
        const nextUrl = buildWelcomePath({ door, who, lang: nextLocale });
        window.history.replaceState(null, "", nextUrl);
      } catch {
        /* fail-soft in restricted iframes */
      }
    }
  }

  function applyPreset(presetId: CulturalPresetId) {
    const found = CULTURAL_SPLIT_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePreset(found.id);
    setAmountInput(found.amount);
    setSeats(found.seats);
  }

  const rehearsal = useMemo(
    () =>
      rehearseGroupSplit({
        totalAmount: amountInput,
        seatCount: seats,
        locale: activeLang,
      }),
    [activeLang, amountInput, seats],
  );

  const trimmedPeer = peerInput.trim();
  const peerInputInvalid =
    peerTouched && trimmedPeer.length > 0 && !PEER_INPUT_RE.test(trimmedPeer);

  async function runTrustLookup(targetQuery: string) {
    const clean = targetQuery.trim();
    setPeerTouched(true);
    setLookupError(null);
    setLookupResult(null);
    if (!clean || !PEER_INPUT_RE.test(clean)) {
      setLookupError(ui.peerInvalidError);
      return;
    }
    setLookingUp(true);
    try {
      const res = await fetch(
        `/api/hbs-standing?q=${encodeURIComponent(clean)}`,
        { signal: AbortSignal.timeout(6000) },
      );
      const data = (await res.json().catch(() => null)) as
        | {
            error?: string;
            address?: string;
            worldHandle?: string | null;
            band?: { id?: string; label?: string; humanCapUsdc?: number; guestCapUsdc?: number };
            trustScore?: { score100?: number; classification?: string };
            cautionIndicators?: Array<{ label?: string }>;
            trustBureauUrl?: string;
            fairEscrowGuideline?: { verdict?: string };
          }
        | null;
      if (!res.ok || !data?.address || !data.band) {
        setLookupError(data?.error ?? ui.trustUnavailableError);
        return;
      }
      const firstCaution =
        Array.isArray(data.cautionIndicators) && data.cautionIndicators[0]?.label
          ? String(data.cautionIndicators[0].label)
          : null;
      const isCaution =
        data.trustScore?.classification === "risky_caution" ||
        (Array.isArray(data.cautionIndicators) && data.cautionIndicators.length > 0);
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
          `https://fluxnimbusai.com/tandabill/trust/?lang=${activeLang}&q=${encodeURIComponent(clean)}`,
        verdict:
          data.fairEscrowGuideline?.verdict ??
          "Zero custody escrow with claimSettlement() and 72h refundExpired().",
        isCaution,
        cautionLabel: firstCaution,
      });
      writeConciergeMemory({ checkedPeer: true });
    } catch {
      setLookupError(ui.trustTimeoutError);
    } finally {
      setLookingUp(false);
    }
  }

  async function onCheckTrust(e: React.FormEvent) {
    e.preventDefault();
    await runTrustLookup(trimmedPeer);
  }

  const peerHintId = `${baseId}-peer-hint`;
  const peerErrId = `${baseId}-peer-err`;
  const amountErrId = `${baseId}-amt-err`;
  const prefillQuery = who ? `&to=${encodeURIComponent(`@${who}`)}` : "";
  const createHref =
    rehearsal.valid && rehearsal.totalFormatted !== "0.02"
      ? `/create?amount=${encodeURIComponent(rehearsal.totalFormatted)}${prefillQuery}`
      : `/create?preset=micro${prefillQuery}`;
  const createLabel = who
    ? `${ui.createWithPeerPrefix} @${who} (${rehearsal.totalFormatted} USDC)`
    : rehearsal.totalFormatted === "0.02"
      ? ui.createPracticeLabel
      : `${ui.createDefaultLabel} (${rehearsal.totalFormatted} USDC)`;

  const sampleTargets: Array<{ key: string; label: string; value: string }> = [
    ...(who ? [{ key: "inviter", label: `@${who}`, value: `@${who}` }] : []),
    { key: "settled", label: ui.sampleSettledLabel, value: SETTLED_PROOF_WALLET },
    { key: "alice", label: "@alice", value: "@alice" },
  ];

  return (
    <div className="flex w-full flex-col gap-4" data-testid="welcome-concierge-view">
      <nav
        aria-label="Breadcrumbs"
        data-testid="welcome-breadcrumbs"
        className="flex flex-col gap-2 text-xs"
      >
        <div className="flex w-full items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-surface px-3 font-semibold text-sky-400 hover:border-sky-500/50"
          >
            {ui.navBackHome}
          </Link>
          <Link
            href="/proofs"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-surface px-3 font-medium text-sky-300 hover:border-sky-500/50"
          >
            {ui.navExplorer}
          </Link>
        </div>
        <div
          role="group"
          aria-label="Welcome language"
          data-testid="welcome-locale-bar"
          className="grid grid-cols-4 gap-1.5"
        >
          {VALID_CE_LOCALES.map((loc) => (
            <button
              key={loc}
              type="button"
              data-tap-tight=""
              aria-pressed={activeLang === loc}
              data-testid={`welcome-lang-${loc}`}
              onClick={() => handleLocaleChange(loc)}
              className={`min-h-[44px] min-w-[44px] rounded-xl px-2 text-center text-xs font-semibold ${
                activeLang === loc
                  ? "border border-sky-400 bg-sky-500/15 text-sky-300"
                  : "border border-white/10 bg-surface text-slate-400"
              }`}
            >
              {LOCALE_SHORT[loc]}
            </button>
          ))}
        </div>
      </nav>

      <header className="rounded-2xl border border-card-edge/40 bg-surface p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-400">
          {who ? `@${who} ${ui.heroEyebrowInvited}` : ui.heroEyebrowDefault}
        </p>
        <h1 className="mt-1 text-lg font-bold text-foreground" data-testid="welcome-heading">
          {door === "trust"
            ? ui.heroTitleTrust
            : door === "tandabill"
              ? ui.heroTitleBill
              : ui.heroTitleBoth}
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{ui.heroSubtitle}</p>

        <details
          data-testid="welcome-contract-proofs"
          className="mt-3 rounded-xl border border-white/10 bg-surface-2 px-3 py-2"
        >
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-sky-300">
            <span>{ui.proofSummary}</span>
            <span aria-hidden="true">▾</span>
          </summary>
          <div className="mt-2 border-t border-white/10 pt-2 text-[11px] leading-relaxed text-slate-300">
            <p>{ui.proofBody}</p>
            <Link
              href="/proofs"
              className="mt-2 inline-flex min-h-[44px] items-center font-semibold text-sky-400 underline-offset-4 hover:underline"
            >
              {ui.proofExplorerLink}
            </Link>
          </div>
        </details>
      </header>

      <section
        aria-labelledby={`${baseId}-doors-heading`}
        className="grid gap-3"
        data-testid="welcome-dual-doors"
      >
        <h2 id={`${baseId}-doors-heading`} className="sr-only">
          Choose a door
        </h2>

        {/* Door 1: TandaBill Escrow Splits + Interactive Comfort Rehearsal */}
        <article
          data-testid="welcome-door-tandabill"
          className={`rounded-2xl border p-4 ${
            door === "tandabill" || door === "both"
              ? "border-action-edge/70 bg-surface"
              : "border-white/10 bg-surface"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-foreground">{ui.door1Title}</h3>
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              {ui.door1Badge}
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{ui.door1Body}</p>

          {/* Interactive Split Rehearsal */}
          <div
            data-testid="welcome-rehearsal-studio"
            className="mt-3 rounded-xl border border-white/10 bg-surface-2 p-3"
          >
            <p className="text-[11px] font-semibold text-slate-300">{ui.presetHeading}</p>
            <div className="mt-2 grid grid-cols-2 gap-1.5" role="group" aria-label={ui.presetHeading}>
              {CULTURAL_SPLIT_PRESETS.map((p) => {
                const selected = activePreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={selected}
                    data-testid={`welcome-preset-${p.id}`}
                    onClick={() => applyPreset(p.id)}
                    className={`min-h-[44px] rounded-lg border px-2.5 text-xs font-semibold ${
                      selected
                        ? "border-sky-400 bg-sky-500/15 text-sky-300"
                        : "border-white/10 bg-background/40 text-slate-300"
                    }`}
                  >
                    {selected ? `✓ ${p.labels[activeLang]}` : p.labels[activeLang]}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={`${baseId}-amt-input`}
                  className="block text-[11px] font-medium text-slate-300"
                >
                  {ui.amountLabel}
                </label>
                <input
                  id={`${baseId}-amt-input`}
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => {
                    setActivePreset("custom");
                    setAmountInput(e.target.value);
                  }}
                  aria-invalid={!rehearsal.valid ? "true" : "false"}
                  aria-describedby={!rehearsal.valid ? amountErrId : undefined}
                  data-testid="welcome-amount-input"
                  className="money mt-1 w-full rounded-lg text-xs"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor={`${baseId}-seat-slider`} className="font-medium text-slate-300">
                    {ui.seatSliderLabel}
                  </label>
                  <span className="money font-bold text-sky-300" data-testid="welcome-seat-readout">
                    {seats} {ui.peopleUnit}
                  </span>
                </div>
                <input
                  id={`${baseId}-seat-slider`}
                  type="range"
                  min={2}
                  max={8}
                  step={1}
                  value={seats}
                  onChange={(e) => {
                    setActivePreset("custom");
                    setSeats(Number(e.target.value));
                  }}
                  aria-valuetext={`${seats} ${ui.peopleUnit}`}
                  data-testid="welcome-seat-slider"
                  className="mt-1 min-h-[44px] w-full cursor-pointer accent-sky-500"
                />
              </div>
            </div>

            {!rehearsal.valid && (
              <p id={amountErrId} className="mt-1 text-xs text-rose-400">
                {ui.invalidAmountNote}
              </p>
            )}

            <div
              data-testid="welcome-rehearsal-summary"
              className="mt-2 grid grid-cols-3 gap-1.5 text-center"
            >
              <div className="min-w-0 rounded-lg border border-white/10 bg-background/50 px-2 py-1.5">
                <p className="text-[10px] text-slate-400">{ui.perPersonLabel}</p>
                <p className="money whitespace-nowrap text-xs font-bold text-foreground">
                  {rehearsal.perSeatUsdc} USDC
                </p>
              </div>
              <div className="min-w-0 rounded-lg border border-white/10 bg-background/50 px-2 py-1.5">
                <p className="text-[10px] text-slate-400">{ui.protocolFeeLabel}</p>
                <p className="money whitespace-nowrap text-xs font-bold text-emerald-400">
                  $0.00 (0 bps)
                </p>
              </div>
              <div className="min-w-0 rounded-lg border border-white/10 bg-background/50 px-2 py-1.5">
                <p className="text-[10px] text-slate-400">{ui.comfortLabel}</p>
                <p className="whitespace-nowrap text-xs font-bold text-sky-300">
                  {rehearsal.minHumanBand}
                </p>
              </div>
            </div>

            <div
              data-testid="welcome-comfort-badge"
              className="mt-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-2 text-[11px]"
            >
              <p className="font-semibold text-sky-300">{rehearsal.fitLabel}</p>
              <p className="mt-0.5 text-slate-300">
                {rehearsal.fitDetail}
                {rehearsal.remainderCents > 0
                  ? ` (+0.0${rehearsal.remainderCents} ${ui.remainderNote})`
                  : ""}
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Link
              href={`/try?invited=1&lang=${activeLang}`}
              data-testid="welcome-try-cta"
              style={{ color: "var(--background)" }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-rose-500 px-4 text-center text-xs font-bold text-background"
            >
              {ui.tryCtaLabel}
            </Link>
            <Link
              href={createHref}
              data-testid="welcome-create-cta"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 text-center text-xs font-semibold text-sky-300"
            >
              {createLabel}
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
            <h3 className="text-sm font-bold text-foreground">{ui.door2Title}</h3>
            <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
              {ui.door2Badge}
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{ui.door2Body}</p>

          <form onSubmit={(e) => void onCheckTrust(e)} className="mt-3 flex flex-col gap-2">
            <label htmlFor={`${baseId}-peer-input`} className="text-xs font-semibold text-foreground">
              {ui.peerInputLabel}
            </label>
            <p id={peerHintId} className="text-[11px] text-slate-400">
              {ui.peerInputHint}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400">{ui.sampleLabel}</span>
              {sampleTargets.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  data-tap-tight=""
                  data-testid={`welcome-sample-chip-${s.key}`}
                  onClick={() => {
                    setPeerInput(s.value);
                    setPeerTouched(false);
                    setLookupError(null);
                    void runTrustLookup(s.value);
                  }}
                  className="min-h-[44px] rounded-full border border-sky-500/35 bg-sky-500/10 px-3.5 text-xs font-medium text-sky-300"
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                id={`${baseId}-peer-input`}
                type="text"
                value={peerInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setPeerInput(val);
                  if (peerTouched && PEER_INPUT_RE.test(val.trim())) {
                    setPeerTouched(false);
                  }
                }}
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
                {lookingUp ? ui.checkBtnBusy : ui.checkBtnIdle}
              </button>
            </div>
            {peerInputInvalid && (
              <p id={peerErrId} className="text-xs text-rose-400">
                {ui.peerInvalidError}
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
                {lookupResult.trustScore100 === 0 ? (
                  <span data-testid="welcome-quarantine-cap">
                    Quarantined · Registry Veto ($0 Cap)
                  </span>
                ) : (
                  <>
                    {ui.humanCapLabel} {lookupResult.humanCapUsdc.toLocaleString("en-US")} USDC · {ui.guestCapLabel}{" "}
                    {lookupResult.guestCapUsdc.toLocaleString("en-US")} USDC
                    {lookupResult.trustScore100 !== null
                      ? ` · ${ui.scoreLabel} ${lookupResult.trustScore100}/100`
                      : ""}
                  </>
                )}
              </p>

              {/* Calm B1-B5 TandaHBS Band Scale (zero red shame chrome) */}
              <div className="mt-2.5" data-testid="welcome-band-scale">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  {ui.bandScaleLabel}
                </p>
                <div className="grid grid-cols-5 gap-1 text-center">
                  {TANDAHBS_BAND_SCALE.map((band) => {
                    const active = band.id.toUpperCase() === lookupResult.bandId.toUpperCase();
                    return (
                      <div
                        key={band.id}
                        className={`rounded-lg border px-1 py-1.5 ${
                          active
                            ? "border-sky-400 bg-sky-500/20 text-foreground"
                            : "border-white/10 bg-background/40 text-slate-400"
                        }`}
                      >
                        <p className="text-[11px] font-bold">
                          {active ? `● ${band.id}` : band.id}
                        </p>
                        <p className="money text-[10px]">{band.humanCap}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {lookupResult.isCaution && (
                <div
                  role="status"
                  data-testid="welcome-trust-caution-note"
                  className="mt-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100"
                >
                  <p className="font-semibold text-amber-300">
                    {activeLang === "es"
                      ? "Nota de cautela: "
                      : activeLang === "pt"
                        ? "Nota de cautela: "
                        : activeLang === "id"
                          ? "Catatan kehati-hatian: "
                          : "Caution signal: "}
                    {lookupResult.cautionLabel ?? "Elevated caution signal"}
                  </p>
                  <p className="mt-0.5 text-amber-100/90">
                    {activeLang === "es"
                      ? "Revisa el reporte completo en TandaHBS Trust o prueba primero la guia interactiva de 60s antes de dividir fondos."
                      : activeLang === "pt"
                        ? "Confira o relatorio completo no TandaHBS Trust ou teste primeiro o guia de 60s antes de dividir valores."
                        : activeLang === "id"
                          ? "Periksa laporan lengkap di TandaHBS Trust atau coba panduan 60 detik terlebih dahulu sebelum mengirim dana."
                          : "Review the full TandaHBS Trust report or walk through the 60s sandbox first before sending live funds."}
                  </p>
                </div>
              )}

              <div className="mt-2.5 flex flex-wrap gap-2">
                <a
                  href={lookupResult.trustBureauUrl}
                  target="_blank"
                  rel="noreferrer"
                  data-testid="welcome-trust-bureau-link"
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 text-xs font-semibold text-sky-300"
                >
                  {ui.openTrustBureauLabel}
                </a>
                {lookupResult.isCaution ? (
                  <Link
                    href={`/try?invited=1&lang=${activeLang}`}
                    data-testid="welcome-caution-try-cta"
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-semibold text-amber-200"
                  >
                    {ui.tryCtaLabel} →
                  </Link>
                ) : (
                  (!walletAddress ||
                    walletAddress.toLowerCase() !== lookupResult.address.toLowerCase()) && (
                    <Link
                      href={`/create?preset=micro&to=${encodeURIComponent(lookupResult.worldHandle ?? lookupResult.address)}`}
                      data-testid="welcome-split-peer-cta"
                      className="inline-flex min-h-[44px] items-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-300"
                    >
                      {ui.splitWithPeerLabel}
                    </Link>
                  )
                )}
              </div>
            </div>
          )}
        </article>
      </section>

      <UserConciergeCard
        variant="welcome"
        initialDoor={door}
        initialLocale={lang}
        localeOverride={activeLang}
        onLocaleChange={handleLocaleChange}
        invitedBy={who}
        verified={signedIn}
        walletAddress={walletAddress}
        userHandle={userHandle}
      />
    </div>
  );
}
