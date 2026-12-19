"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { extractMorphoRates, type MorphoRatePayload } from "@/lib/morphoRateSsot";
import { V3CompanionPill, V3Overline } from "@/components/v3/V3Primitives";

type Horizon = "1M" | "6M" | "1Y";
const HORIZON_DAYS: Record<Horizon, bigint> = {
  "1M": BigInt(30),
  "6M": BigInt(180),
  "1Y": BigInt(365),
};

export function V3SaveInstrument({
  writesLive = false,
}: {
  writesLive?: boolean;
}) {
  const [morpho, setMorpho] = useState<MorphoRatePayload | null>(null);
  const [asset, setAsset] = useState<"USDC" | "WLD">("USDC");
  const [amount, setAmount] = useState<number>(500);
  const [horizon, setHorizon] = useState<Horizon>("1Y");

  useEffect(() => {
    let alive = true;
    fetch("/api/morpho-save", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: MorphoRatePayload | null) => {
        if (alive && b) setMorpho(b);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const { usdcApy, wldApy, utcStamp } = extractMorphoRates(morpho);
  const activeRatePct = asset === "USDC" ? usdcApy : wldApy;
  const activeBps = BigInt(
    activeRatePct !== null && Number.isFinite(activeRatePct)
      ? Math.max(0, Math.round(activeRatePct * 100))
      : 0,
  );
  // Pure BigInt integer-cent reserve projection (zero IEEE-754 float math on outputs)
  const principalCents = BigInt(amount) * BigInt(100);
  const projectedCents =
    (principalCents * activeBps * HORIZON_DAYS[horizon]) /
    (BigInt(10000) * BigInt(365));
  const estGain = `${projectedCents / BigInt(100)}.${String(projectedCents % BigInt(100)).padStart(2, "0")}`;

  return (
    <div className="flex w-full flex-col pb-4" data-testid="tab-save">
      <V3Overline first>TandaSave · Live Variable Reserve Rate</V3Overline>

      {/* Card 1: Live Rate Display Card */}
      <section
        data-testid="save-live-rate-card"
        aria-label="Live Variable Reserve Rates"
        className="tb-v3-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p
            data-testid="save-variable-rate-subtitle"
            className="text-[13px] text-[#8B95A8]"
          >
            Variable Reserve Rate · Non-custodial Morpho reserves
          </p>
          <span
            data-testid="save-chain-badge"
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#F59E0B]"
          >
            <span className="h-2 w-2 rounded-full bg-[#F59E0B]" aria-hidden="true" />
            {writesLive ? "Live · World Chain 480" : "Preview Mode"}
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8B95A8]">
              USDC Reserve
            </p>
            <p
              data-testid="save-rate-usdc"
              className="mt-1 text-[36px] font-bold leading-none tabular-nums text-[#38BDF8]"
            >
              {usdcApy !== null ? `${usdcApy.toFixed(2)}%` : "Sync"}
            </p>
          </div>
          <div className="border-l border-white/[0.06] pl-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8B95A8]">
              WLD Reserve
            </p>
            <p
              data-testid="save-rate-wld"
              className="mt-1 text-[36px] font-bold leading-none tabular-nums text-[#38BDF8]"
            >
              {wldApy !== null ? `${wldApy.toFixed(2)}%` : "Sync"}
            </p>
          </div>
        </div>

        <div className="tb-v3-divider mt-5 flex flex-wrap items-center justify-between gap-2 pt-3 text-[12px] text-[#8B95A8]">
          <span className="font-medium text-[#F8FAFC]">0% principal fee · Non-custodial</span>
          <span data-testid="save-asof-stamp" className="font-mono text-[11px] tabular-nums">
            {utcStamp}
          </span>
        </div>
      </section>

      <V3Overline>Reserve Projection · Non-Custodial</V3Overline>

      {/* Card 2: Tactile Projection Slider (Zero Disabled Deposit Buttons) */}
      <section
        data-testid="save-projection-card"
        aria-label="Reserve Projection Calculator"
        className="tb-v3-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1.5" role="group" aria-label="Select reserve asset">
            {(["USDC", "WLD"] as const).map((sym) => (
              <button
                key={sym}
                type="button"
                data-tap-tight="true"
                aria-pressed={asset === sym}
                onClick={() => setAsset(sym)}
                className={`inline-flex min-h-[44px] items-center rounded-full px-4 text-xs font-semibold transition ${
                  asset === sym
                    ? "bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/40"
                    : "bg-white/[0.04] text-[#8B95A8] border border-white/[0.07]"
                }`}
              >
                {sym}
              </button>
            ))}
          </div>

          <div className="flex gap-1" role="group" aria-label="Select projection horizon">
            {(["1M", "6M", "1Y"] as const).map((h) => (
              <button
                key={h}
                type="button"
                data-tap-tight="true"
                aria-pressed={horizon === h}
                onClick={() => setHorizon(h)}
                className={`inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-semibold tabular-nums transition ${
                  horizon === h
                    ? "bg-white/[0.12] text-[#F8FAFC]"
                    : "text-[#8B95A8] hover:text-[#F8FAFC]"
                }`}
              >
                {h}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="v3-save-slider" className="text-[13px] text-[#8B95A8]">
              Illustrative amount
            </label>
            <span className="text-[28px] font-bold leading-none tabular-nums text-[#F8FAFC]">
              {asset === "USDC" ? `$${amount.toLocaleString("en-US")}` : `${amount.toLocaleString("en-US")} WLD`}
            </span>
          </div>
          <input
            id="v3-save-slider"
            data-testid="save-projection-slider"
            type="range"
            min={50}
            max={5000}
            step={50}
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
            className="mt-4 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-[#38BDF8]"
          />
          <div className="mt-1 flex justify-between font-mono text-[11px] tabular-nums text-[#8B95A8]">
            <span>{asset === "USDC" ? "$50" : "50 WLD"}</span>
            <span>{asset === "USDC" ? "$5,000" : "5,000 WLD"}</span>
          </div>
        </div>

        <div className="tb-v3-divider mt-5 flex flex-wrap items-baseline justify-between gap-2 pt-4">
          <div>
            <p className="text-[12px] text-[#8B95A8]">
              Estimated {horizon} variable output ({asset})
            </p>
            <p
              data-testid="save-projection-output"
              className="mt-1 text-[28px] font-bold tabular-nums text-[#38BDF8]"
            >
              {activeRatePct !== null
                ? asset === "USDC"
                  ? `+$${estGain}`
                  : `+${estGain} WLD`
                : "Syncing"}
            </p>
          </div>
          <Link
            href="/create"
            className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[#F8FAFC] hover:text-[#38BDF8]"
          >
            Start a Group Split →
          </Link>
        </div>

        <p className="mt-3 text-[12px] text-[#8B95A8]">
          Rates fluctuate continuously with protocol markets and are never guaranteed.
        </p>
      </section>

      <V3CompanionPill
        href="https://tandabill.world/learn/#reserves"
        label="Reserve Vault Architecture on tandabill.world ↗"
        testId="save-companion-pill"
      />
    </div>
  );
}
