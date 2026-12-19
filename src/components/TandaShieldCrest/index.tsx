import React from "react";

export type ShieldActorKind = "newcomer" | "poh" | "hba" | "quarantined";

const BAND_RIM_COLOR: Record<string, string> = {
  B1: "#F7931A",
  B2: "#2DD4BF",
  B3: "#10B981",
  B4: "#F59E0B",
  B5: "#EC4899",
};

export function resolveShieldColors({
  bandId = "B1",
  actorKind = "newcomer",
  pocActive = false,
  quarantined = false,
}: {
  bandId?: string;
  actorKind?: ShieldActorKind;
  pocActive?: boolean;
  quarantined?: boolean;
}) {
  const normalizedBand = bandId.toUpperCase();
  const rim = quarantined ? "#FB7185" : (BAND_RIM_COLOR[normalizedBand] ?? "#F7931A");
  const crown = quarantined ? "#FB7185" : pocActive ? "#F59E0B" : "#475569";
  const heart = quarantined
    ? "#FB7185"
    : actorKind === "poh"
      ? "#10B981"
      : actorKind === "hba"
        ? "#F7931A"
        : "#94A3B8";
  return { rim, crown, heart };
}

function heartPathD(actorKind: ShieldActorKind, quarantined: boolean): string {
  if (quarantined) return "M14 19l8 8m0-8-8 8";
  if (actorKind === "poh") return "M13.5 23a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M16 23l1.5 1.5 3-3";
  if (actorKind === "hba") return "M18 18l4.5 4.5-4.5 4.5-4.5-4.5zM18 22.4v.2";
  return "M14 23a4 4 0 1 0 8 0a4 4 0 1 0-8 0m4-.1v.2";
}

export function renderTandaShieldInnerPaths({
  bandId = "B1",
  actorKind = "newcomer",
  pocActive = false,
  quarantined = false,
}: {
  bandId?: string;
  actorKind?: ShieldActorKind;
  pocActive?: boolean;
  quarantined?: boolean;
}): string {
  const { rim, crown, heart } = resolveShieldColors({
    bandId,
    actorKind,
    pocActive,
    quarantined,
  });
  const crownAttrs = pocActive && !quarantined ? `fill="${crown}"` : `fill="none" stroke="${crown}" stroke-width="1.4"`;
  return (
    `<path d="M10 9l3-5 5 3 5-3 3 5Z" ${crownAttrs}/>` +
    `<path d="M18 11l11 4v8c0 7-5 12-11 14c-6-2-11-7-11-14v-8Z" fill="#070B14" stroke="${rim}" stroke-width="1.8"/>` +
    `<path d="${heartPathD(actorKind, quarantined)}" fill="none" stroke="${heart}" stroke-width="1.6" stroke-linecap="round"/>`
  );
}

export function TandaShieldSvgGroup({
  bandId = "B1",
  actorKind = "newcomer",
  pocActive = false,
  quarantined = false,
  transform,
}: {
  bandId?: string;
  actorKind?: ShieldActorKind;
  pocActive?: boolean;
  quarantined?: boolean;
  transform?: string;
}) {
  const { rim, crown, heart } = resolveShieldColors({
    bandId,
    actorKind,
    pocActive,
    quarantined,
  });

  return (
    <g transform={transform}>
      <path
        d="M10 9l3-5 5 3 5-3 3 5Z"
        fill={pocActive && !quarantined ? crown : "none"}
        stroke={pocActive && !quarantined ? undefined : crown}
        strokeWidth={pocActive && !quarantined ? undefined : 1.4}
      />
      <path
        d="M18 11l11 4v8c0 7-5 12-11 14c-6-2-11-7-11-14v-8Z"
        fill="#070B14"
        stroke={rim}
        strokeWidth={1.8}
      />
      <path
        d={heartPathD(actorKind, quarantined)}
        fill="none"
        stroke={heart}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
    </g>
  );
}

export function TandaShieldCrest({
  bandId = "B1",
  actorKind = "newcomer",
  pocActive = false,
  quarantined = false,
  size = 36,
  testId = "tanda-shield-crest",
}: {
  bandId?: string;
  actorKind?: ShieldActorKind;
  pocActive?: boolean;
  quarantined?: boolean;
  size?: number;
  testId?: string;
}) {
  const height = Math.round((size * 40) / 36);
  const label = quarantined
    ? "Blocked Shield"
    : `Band ${bandId} ${actorKind === "poh" ? "PoH" : actorKind === "hba" ? "HBA" : "Starter"}`;

  return (
    <svg
      viewBox="0 0 36 40"
      width={size}
      height={height}
      role="img"
      aria-label={label}
      data-testid={testId}
      fill="none"
    >
      <TandaShieldSvgGroup
        bandId={bandId}
        actorKind={actorKind}
        pocActive={pocActive}
        quarantined={quarantined}
      />
    </svg>
  );
}
