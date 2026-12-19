"use client";

import { useEffect, useState } from "react";
import { extractMorphoRates, type MorphoRatePayload } from "@/lib/morphoRateSsot";
import {
  InstrumentCard,
  MetricDisplay,
  SegmentedControl,
  V3CompanionPill,
} from "@/components/v3/V3Primitives";

type Horizon = "1M" | "6M" | "1Y";
const HORIZON_DAYS: Record<Horizon, bigint> = {
  "1M": BigInt(30),
  "6M": BigInt(180),
  "1Y": BigInt(365),
};

const ASSET_OPTIONS = [
  { value: "USDC" as const, label: "USDC", testId: "save-asset-usdc" },
  { value: "WLD" as const, label: "World WLD", testId: "save-asset-wld" },
];

const HORIZON_OPTIONS = [
  { value: "1M" as const, label: "1M", testId: "save-horizon-1m" },
  { value: "6M" as const, label: "6M", testId: "save-horizon-6m" },
  { value: "1Y" as const, label: "1Y", testId: "save-horizon-1y" },
];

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
  const principalCents = BigInt(amount) * BigInt(100);
  const projectedCents =
    (principalCents * activeBps * HORIZON_DAYS[horizon]) /
    (BigInt(10000) * BigInt(365));
  const estGain = `${projectedCents / BigInt(100)}.${String(projectedCents % BigInt(100)).padStart(2, "0")}`;
  const progressPct = ((amount - 50) / (5000 - 50)) * 100;

  return (
    <>
      {/* Card 1: Live Rate Instrument */}
      <InstrumentCard testId="save-live-rate-card" ariaLabel="Live Variable Reserve Rates">
        <SegmentedControl
          options={ASSET_OPTIONS}
          value={asset}
          onChange={setAsset}
          ariaLabel="Select reserve asset"
          testId="save-asset-toggle"
        />

        <div className="mt-5 flex items-end justify-between gap-3">
          <MetricDisplay
            value={activeRatePct !== null ? activeRatePct.toFixed(2) : "0.00"}
            suffix="%"
            tone="zima"
            testId={asset === "USDC" ? "save-rate-usdc" : "save-rate-wld"}
          />
          <span
            data-testid="save-chain-badge"
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#94A0B8]"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" aria-hidden="true" />
            {writesLive ? "Live · 0% fee" : "Preview mode"}
          </span>
        </div>

        <p
          data-testid="save-variable-rate-subtitle"
          className="mt-2 text-[14px] leading-[20px] text-[#94A0B8]"
        >
          Variable Reserve Rate · Non-custodial Morpho reserves
        </p>

        <div className="v3-divider mt-4 flex items-center justify-between gap-2 pt-3 text-[12px] text-[#94A0B8]">
          <span>0% principal fee</span>
          <span data-testid="save-asof-stamp" className="tabular-nums text-[#647087]">
            {utcStamp}
          </span>
        </div>
      </InstrumentCard>

      {/* Card 2: Tactile Projection */}
      <InstrumentCard testId="save-projection-card" ariaLabel="Reserve Projection Calculator">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor="v3-save-slider" className="text-[14px] font-medium text-[#94A0B8]">
            Illustrative balance
          </label>
          <span className="text-[16px] font-semibold tabular-nums text-[#F5F7FA]">
            {asset === "USDC"
              ? `$${amount.toLocaleString("en-US")}`
              : `${amount.toLocaleString("en-US")} WLD`}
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
          aria-valuetext={asset === "USDC" ? `$${amount}` : `${amount} WLD`}
          onChange={(e) => setAmount(Number(e.target.value))}
          style={{ "--slider-progress": `${progressPct}%` } as React.CSSProperties}
          className="v3-range-slider mt-2"
        />

        <div className="mb-4 flex justify-between text-[12px] tabular-nums text-[#647087]">
          <span>{asset === "USDC" ? "$50" : "50 WLD"}</span>
          <span>{asset === "USDC" ? "$5,000" : "5,000 WLD"}</span>
        </div>

        <SegmentedControl
          options={HORIZON_OPTIONS}
          value={horizon}
          onChange={setHorizon}
          ariaLabel="Select projection horizon"
          testId="save-horizon-toggle"
        />

        <div className="v3-divider mt-4 flex items-center justify-between gap-2 pt-3 text-[14px]">
          <span className="text-[#94A0B8]">Principal ({asset})</span>
          <span className="font-semibold tabular-nums text-[#F5F7FA]">
            {asset === "USDC"
              ? `$${amount.toLocaleString("en-US")}.00`
              : `${amount.toLocaleString("en-US")} WLD`}
          </span>
        </div>

        <div className="v3-divider mt-3 flex items-center justify-between gap-2 pt-3 text-[14px]">
          <span className="text-[#94A0B8]">Estimated {horizon} output</span>
          <span
            data-testid="save-projection-output"
            className="font-semibold tabular-nums text-[#38BDF8]"
          >
            {activeRatePct !== null
              ? asset === "USDC"
                ? `+$${estGain}`
                : `+${estGain} WLD`
              : "Syncing"}
          </span>
        </div>

        <div className="mt-2">
          <V3CompanionPill
            href="https://tandabill.world/trust/#reserves"
            label="How Morpho reserves work ↗"
            testId="save-companion-pill"
          />
        </div>
      </InstrumentCard>
    </>
  );
}
