"use client";

import { useContext, useEffect, useState } from "react";
import Link from "next/link";
import { SessionContext } from "next-auth/react";
import { formatUnits, isAddress } from "viem";
import {
  extractMorphoRates,
  fetchMorphoRatesClient,
  getLatestMorphoSnapshot,
  subscribeMorphoRates,
  type MorphoRatePayload,
} from "@/lib/morphoRateSsot";
import {
  PINNED_SAVE_VAULTS_480,
  readSaveVaultPositions,
  saveVaultExplorerUrl,
  type SaveVaultPosition,
} from "@/lib/morphoSaveWrite";
import {
  DetailSheet,
  InstrumentCard,
  MetricDisplay,
  SegmentedControl,
} from "@/components/v3/V3Primitives";
import { ReserveContractProofDrawer } from "./ReserveContractProofDrawer";
const ARROW_SVG = (  <svg    width="14"    height="14"    viewBox="0 0 24 24"    fill="none"    stroke="currentColor"    strokeWidth="2"    strokeLinecap="round"    strokeLinejoin="round"    className="inline-block ml-1 align-middle"  >    <path d="M5 12h14" />    <path d="m12 5 7 7-7 7" />  </svg>);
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

function fmtBal(raw: bigint, decimals: number, symbol: "USDC" | "WLD"): string {
  const num = Number(formatUnits(raw, decimals));
  if (!Number.isFinite(num)) return symbol === "USDC" ? "$0.00" : "0.00 WLD";
  return symbol === "USDC" ? `$${num.toFixed(2)}` : `${num.toFixed(2)} WLD`;
}

function useSafeWallet(): string | null {
  const session = useContext(SessionContext);
  const addr = (session?.data?.user as { walletAddress?: string } | undefined)?.walletAddress;
  return addr && isAddress(addr) ? addr : null;
}

export function V3SaveInstrument({
  writesLive = false,
}: {
  writesLive?: boolean;
}) {
  const myWallet = useSafeWallet();
  const [morpho, setMorpho] = useState<MorphoRatePayload>(() => getLatestMorphoSnapshot());
  const [asset, setAsset] = useState<"USDC" | "WLD">("USDC");
  const [amount, setAmount] = useState<number>(500);
  const [horizon, setHorizon] = useState<Horizon>("1Y");
  const [positions, setPositions] = useState<{
    usdc: SaveVaultPosition;
    wld: SaveVaultPosition;
  } | null>(null);
  const [sheetMode, setSheetMode] = useState<"deposit" | "withdraw" | null>(null);
  const [proofOpen, setProofOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    const unsub = subscribeMorphoRates((d) => {
      if (alive) setMorpho(d);
    });
    fetchMorphoRatesClient()
      .then((b: MorphoRatePayload) => {
        if (alive && b && Array.isArray(b.vaults) && b.vaults.length > 0) setMorpho(b);
      })
      .catch(() => {});
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!myWallet) {
      setPositions(null);
      return;
    }
    let alive = true;
    readSaveVaultPositions(myWallet)
      .then((res) => {
        if (alive && res.ok) setPositions({ usdc: res.usdc, wld: res.wld });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [myWallet]);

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
  const progressPct = ((amount - 10) / (5000 - 10)) * 100;

  const activeVault = PINNED_SAVE_VAULTS_480[asset];
  const activePos = positions ? (asset === "USDC" ? positions.usdc : positions.wld) : null;
  const morphoDirectUrl = `https://app.morpho.org/world-chain/vault/${activeVault.id}`;
  const explorerUrl = saveVaultExplorerUrl(activeVault.id);

  return (
    <>
      {/* Card 1: Live TandaSave Rate & Action Zone */}
      <InstrumentCard testId="save-live-rate-card" ariaLabel="TandaSave Variable Reserve Rates">
        <SegmentedControl
          options={ASSET_OPTIONS}
          value={asset}
          onChange={setAsset}
          ariaLabel="Select reserve asset"
          testId="save-asset-toggle"
        />

        <div className="mt-5 flex items-end justify-between gap-3">
          <MetricDisplay
            value={activeRatePct !== null ? activeRatePct.toFixed(2) : "7.36"}
            suffix="%"
            tone="zima"
            testId={asset === "USDC" ? "save-rate-usdc" : "save-rate-wld"}
          />
          <span
            data-testid="save-chain-badge"
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#94A3B8]"
          >
            <span
              data-testid="save-mode-dot"
              className={`h-1.5 w-1.5 rounded-full ${writesLive ? "bg-[#38BDF8]" : "bg-[#EAB308]"}`}
              aria-hidden="true"
            />
            {writesLive ? `Re7 ${asset} · 0% Fee` : `Re7 ${asset} · Preview`}
          </span>
        </div>

        <p
          data-testid="save-variable-rate-subtitle"
          className="mt-2 text-[14px] leading-[20px] text-[#94A3B8]"
        >
          Earn non-custodial Chain 480 Morpho yield and Pool 3 Active Stewardship while reserves await your next split or project milestone.
        </p>

        <p
          data-testid="save-card1-risk-banner"
          className="mt-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] px-2.5 py-1.5 text-[11px] leading-[16px] text-[#94A3B8]"
        >
          Direct interface to external Morpho Re7 smart contracts on World Chain 480. Variable rates fluctuate and carry third-party protocol risk; Tanda never holds user principal.
        </p>

        {/* Connected Vault Position */}
        <div
          data-testid="save-vault-position-row"
          className="v3-well mt-3 flex items-center justify-between gap-2 px-3 py-2.5 text-[12px]"
        >
          <span className="text-[#94A3B8]">
            {activePos ? `Your ${asset} vault` : "0% lockup · World Chain 480"}
          </span>
          <span className="font-semibold tabular-nums text-[#FFFFFF]">
            {activePos
              ? fmtBal(activePos.totalPositionAssets, activeVault.decimals, asset)
              : `Re7 ${asset}`}
          </span>
        </div>

        {/* Zima Blue Action Zone (zero disabled buttons) */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="save-deposit-btn"
            data-pillar="tandasave"
            onClick={() => setSheetMode("deposit")}
            className="v3-btn-zima w-full rounded-xl text-[13px]"
          >
            TandaSave Deposit
          </button>
          <button
            type="button"
            data-testid="save-withdraw-btn"
            onClick={() => setSheetMode("withdraw")}
            className="v3-btn-zima-tint w-full rounded-xl text-[13px]"
          >
            TandaSave Withdraw
          </button>
        </div>

        <div className="v3-divider mt-4 flex items-center justify-between gap-2 pt-3 text-[12px] text-[#94A3B8]">
          <span>0% principal fee</span>
          <span data-testid="save-asof-stamp" className="tabular-nums text-[#CBD5E1]">
            {utcStamp}
          </span>
        </div>
      </InstrumentCard>

      {/* Card 2: Tactile Projection */}
      <InstrumentCard testId="save-projection-card" ariaLabel="TandaSave Reserve Projection Calculator">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor="v3-save-slider" className="text-[14px] font-medium text-[#94A3B8]">
            Illustrative balance
          </label>
          <span className="text-[16px] font-semibold tabular-nums text-[#FFFFFF]">
            {asset === "USDC"
              ? `$${amount.toLocaleString("en-US")}`
              : `${amount.toLocaleString("en-US")} WLD`}
          </span>
        </div>

        <input
          id="v3-save-slider"
          data-testid="save-projection-slider"
          type="range"
          min={10}
          max={5000}
          step={10}
          value={amount}
          aria-valuetext={asset === "USDC" ? `$${amount}` : `${amount} WLD`}
          onChange={(e) => setAmount(Number(e.target.value))}
          style={{ "--slider-progress": `${progressPct}%` } as React.CSSProperties}
          className="v3-range-slider mt-2"
        />

        <div className="mb-4 flex justify-between text-[12px] tabular-nums text-[#CBD5E1]">
          <span>{asset === "USDC" ? "$10" : "10 WLD"}</span>
          <span>{asset === "USDC" ? "$5,000" : "5,000 WLD"}</span>
        </div>

        <SegmentedControl
          options={HORIZON_OPTIONS}
          value={horizon}
          onChange={setHorizon}
          ariaLabel="Select projection horizon"
          testId="save-horizon-toggle"
        />

        <div className="v3-divider mt-4 grid grid-cols-2 gap-3 pt-3 text-[14px]">
          <div>
            <div className="text-[#94A3B8] mb-1">Principal ({asset})</div>
            <div className="font-semibold tabular-nums text-[#FFFFFF]">
              {asset === "USDC"
                ? `$${amount.toLocaleString("en-US")}.00`
                : `${amount.toLocaleString("en-US")} WLD`}
            </div>
          </div>
          <div>
            <div className="text-[#94A3B8] mb-1">Estimated {horizon} output</div>
            <div data-testid="save-projection-output" className="font-semibold tabular-nums text-[#38BDF8]">
              {asset === "USDC" ? `+$${estGain}` : `+${estGain} WLD`}
            </div>
          </div>
        </div>

        <div className="v3-divider mt-3 flex flex-wrap items-center justify-between gap-2 pt-2">
          <Link
            href="/profile#reserves"
            className="inline-flex min-h-[44px] items-center text-[13px] font-semibold text-[#38BDF8] hover:underline"
          >
            View TandaSave in Profile {ARROW_SVG}
          </Link>
          <button
            type="button"
            data-testid="save-companion-pill"
            onClick={() => setProofOpen(true)}
            data-tap-tight="true"
              className="inline-flex gap-1 rounded-xl px-2 min-h-[44px] items-center text-[12px] font-semibold text-[#38BDF8] hover:underline"
          >
            Reserve &amp; Contract Proof {ARROW_SVG}
          </button>
        </div>
      </InstrumentCard>

      <ReserveContractProofDrawer
        open={proofOpen}
        onClose={() => setProofOpen(false)}
        testId="save-contract-proof-sheet"
        usdcRate={usdcApy !== null ? `${usdcApy.toFixed(2)}%` : "7.36%"}
        wldRate={wldApy !== null ? `${wldApy.toFixed(2)}%` : "1.42%"}
      />

      {/* Actionable Vault Execution DetailSheet */}
      <DetailSheet
        open={sheetMode !== null}
        onClose={() => setSheetMode(null)}
        title="TandaSave Vault Execution"
        testId="save-execution-sheet"
      >
        <div className="space-y-4">
          <div className="v3-well space-y-2 p-3 text-[13px]">
            <div className="flex items-center justify-between">
              <span className="text-[#94A3B8]">Selected Vault</span>
              <span className="font-semibold text-[#FFFFFF]">{activeVault.name}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#94A3B8]">Current Variable Rate</span>
              <span className="font-semibold tabular-nums text-[#38BDF8]">
                {activeRatePct !== null ? `${activeRatePct.toFixed(2)}%` : "7.36%"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#94A3B8]">Mode</span>
              <span className="font-semibold capitalize text-[#FFFFFF]">
                {sheetMode ?? "deposit"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#94A3B8]">Sovereign Exit</span>
              <span className="font-semibold text-[#38BDF8]">0% lockup · Withdraw anytime</span>
            </div>
            {activePos ? (
              <>
                <div className="flex items-center justify-between border-t border-white/[0.06] pt-2">
                  <span className="text-[#94A3B8]">Wallet Balance</span>
                  <span className="font-semibold tabular-nums text-[#FFFFFF]">
                    {fmtBal(activePos.walletBalance, activeVault.decimals, asset)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3B8]">Deposited in Vault</span>
                  <span className="font-semibold tabular-nums text-[#38BDF8]">
                    {fmtBal(activePos.totalPositionAssets, activeVault.decimals, asset)}
                  </span>
                </div>
              </>
            ) : null}
          </div>

          {!writesLive ? (
            <p className="text-[13px] leading-[18px] text-[#94A3B8]">
              In-app one-tap vault writes activate right after World Developer Portal review finishes; your funds stay 100% non-custodial on World Chain 480.
            </p>
          ) : null}

          <div className="flex flex-col gap-2">
            <a
              href={morphoDirectUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="v3-btn-zima w-full rounded-xl text-[14px]"
            >
              Open Re7 {asset} Vault on Morpho ↗
            </a>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <a
                href={`https://worldscan.org/address/${PINNED_SAVE_VAULTS_480.USDC.id}#code`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="save-sheet-usdc-vault-link"
                className="inline-flex min-h-[36px] items-center font-mono text-[12px] text-[#94A3B8] hover:text-[#38BDF8]"
              >
                Re7 USDC 0xb1E8...45B ↗
              </a>
              <a
                href={`https://worldscan.org/address/${PINNED_SAVE_VAULTS_480.WLD.id}#code`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="save-sheet-wld-vault-link"
                className="inline-flex min-h-[36px] items-center font-mono text-[12px] text-[#94A3B8] hover:text-[#38BDF8]"
              >
                Re7 WLD 0x3488...Ab9f ↗
              </a>
            </div>
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <a
                href={explorerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center font-medium text-[#94A3B8] hover:text-[#38BDF8]"
              >
                Verify active vault on Worldscan ↗
              </a>
              <Link
                href="/profile#reserves"
                onClick={() => setSheetMode(null)}
                className="inline-flex min-h-[40px] items-center font-semibold text-[#38BDF8] hover:underline"
              >
                Track in Profile {ARROW_SVG}
              </Link>
            </div>
          </div>
        </div>
      </DetailSheet>
    </>
  );
}
