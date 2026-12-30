"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { RouteTitleSync } from "@/components/RouteTitleSync";
import { BottomStrip } from "@/components/BottomStrip";
import { useMiniKitWebView } from "@/lib/minikitWebView";
import { HeaderSignInPill } from "@/components/UnifiedAuthDock";

export interface AppTabShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  testId?: string;
  mainTestId?: string;
  withBottomNav?: boolean;
}

/**
 * Shared v3.0 Anti-Slop shell: identical 64px header (20px left keyline,
 * 96px empty top-right World App safe zone), 20px gutters, 24px card breaks,
 * centered 480px column on desktop, zero website footers.
 */
export function AppTabShell({
  title,
  subtitle,
  children,
  testId = "app-tab-shell",
  mainTestId,
  withBottomNav = false,
}: AppTabShellProps) {
  const inMiniKitWebView = useMiniKitWebView();
  return (
    <div className="v3-app-shell tb-page-shell" data-testid={testId}>
      <RouteTitleSync />
      <header
        data-testid="v3-topbar"
        className="v3-app-header"
        data-minikit-clearance={inMiniKitWebView ? "true" : undefined}
      >
        <Link href="/" className="shrink-0" aria-label="Tanda home">
          <Image
            src="/brand/navbar-mark.png"
            alt="Tanda brand mark"
            width={28}
            height={28}
            unoptimized
            priority
            className="h-7 w-7 shrink-0 object-contain"
            data-testid="navbar-brand-mark"
          />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 data-testid="v3-header-title">{title}</h1>
          <p data-testid="v3-header-subtitle">{subtitle}</p>
        </div>
        <HeaderSignInPill />
        {inMiniKitWebView ? (
          <div
            data-testid="minikit-host-pill-clearance"
            aria-hidden="true"
            className="sr-only"
          />
        ) : null}
      </header>
      <main
        id="main-content"
        tabIndex={-1}
        data-testid={mainTestId}
        data-b6-scroller=""
        className="v3-app-main"
      >
        {children}
      </main>
      {withBottomNav ? <BottomStrip /> : null}
    </div>
  );
}

export function InstrumentCard({
  children,
  className = "",
  testId,
  ariaLabel,
  id,
  flush = false,
}: {
  children: ReactNode;
  className?: string;
  testId?: string;
  ariaLabel?: string;
  id?: string;
  flush?: boolean;
}) {
  return (
    <section
      id={id}
      data-testid={testId}
      aria-label={ariaLabel}
      className={`tanda-card tb-v3-card ${flush ? "tanda-card-flush" : ""} ${className}`}
    >
      {children}
    </section>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  testId?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  testId,
  className = "",
}: {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  testId?: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      data-testid={testId}
      className={`v3-segmented ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            data-tap-tight="true"
            data-testid={opt.testId}
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className="v3-segmented-btn"
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function MetricDisplay({
  value,
  prefix,
  suffix,
  tone = "primary",
  testId,
  className = "",
}: {
  value: string;
  prefix?: string;
  suffix?: string;
  tone?: "zima" | "hbs" | "pink" | "primary" | "veto";
  testId?: string;
  className?: string;
}) {
  const toneClass =
    tone === "veto"
      ? "text-[#F7931A]"
      : tone === "zima"
        ? "text-[#38BDF8]"
        : tone === "hbs"
          ? "text-[#F7931A]"
          : tone === "pink"
            ? "text-[#EC4899]"
            : "text-[#FFFFFF]";
  return (
    <span
      data-testid={testId}
      className={`inline-flex items-baseline ${suffix === "%" ? "gap-0" : "gap-1.5"} ${className}`}
    >
      {prefix ? (
        <span
          data-v3-affix="prefix"
          className="text-[16px] font-medium leading-[22px] text-[#94A3B8]"
        >
          {prefix}
        </span>
      ) : null}
      <span
        data-v3-metric=""
        className={`text-[34px] font-semibold leading-[40px] tracking-[-0.03em] tabular-nums ${toneClass}`}
      >
        {value}
      </span>
      {suffix ? (
        <span
          data-v3-affix="suffix"
          className="text-[16px] font-medium leading-[22px] text-[#94A3B8]"
        >
          {suffix}
        </span>
      ) : null}
    </span>
  );
}

export function PrimaryButton({
  children,
  href,
  onClick,
  disabled = false,
  type = "button",
  testId,
  cta = true,
  dataPillar,
  className = "",
}: {
  children: ReactNode;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit";
  testId?: string;
  cta?: boolean;
  dataPillar?: "tandabill" | "tandasave" | "tandahbs";
  className?: string;
}) {
  if (href && !disabled) {
    return (
      <Link
        href={href}
        data-testid={testId}
        data-cta={cta ? "" : undefined}
        data-pillar={dataPillar}
        className={`v3-primary-btn ${className}`}
      >
        {children}
      </Link>
    );
  }
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
      data-cta={cta && !disabled ? "" : undefined}
      data-pillar={dataPillar}
      className={`v3-primary-btn ${className}`}
    >
      {children}
    </button>
  );
}

export function DetailSheet({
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
      className="v3-detail-sheet tb-v3-sheet"
    >
      <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/15" aria-hidden="true" />
      <div className="flex items-center justify-between gap-3 pb-3">
        <h2 id={titleId} className="text-[16px] font-semibold leading-[22px] tracking-[-0.01em] text-[#F5F7FA]">
          {title}
        </h2>
        <button
          type="button"
          data-tap-tight="true"
          aria-label="Close"
          onClick={() => {
            const dlg = ref.current;
            if (dlg && typeof dlg.close === "function" && dlg.open) {
              dlg.close();
            } else {
              onClose();
            }
          }}
          className="inline-flex h-10 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-[#171E2C] text-[#F5F7FA]"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>
      <div className="max-h-[70dvh] overflow-y-auto pb-2">{children}</div>
    </dialog>
  );
}

/* Backwards-compatible aliases used by existing v3.0 imports and tests. */
export const V3BottomSheet = DetailSheet;

export function V3TopBar({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
  endAdornment?: ReactNode;
}) {
  return (
    <div data-testid="v3-topbar" className="v3-app-header">
      <Link href="/" className="shrink-0" aria-label="Tanda home">
        <Image
          src="/brand/navbar-mark.png"
          alt="Tanda brand mark"
          width={28}
          height={28}
          unoptimized
          priority
          className="h-7 w-7 shrink-0 object-contain"
          data-testid="navbar-brand-mark"
        />
      </Link>
      <div className="min-w-0 flex-1">
        <h1 data-testid="v3-header-title">{title}</h1>
        <p data-testid="v3-header-subtitle">{subtitle}</p>
      </div>
    </div>
  );
}

export function V3Overline({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
  first?: boolean;
}) {
  return <p className={`v3-overline ${className}`}>{children}</p>;
}

export function V3CompanionPill({
  href,
  label = "Details on tandabill.world ↗",
  testId,
}: {
  href: string;
  label?: string;
  testId?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={testId}
      className="v3-companion-link tb-v3-companion-pill"
    >
      {label}
    </a>
  );
}

const AXES_META = [
  { code: "AGE", label: "Wallet Age" },
  { code: "6CH", label: "Chain Breadth" },
  { code: "T7P", label: "Economic Posture" },
  { code: "HYG", label: "Address Hygiene" },
  { code: "ESC", label: "Escrow Stewardship" },
  { code: "PEER", label: "Circle Diversity" },
  { code: "RESC", label: "Settlement Reliability" },
  { code: "MAST", label: "PoH Kaizen Mastery" },
] as const;

const CHAIN_LIST = [
  { id: 480, name: "World Chain", note: "Root" },
  { id: 1, name: "Ethereum", note: "L1" },
  { id: 8453, name: "Base", note: "L2" },
  { id: 42161, name: "Arbitrum", note: "L2" },
  { id: 10, name: "Optimism", note: "L2" },
  { id: 137, name: "Polygon", note: "PoS" },
] as const;

function radarPoint(idx: number, val: number): string {
  const ang = ((-90 + idx * 45) * Math.PI) / 180;
  const r = (Math.max(0, Math.min(100, val)) / 100) * 40;
  return `${(78 + Math.cos(ang) * r).toFixed(1)},${(72 + Math.sin(ang) * r).toFixed(1)}`;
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
    : AXES_META.map((_, i) => radarPoint(i, axisScores[i] ?? score100)).join(" ");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-[#94A0B8]">Subject</p>
          <p className="truncate text-[14px] font-semibold text-[#F5F7FA]">{subjectLabel}</p>
        </div>
        <span
          className={`shrink-0 text-[16px] font-semibold tabular-nums ${quarantined ? "text-[#F7931A]" : "text-[#FFFFFF]"}`}
        >
          {quarantined ? "0 / 100" : `${score100} / 100`}
        </span>
      </div>

      <div className="flex flex-col items-center gap-3">
        <svg viewBox="0 0 156 144" width="156" height="144" role="img" aria-label="8-axis standing radar" className="shrink-0">
          {[40, 26, 13].map((rad) => (
            <polygon
              key={rad}
              points={AXES_META.map((_, i) => {
                const a = ((-90 + i * 45) * Math.PI) / 180;
                return `${(78 + Math.cos(a) * rad).toFixed(1)},${(72 + Math.sin(a) * rad).toFixed(1)}`;
              }).join(" ")}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="1"
            />
          ))}
          <polygon
            data-testid="sheet-radar-polygon"
            points={points}
            fill={quarantined ? "rgba(239,68,68,0.18)" : "rgba(247,147,26,0.18)"}
            stroke={quarantined ? "#F7931A" : "#F7931A"}
            strokeWidth="1.75"
          />
          {AXES_META.map((ax, i) => {
            const a = ((-90 + i * 45) * Math.PI) / 180;
            const x = 78 + Math.cos(a) * 54;
            const y = 72 + Math.sin(a) * 54;
            return <text key={ax.code} x={x.toFixed(1)} y={y.toFixed(1)} fontSize="8" fill="#94A3B8" textAnchor="middle" dominantBaseline="middle">{ax.code}</text>;
          })}
        </svg>
        <div className="grid w-full grid-cols-2 gap-x-3 gap-y-2 text-[12px] tabular-nums">
          {AXES_META.map((ax, i) => (
            <div key={ax.code} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[#94A3B8]">
                <span className="font-mono text-[11px] font-semibold text-[#F7931A]">{ax.code}</span>{" "}
                <span className="text-[#F1F5F9]">{ax.label}</span>
              </span>
              <span className="shrink-0 font-semibold text-[#FFFFFF]">
                {quarantined ? 0 : Math.round(axisScores[i] ?? score100)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="v3-divider pt-3">
        <p className="mb-2 text-[12px] font-medium text-[#94A3B8]">6 chains · Balances private</p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12px]">
          {CHAIN_LIST.map((ch) => {
            const active = !quarantined && activeChainIds.includes(ch.id);
            return (
              <div key={ch.id} className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-[#F1F5F9]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      active ? "bg-[#F7931A]" : quarantined ? "bg-[#F7931A]" : "bg-[#647087]"
                    }`}
                    aria-hidden="true"
                  />
                  {ch.name}
                </span>
                <span className="text-[#94A3B8]">{ch.note}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="v3-divider pt-1">
        <a
          href={companionHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center text-[13px] font-semibold text-[#F7931A] hover:underline"
        >
          Explore TandaHBS on tandabill.world ↗
        </a>
      </div>
    </div>
  );
}
