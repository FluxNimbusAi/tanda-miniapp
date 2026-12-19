"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";

export function V3TopBar({
  title,
  subtitle,
  endAdornment,
}: {
  title: string;
  subtitle: string;
  endAdornment?: ReactNode;
}) {
  return (
    <div
      data-testid="v3-topbar"
      className="flex h-16 min-h-[64px] w-full items-center justify-between gap-2 px-4 pr-[96px] min-[960px]:px-0 min-[960px]:pr-0"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Link href="/" className="shrink-0" aria-label="TandaBill Home">
          <Image
            src="/brand/navbar-mark.png"
            alt="TandaBill brand mark"
            width={36}
            height={36}
            unoptimized
            priority
            className="h-9 w-9 shrink-0 object-contain"
            data-testid="navbar-brand-mark"
          />
        </Link>
        <div className="min-w-0">
          <div className="truncate text-[20px] font-semibold leading-tight tracking-tight text-[#F8FAFC]">
            {title}
          </div>
          <p className="truncate text-[13px] leading-tight text-[#8B95A8]">
            {subtitle}
          </p>
        </div>
      </div>
      {endAdornment ? (
        <div className="hidden min-w-0 shrink-0 items-center gap-2 min-[960px]:flex">
          {endAdornment}
        </div>
      ) : null}
    </div>
  );
}

export function V3Overline({
  children,
  className = "",
  first = false,
}: {
  children: ReactNode;
  className?: string;
  first?: boolean;
}) {
  return (
    <p
      className={`tb-v3-overline ${first ? "mt-2" : "mt-8"} mb-2.5 text-[11px] font-medium uppercase tracking-[0.08em] text-[#8B95A8] ${className}`}
    >
      {children}
    </p>
  );
}

export function V3CompanionPill({
  href,
  label,
  testId,
}: {
  href: string;
  label: string;
  testId?: string;
}) {
  return (
    <div className="mt-8 flex justify-center">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={testId}
        className="tb-v3-companion-pill inline-flex min-h-[44px] items-center justify-center rounded-full px-4 text-xs font-semibold transition hover:brightness-110"
      >
        {label}
      </a>
    </div>
  );
}

export function V3BottomSheet({
  open,
  onClose,
  title,
  testId,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  testId: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open) {
      if (typeof dlg.showModal === "function") {
        if (!dlg.open) dlg.showModal();
      } else {
        dlg.setAttribute("open", "");
      }
    } else if (dlg.open) {
      if (typeof dlg.close === "function") dlg.close();
      else dlg.removeAttribute("open");
    }
  }, [open]);

  // Safari fallback for closedby="any" light dismiss per Modern Web Guidance.
  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    const handleClose = () => {
      dlg.returnValue = "";
      onClose();
    };
    dlg.addEventListener("close", handleClose);

    let cleanupPointer: (() => void) | undefined;
    if (typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent) => {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const onDown = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e) && dlg.open) {
          dlg.close();
        }
        pressedOutside = false;
      };
      dlg.addEventListener("pointerdown", onDown);
      dlg.addEventListener("pointerup", onUp);
      cleanupPointer = () => {
        dlg.removeEventListener("pointerdown", onDown);
        dlg.removeEventListener("pointerup", onUp);
      };
    }

    return () => {
      dlg.removeEventListener("close", handleClose);
      cleanupPointer?.();
    };
  }, [onClose]);

  const attrs = { closedby: "any" } as Record<string, string>;

  return (
    <dialog
      ref={ref}
      {...attrs}
      data-testid={testId}
      aria-labelledby={titleId}
      className="tb-v3-sheet"
    >
      <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" aria-hidden="true" />
      <div className="flex items-center justify-between gap-3 pb-3">
        <h2 id={titleId} className="text-[17px] font-semibold text-[#F8FAFC]">
          {title}
        </h2>
        <button
          type="button"
          data-tap-tight="true"
          onClick={() => {
            const dlg = ref.current;
            if (dlg && typeof dlg.close === "function" && dlg.open) {
              dlg.close();
            } else {
              onClose();
            }
          }}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-white/10 bg-white/5 px-3 text-xs font-semibold text-[#F8FAFC]"
        >
          Close
        </button>
      </div>
      <div className="max-h-[70dvh] overflow-y-auto pb-4">{children}</div>
    </dialog>
  );
}

const AXES_LABELS = ["AGE", "CAD", "DIV", "HYG", "ESC", "PEER", "RESC", "SAVE"] as const;

const CHAIN_LIST = [
  { id: 480, name: "World Chain", note: "PoH Root" },
  { id: 1, name: "Ethereum", note: "L1 Base" },
  { id: 8453, name: "Base", note: "L2" },
  { id: 42161, name: "Arbitrum", note: "L2" },
  { id: 10, name: "Optimism", note: "L2" },
  { id: 137, name: "Polygon", note: "PoS" },
] as const;

function radarPoint(idx: number, val: number): string {
  const ang = ((-90 + idx * 45) * Math.PI) / 180;
  const r = (Math.max(0, Math.min(100, val)) / 100) * 40;
  return `${(58 + Math.cos(ang) * r).toFixed(1)},${(52 + Math.sin(ang) * r).toFixed(1)}`;
}

export function V3SignalsSheetContent({
  subjectLabel,
  score100,
  quarantined,
  axisScores,
  activeChainIds,
  companionHref = "https://tandabill.world/trust/",
}: {
  subjectLabel: string;
  score100: number;
  quarantined: boolean;
  axisScores: number[];
  activeChainIds: number[];
  companionHref?: string;
}) {
  const points = quarantined
    ? "58,52 58,52 58,52 58,52 58,52 58,52 58,52 58,52"
    : AXES_LABELS.map((_, i) => radarPoint(i, axisScores[i] ?? score100)).join(" ");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
        <div>
          <p className="text-[11px] uppercase tracking-[0.08em] text-[#8B95A8]">Subject</p>
          <p className="text-[14px] font-semibold text-[#F8FAFC] break-all">{subjectLabel}</p>
        </div>
        <span
          className={`text-[17px] font-bold tabular-nums ${quarantined ? "text-[#EF4444]" : "text-[#38BDF8]"}`}
        >
          {quarantined ? "0 / 100" : `${score100} / 100`}
        </span>
      </div>

      <div className="flex justify-center py-2">
        <svg
          viewBox="0 0 116 104"
          width="210"
          height="188"
          role="img"
          aria-label="8-axis behavioral radar"
        >
          <polygon points="58,12 86,24 98,52 86,80 58,92 30,80 18,52 30,24" fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="1" />
          <polygon points="58,28 75,35 82,52 75,69 58,76 41,69 34,52 41,35" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
          <line x1="58" y1="12" x2="58" y2="92" stroke="rgba(255,255,255,0.06)" />
          <line x1="18" y1="52" x2="98" y2="52" stroke="rgba(255,255,255,0.06)" />
          <polygon
            data-testid="v3-radar-polygon"
            points={points}
            fill={quarantined ? "rgba(239,68,68,0.20)" : "rgba(56,189,248,0.22)"}
            stroke={quarantined ? "#EF4444" : "#38BDF8"}
            strokeWidth="1.8"
          />
          <circle cx="58" cy="52" r="2" fill="#8B95A8" />
          <text x="58" y="8" textAnchor="middle" fill="#8B95A8" fontSize="6">AGE</text>
          <text x="90" y="21" textAnchor="start" fill="#8B95A8" fontSize="6">CAD</text>
          <text x="100" y="54" textAnchor="start" fill="#8B95A8" fontSize="6">DIV</text>
          <text x="90" y="86" textAnchor="start" fill="#8B95A8" fontSize="6">HYG</text>
          <text x="58" y="102" textAnchor="middle" fill="#8B95A8" fontSize="6">ESC</text>
          <text x="26" y="86" textAnchor="end" fill="#8B95A8" fontSize="6">PEER</text>
          <text x="15" y="54" textAnchor="end" fill="#8B95A8" fontSize="6">RESC</text>
          <text x="26" y="21" textAnchor="end" fill="#8B95A8" fontSize="6">SAVE</text>
        </svg>
      </div>

      {quarantined && (
        <p className="text-xs font-semibold text-[#EF4444]">
          Blocked ($0 Cap) · Quarantined. Explicit registry veto collapses all axes to origin.
        </p>
      )}

      <div className="tb-v3-divider pt-3">
        <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-[#8B95A8]">
          6-Chain Private Scan
        </p>
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          {CHAIN_LIST.map((ch) => {
            const active = !quarantined && activeChainIds.includes(ch.id);
            return (
              <div key={ch.id} className="flex items-center gap-2 text-[#F8FAFC]">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    quarantined ? "bg-[#EF4444]" : active ? "bg-[#10B981]" : "bg-[#F59E0B]"
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{ch.name}</span>
                <span className="ml-auto font-mono text-[11px] text-[#8B95A8] tabular-nums">
                  {ch.id}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="pt-2">
        <a
          href={companionHref}
          target="_blank"
          rel="noopener noreferrer"
          className="tb-v3-companion-pill inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-4 text-xs font-semibold"
        >
          Full 8-Axis Methodology on tandabill.world/trust ↗
        </a>
      </div>
    </div>
  );
}
