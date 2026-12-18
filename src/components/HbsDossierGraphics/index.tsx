import React, { useId } from "react";

export type RadarSubcategoryPoint = {
  id?: string;
  key?: string;
  label: string;
  score100: number;
};

export type CadenceSeries = {
  prior1y: number;
  window90_365d: number;
  window30_90d: number;
  window0_30d: number;
};

function clampScore(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, Math.round(v)));
}

function tierColor(score100: number, quarantined?: boolean): string {
  if (quarantined || score100 <= 0) return "#F43F5E";
  if (score100 >= 75) return "#2DD4BF";
  if (score100 >= 45) return "#38BDF8";
  return "#F59E0B";
}

function polarPoint(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [
    Math.round((cx + r * Math.cos(rad)) * 10) / 10,
    Math.round((cy + r * Math.sin(rad)) * 10) / 10,
  ];
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const [sx, sy] = polarPoint(cx, cy, r, startDeg);
  const [ex, ey] = polarPoint(cx, cy, r, endDeg);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${sx} ${sy} A ${r} ${r} 0 ${largeArc} 1 ${ex} ${ey}`;
}

const ARC_TRACK_PATH = describeArc(54, 48, 38, 150, 390);
const ARC_TOTAL_LEN = Math.round(((240 / 360) * 2 * Math.PI * 38) * 10) / 10;

export function HbsArcDialSvg({
  score,
  lcb100,
  quarantined,
  bandLabel,
  scoreTestId,
  ringTestId,
  valueAriaLabel = "Independent Wallet Trust Score",
}: {
  score: number;
  lcb100?: number | null;
  quarantined?: boolean;
  bandLabel?: string;
  scoreTestId?: string;
  ringTestId?: string;
  valueAriaLabel?: string;
}) {
  const clamped = clampScore(score);
  const stroke = tierColor(clamped, quarantined);
  const filled = Math.round(((clamped / 100) * ARC_TOTAL_LEN) * 10) / 10;
  const dashOffset = Math.max(0, Math.round((ARC_TOTAL_LEN - filled) * 10) / 10);
  const lcb =
    typeof lcb100 === "number" && Number.isFinite(lcb100)
      ? clampScore(lcb100)
      : null;
  const lcbAngle = lcb !== null ? 150 + (lcb / 100) * 240 : null;
  const lcbPt = lcbAngle !== null ? polarPoint(54, 48, 38, lcbAngle) : null;

  return (
    <div
      className="relative grid shrink-0 place-items-center"
      role="img"
      aria-label={`${valueAriaLabel}: ${clamped} out of 100`}
    >
      <svg
        viewBox="0 0 108 90"
        width={108}
        height={90}
        aria-hidden="true"
        data-testid={ringTestId}
        className="overflow-visible"
      >
        <path
          d={ARC_TRACK_PATH}
          fill="none"
          stroke="#1E293B"
          strokeWidth={6}
          strokeLinecap="round"
        />
        <path
          d={ARC_TRACK_PATH}
          fill="none"
          stroke={stroke}
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={ARC_TOTAL_LEN}
          strokeDashoffset={dashOffset}
          className="hbs-arc-active"
        />
        {lcbPt && (
          <circle
            cx={lcbPt[0]}
            cy={lcbPt[1]}
            r={3.2}
            fill="#0F172A"
            stroke="#34D399"
            strokeWidth={1.6}
          />
        )}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-1">
        <span
          aria-hidden="true"
          data-testid={scoreTestId}
          className="font-mono text-[24px] font-bold leading-none tabular-nums text-[#F8FAFC]"
        >
          {clamped}
        </span>
        <span className="mt-1 font-mono text-[9px] font-semibold uppercase tracking-[0.06em] text-slate-400">
          {bandLabel ?? "/ 100"}
        </span>
      </div>
    </div>
  );
}

const RADAR_CX = 58;
const RADAR_CY = 52;
const RADAR_R = 40;
const RADAR_ANGLES = [-90, -45, 0, 45, 90, 135, 180, 225];

function octagonPoints(radius: number): string {
  return RADAR_ANGLES.map((deg) => polarPoint(RADAR_CX, RADAR_CY, radius, deg).join(",")).join(" ");
}

const RADAR_OUTER_PTS = octagonPoints(RADAR_R);
const RADAR_INNER_PTS = octagonPoints(Math.round(RADAR_R * 0.55));
const RADAR_SPOKE_PATH = [0, 1, 2, 3]
  .map((i) => {
    const a = polarPoint(RADAR_CX, RADAR_CY, RADAR_R, RADAR_ANGLES[i]);
    const b = polarPoint(RADAR_CX, RADAR_CY, RADAR_R, RADAR_ANGLES[i + 4]);
    return `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
  })
  .join("");

export function HbsBehavioralRadarSvg({
  part1Subcategories,
  part2Subcategories,
  part1Score,
  part2Score,
  quarantined,
}: {
  part1Subcategories?: RadarSubcategoryPoint[];
  part2Subcategories?: RadarSubcategoryPoint[];
  part1Score: number;
  part2Score: number;
  quarantined?: boolean;
}) {
  const vals: number[] = [];
  for (let i = 0; i < 4; i++) {
    vals.push(quarantined ? 0 : clampScore(part1Subcategories?.[i]?.score100 ?? part1Score));
  }
  for (let i = 0; i < 4; i++) {
    vals.push(quarantined ? 0 : clampScore(part2Subcategories?.[i]?.score100 ?? part2Score));
  }
  const p1Display = quarantined ? 0 : clampScore(part1Score);
  const p2Display = quarantined ? 0 : clampScore(part2Score);

  const p1Coords = [0, 1, 2, 3].map((i) => {
    const r = quarantined ? 0 : Math.max(6, (vals[i] / 100) * RADAR_R);
    return polarPoint(RADAR_CX, RADAR_CY, r, RADAR_ANGLES[i]);
  });
  const p2Coords = [4, 5, 6, 7].map((i) => {
    const r = quarantined ? 0 : Math.max(6, (vals[i] / 100) * RADAR_R);
    return polarPoint(RADAR_CX, RADAR_CY, r, RADAR_ANGLES[i]);
  });
  const p1Poly = [
    [RADAR_CX, RADAR_CY],
    ...p1Coords,
  ]
    .map((p) => p.join(","))
    .join(" ");
  const p2Poly = [
    [RADAR_CX, RADAR_CY],
    ...p2Coords,
  ]
    .map((p) => p.join(","))
    .join(" ");
  const p1Dots = p1Coords.map((pt) => `M${pt[0]} ${pt[1]}h.01`).join("");
  const p2Dots = p2Coords.map((pt) => `M${pt[0]} ${pt[1]}h.01`).join("");

  return (
    <div
      className="flex shrink-0 flex-col items-center gap-1"
      role="img"
      aria-label={`Behavioral radar: Part I ${p1Display} out of 100, Part II ${p2Display} out of 100`}
    >
      <svg viewBox="0 0 116 104" width={108} height={96} aria-hidden="true">
        <polygon points={RADAR_OUTER_PTS} fill="none" stroke="#1E293B" strokeWidth={1} />
        <polygon points={RADAR_INNER_PTS} fill="none" stroke="#1E293B" strokeWidth={0.75} strokeDasharray="2 2" />
        <path d={RADAR_SPOKE_PATH} fill="none" stroke="#1E293B" strokeWidth={0.75} />
        <polygon
          points={p1Poly}
          fill={quarantined ? "#FB7185" : "#38BDF8"}
          fillOpacity={0.22}
          stroke={quarantined ? "#FB7185" : "#38BDF8"}
          strokeWidth={1.5}
        />
        <polygon
          points={p2Poly}
          fill={quarantined ? "#FB7185" : "#2DD4BF"}
          fillOpacity={0.22}
          stroke={quarantined ? "#FB7185" : "#2DD4BF"}
          strokeWidth={1.5}
        />
        <path d={p1Dots} stroke={quarantined ? "#FB7185" : "#38BDF8"} strokeLinecap="round" strokeWidth={4} />
        <path d={p2Dots} stroke={quarantined ? "#FB7185" : "#2DD4BF"} strokeLinecap="round" strokeWidth={4} />
      </svg>
      <div className="flex items-center gap-2 font-mono text-[9px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <span
            className={`inline-block h-1.5 w-1.5 rounded-full ${quarantined ? "bg-rose-400" : "bg-[#38BDF8]"}`}
            aria-hidden="true"
          />
          6-Chain
        </span>
        <span className="inline-flex items-center gap-1">
          <span
            className={`inline-block h-1.5 w-1.5 rounded-full ${quarantined ? "bg-rose-400" : "bg-[#2DD4BF]"}`}
            aria-hidden="true"
          />
          Chain-480
        </span>
      </div>
    </div>
  );
}

export function HbsCiWhiskerSvg({
  score100,
  halfwidth,
}: {
  score100: number;
  halfwidth: number;
}) {
  const s = clampScore(score100);
  const hw = Number.isFinite(halfwidth) ? Math.max(0, Math.min(50, halfwidth)) : 0;
  const xLow = Math.max(2, Math.min(54, ((s - hw) / 100) * 52 + 2));
  const xHigh = Math.max(xLow + 2, Math.min(54, ((s + hw) / 100) * 52 + 2));
  const xMid = Math.max(2, Math.min(54, (s / 100) * 52 + 2));
  return (
    <svg
      viewBox="0 0 56 10"
      width={56}
      height={10}
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x={2} y={4} width={52} height={2} rx={1} fill="#1E293B" />
      <rect x={xLow} y={3} width={xHigh - xLow} height={4} rx={2} fill="#34D399" fillOpacity={0.65} />
      <circle cx={xMid} cy={5} r={2.5} fill="#F8FAFC" />
    </svg>
  );
}

export function HbsCryptoSealBar({
  eip712Present,
  sealTestId,
  sealLabel = "EIP-712 Signed Standing",
  bandLabel,
  assuranceNode,
  archetypeNode,
  score100,
  ciHalfwidth,
}: {
  eip712Present: boolean;
  sealTestId?: string;
  sealLabel?: string;
  bandLabel?: string;
  assuranceNode?: React.ReactNode;
  archetypeNode?: React.ReactNode;
  score100: number;
  ciHalfwidth?: number | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="hbs-crypto-seal-bar">
      {bandLabel && (
        <span className="rounded-md border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-200">
          {bandLabel}
        </span>
      )}
      {archetypeNode}
      {assuranceNode}
      {typeof ciHalfwidth === "number" && ciHalfwidth > 0 && (
        <span className="inline-flex items-center rounded-md border border-emerald-500/25 bg-slate-900/80 px-1.5 py-1">
          <HbsCiWhiskerSvg score100={score100} halfwidth={ciHalfwidth} />
        </span>
      )}
      {eip712Present && (
        <span
          data-testid={sealTestId}
          className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300"
        >
          <svg viewBox="0 0 12 12" width={11} height={11} aria-hidden="true" className="shrink-0">
            <path
              d="M6 1L10.5 2.7V5.7C10.5 8.3 8.6 10.3 6 11C3.4 10.3 1.5 8.3 1.5 5.7V2.7L6 1Z"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.3}
            />
            <path d="M4 6L5.4 7.4L8.2 4.6" fill="none" stroke="currentColor" strokeWidth={1.3} />
          </svg>
          {sealLabel}
        </span>
      )}
    </div>
  );
}

export function HbsCredentialHero({
  score,
  lcb100,
  quarantined,
  dialBandLabel,
  scoreTestId,
  ringTestId,
  part1Score,
  part2Score,
  part1Subcategories,
  part2Subcategories,
  showRadar = true,
  children,
}: {
  score: number;
  lcb100?: number | null;
  quarantined?: boolean;
  dialBandLabel?: string;
  scoreTestId?: string;
  ringTestId?: string;
  part1Score: number;
  part2Score: number;
  part1Subcategories?: RadarSubcategoryPoint[];
  part2Subcategories?: RadarSubcategoryPoint[];
  showRadar?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="hbs-credential-grid">
      <div className="flex items-center justify-center gap-3 sm:flex-col sm:justify-start">
        <HbsArcDialSvg
          score={score}
          lcb100={lcb100}
          quarantined={quarantined}
          bandLabel={dialBandLabel}
          scoreTestId={scoreTestId}
          ringTestId={ringTestId}
        />
        {showRadar && (
          <HbsBehavioralRadarSvg
            part1Score={part1Score}
            part2Score={part2Score}
            part1Subcategories={part1Subcategories}
            part2Subcategories={part2Subcategories}
            quarantined={quarantined}
          />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">{children}</div>
    </div>
  );
}

export function useChainMarkPrefix(): string {
  const uid = useId();
  return `hbs${uid.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

export function ChainNetworkSpriteDefs({ prefix }: { prefix: string }) {
  return (
    <svg
      aria-hidden="true"
      width={0}
      height={0}
      className="pointer-events-none absolute h-0 w-0 overflow-hidden"
    >
      <defs>
        <symbol id={`${prefix}-chain-480`} viewBox="0 0 18 18">
          <circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M5 7.5H13M5 10.5H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </symbol>
        <symbol id={`${prefix}-chain-1`} viewBox="0 0 18 18">
          <path d="M9 2L14 9L9 12L4 9L9 2Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M4.5 11.2L9 16L13.5 11.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </symbol>
        <symbol id={`${prefix}-chain-8453`} viewBox="0 0 18 18">
          <circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M6.5 9H15.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </symbol>
        <symbol id={`${prefix}-chain-42161`} viewBox="0 0 18 18">
          <polygon points="9,2 15,5.5 15,12.5 9,16 3,12.5 3,5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M7.5 12L9.5 6L11.5 12" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </symbol>
        <symbol id={`${prefix}-chain-10`} viewBox="0 0 18 18">
          <circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="6.8" cy="9" r="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M10.5 11V7H12.2C13 7 13 8.8 12.2 8.8H10.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </symbol>
        <symbol id={`${prefix}-chain-137`} viewBox="0 0 18 18">
          <path d="M6 7.5L9 5.8L12 7.5V10.5L9 12.2L6 10.5V7.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="3 2" />
        </symbol>
      </defs>
    </svg>
  );
}

const KNOWN_CHAIN_IDS = new Set([480, 1, 8453, 42161, 10, 137]);

export function ChainNetworkMarkSvg({
  chainId,
  prefix,
  active,
}: {
  chainId: number;
  prefix: string;
  active: boolean;
}) {
  const safeId = KNOWN_CHAIN_IDS.has(chainId) ? chainId : 480;
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 18 18"
      aria-hidden="true"
      className={`shrink-0 ${active ? "text-[#38BDF8] opacity-100" : "text-slate-500 opacity-60"}`}
    >
      <use href={`#${prefix}-chain-${safeId}`} />
    </svg>
  );
}

export function HbsCadenceHistogram({
  cadence,
}: {
  cadence: CadenceSeries;
}) {
  const buckets = [
    { key: "1y+", label: "1y+ Prior", value: cadence.prior1y, accent: false },
    { key: "90d", label: "90d-1y", value: cadence.window90_365d, accent: false },
    { key: "30d", label: "30d-90d", value: cadence.window30_90d, accent: false },
    { key: "now", label: "Last 30d", value: cadence.window0_30d, accent: true },
  ];
  const peak = Math.max(1, ...buckets.map((b) => Math.max(0, b.value)));

  return (
    <div className="space-y-2" data-testid="hbs-cadence-histogram">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {buckets.map((b) => {
          const pct = Math.max(8, Math.round((Math.max(0, b.value) / peak) * 100));
          return (
            <div key={b.key} className="rounded-lg bg-slate-900/65 px-2.5 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-400">{b.label}</span>
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${
                    b.accent ? "text-[#38BDF8]" : "text-slate-100"
                  }`}
                >
                  {b.value}
                </span>
              </div>
              <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-slate-800/90">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: b.accent ? "#2DD4BF" : "#38BDF8",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function WIIFMIconSvg({
  kind,
}: {
  kind: "split" | "save" | "tanda";
}) {
  if (kind === "split") {
    return (
      <svg viewBox="0 0 16 16" width={15} height={15} aria-hidden="true" className="shrink-0">
        <path
          d="M3 4.5H7.2L9.5 8M3 11.5H7.2L9.5 8M9.5 8H13.5M11.3 5.8L13.5 8L11.3 10.2"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (kind === "save") {
    return (
      <svg viewBox="0 0 16 16" width={15} height={15} aria-hidden="true" className="shrink-0">
        <path
          d="M2.5 11.5L6 8L8.5 10.2L13.5 4.5M10.3 4.5H13.5V7.7"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" width={15} height={15} aria-hidden="true" className="shrink-0">
      <path
        d="M8 2L9.6 5.9L13.7 6.3L10.6 9L11.5 13L8 10.9L4.5 13L5.4 9L2.3 6.3L6.4 5.9L8 2Z"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
    </svg>
  );
}
