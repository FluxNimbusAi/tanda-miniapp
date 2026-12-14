"use client";

import { useEffect, useState } from "react";
import { CHAIN } from "@/config/chainProfile";
import type { BrowserTxStepDetail } from "@/lib/browserWrite";
import { stageCaption, type LifecycleSnapshot } from "@/lib/userOpStatus";

type ActiveBrowserStep = Extract<BrowserTxStepDetail, { active: true }>;

export function TxFlightStrip({
  snapshot,
  captionTestId,
  onRetry,
}: {
  snapshot: LifecycleSnapshot;
  captionTestId: "create-lifecycle" | "lifecycle-stage" | "claim-sweep-lifecycle";
  onRetry?: () => void;
}) {
  const [browserStep, setBrowserStep] = useState<ActiveBrowserStep | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<BrowserTxStepDetail | undefined>).detail;
      if (!detail || !detail.active) {
        setBrowserStep(null);
      } else {
        setBrowserStep(detail);
      }
    };
    window.addEventListener("tanda:browser-tx-step", handler);
    return () => {
      window.removeEventListener("tanda:browser-tx-step", handler);
    };
  }, []);

  if (snapshot.stage === "idle") {
    if (!browserStep) return null;
    const stepText =
      browserStep.phase === "batch"
        ? `Atomic batch (${browserStep.total} calls) · ${browserStep.walletName}`
        : browserStep.phase === "confirming"
          ? `Confirming step ${browserStep.step} of ${browserStep.total} · ${browserStep.walletName}`
          : `Step ${browserStep.step} of ${browserStep.total} · ${browserStep.walletName}`;
    return (
      <div
        data-testid="tx-browser-step-banner"
        className="flex flex-col gap-1.5 rounded-xl border border-sky-500/35 bg-sky-950/25 p-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-sky-200">{stepText}</span>
          <span className="font-mono text-[11px] text-emerald-300">
            $0.00 protocol fee · Non-custodial
          </span>
        </div>
        <p role="status" className="text-neutral-200">
          {browserStep.label}
        </p>
      </div>
    );
  }

  const step1Done = Boolean(snapshot.userOpHash);
  const step2Done = snapshot.stage === "mined" || snapshot.stage === "indexed";
  const step2Active = snapshot.stage === "pending";
  const step2Failed = snapshot.stage === "failed" && snapshot.stuckAt === "relayer";
  const step3Done =
    snapshot.stage === "indexed" ||
    (snapshot.stage === "mined" && Boolean(snapshot.indexedNa));
  const step3Active = snapshot.stage === "mined" && !snapshot.indexedNa;
  const step3Failed = snapshot.stage === "failed" && snapshot.stuckAt === "indexer";

  const steps = [
    {
      label: "1. Signed",
      done: step1Done,
      active: false,
      failed: false,
    },
    {
      label: `2. On ${CHAIN.chipName}`,
      done: step2Done,
      active: step2Active,
      failed: step2Failed,
    },
    {
      label: "3. Locked in",
      done: step3Done,
      active: step3Active,
      failed: step3Failed,
    },
  ];

  const txHashOk =
    typeof snapshot.txHash === "string" && /^0x[0-9a-fA-F]{64}$/.test(snapshot.txHash);

  return (
    <div
      data-testid="tx-flight-strip"
      className="flex flex-col gap-2 rounded-xl border border-neutral-800 bg-neutral-900/90 p-3"
    >
      <div className="grid grid-cols-3 gap-1.5 text-[11px] font-semibold">
        {steps.map((s) => (
          <div
            key={s.label}
            className={`rounded-lg px-2 py-1 text-center ${
              s.done
                ? "bg-emerald-500/15 text-emerald-300"
                : s.failed
                  ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                  : s.active
                    ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/40"
                    : "bg-neutral-950/70 text-neutral-500"
            }`}
          >
            {s.done ? `✓ ${s.label}` : s.failed ? `! ${s.label}` : s.active ? `● ${s.label}` : s.label}
          </div>
        ))}
      </div>
      <p role="status" data-testid={captionTestId} className="text-center text-xs text-neutral-300">
        {stageCaption(snapshot)}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400">
        <span>
          {snapshot.stage === "failed"
            ? "No partial transfer · Wallet funds untouched"
            : "$0.00 protocol fee · Non-custodial"}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {snapshot.stage === "failed" && onRetry && (
            <button
              type="button"
              data-tap-tight
              data-testid="tx-flight-retry"
              onClick={onRetry}
              className="min-h-[44px] rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-2 font-semibold text-amber-200 hover:border-amber-400"
            >
              Retry status check
            </button>
          )}
          {txHashOk && snapshot.txHash && (
            <a
              data-testid="tx-flight-explorer"
              href={`${CHAIN.explorerBase}/tx/${snapshot.txHash}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono font-semibold text-sky-300 hover:underline"
            >
              Worldscan {snapshot.txHash.slice(0, 6)}…{snapshot.txHash.slice(-4)} ↗
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
