export interface QcFixSurface {
  id: string;
  app: "tandabill-miniapp" | "fluxnimbusai-web";
  path: string;
  url: string;
  focusChecks: string[];
}

export interface QcFixNode {
  id: "Flux" | "Xixi" | "Harley" | "Aeye" | "Nimbus" | "V3Guru";
  role: string;
  costTier: "local_zero_api" | "review_escalated";
  hardwareHint: string;
}

export interface QcFixWorkOffer {
  offerId: string;
  slotIndex: number;
  windowMinutes: 10;
  qcPhaseMinutes: 5;
  fixPhaseMinutes: 5;
  qcNode: QcFixNode;
  fixNode: QcFixNode;
  verifierNode: QcFixNode;
  surface: QcFixSurface;
  costPolicy: "local_zero_burn_first_escalate_on_defect_only";
  immediateHeartbeatHbsPoints: 0;
  stewardshipRule: "zero_for_empty_ping_credit_on_verified_defect_plus_merged_fix";
  checklist: string[];
}

export const QCFIX_SURFACES: QcFixSurface[] = [
  {
    id: "home",
    app: "tandabill-miniapp",
    path: "/",
    url: "https://app.tandabill.world/",
    focusChecks: [
      "HTTP 200 + zero console errors at 390x844",
      "AdventureJourney Level 1-3 character/mission/boss flow",
      "overflowX === 0 and clear bottom nav padding",
    ],
  },
  {
    id: "try-arcade",
    app: "tandabill-miniapp",
    path: "/try",
    url: "https://app.tandabill.world/try",
    focusChecks: [
      "Character Select 36x36 SVGs + Mission Classification tiles",
      "Ungameable Boss Choice Fork + 0.01 USDC preset launch",
      "Gate-0 /api/ce-kaizen airlock pulse submission",
    ],
  },
  {
    id: "bills-steward",
    app: "tandabill-miniapp",
    path: "/bills",
    url: "https://app.tandabill.world/bills",
    focusChecks: [
      "BillsDashboard signed-out / signed-in parity",
      "StewardshipCloseoutCard live Chain-480 status classification",
      "Zero reverting actions on unfunded $0.00 factory drafts",
    ],
  },
  {
    id: "proofs-explorer",
    app: "tandabill-miniapp",
    path: "/proofs",
    url: "https://app.tandabill.world/proofs",
    focusChecks: [
      "Strictly read-only receipts (zero wallet write triggers)",
      "Show all bills expansion + Worldscan links",
      "Read-only disclaimer clears BottomStrip on 390x844 scroll",
    ],
  },
  {
    id: "create-flow",
    app: "tandabill-miniapp",
    path: "/create",
    url: "https://app.tandabill.world/create",
    focusChecks: [
      "?preset=micro pre-fills 0.02 USDC cleanly without auto-signing",
      "@username + 0x participant resolution",
      "Mobile 44px touch floor across inputs and CTA",
    ],
  },
  {
    id: "profile-hbs",
    app: "tandabill-miniapp",
    path: "/profile",
    url: "https://app.tandabill.world/profile",
    focusChecks: [
      "HbsTrustCard @username & 0x lookup",
      "5-pillar proprietary standing bars + surgical next steps",
      "Community social pills 44px touch targets",
    ],
  },
  {
    id: "web-rewards",
    app: "fluxnimbusai-web",
    path: "/tandabill/rewards/",
    url: "https://fluxnimbusai.com/tandabill/rewards/",
    focusChecks: [
      "Gate-0 Airlock /api/contributions form validation & HTML5 pattern",
      "Interactive Positive-Sum & Comeback Arc slider",
      "EN/ES/PT/ID parity + 390x844 zero horizontal overflow",
    ],
  },
  {
    id: "web-trust",
    app: "fluxnimbusai-web",
    path: "/tandabill/trust/",
    url: "https://fluxnimbusai.com/tandabill/trust/",
    focusChecks: [
      "Wallet Behavior Trust Bureau @username + 0x lookup",
      "Band B1-B5 caps ($50/$250/$1,500/$5,000/$15,000) & BiStander caps ($25-$500)",
      "Shareable 1200x630 /api/trust-og card parity",
    ],
  },
];

export const QCFIX_ROSTER: QcFixNode[] = [
  {
    id: "Flux",
    role: "Local First-Pass Visual & DOM Scout",
    costTier: "local_zero_api",
    hardwareHint: "Local RTX 3080 Ti / Strata + Headless Chromium ($0 cloud LLM spend)",
  },
  {
    id: "Xixi",
    role: "Browser Flow & Telemetry Verifier",
    costTier: "local_zero_api",
    hardwareHint: "Local node Playwright/CDP screenshot + DOM geometry check",
  },
  {
    id: "Harley",
    role: "Contract & ABI Truth Adjudicator",
    costTier: "local_zero_api",
    hardwareHint: "World Chain 480 eth_call / eth_estimateGas parity guard",
  },
  {
    id: "Aeye",
    role: "Security & Airlock Boundary Auditor",
    costTier: "review_escalated",
    hardwareHint: "Gate-0 injection/custody boundary & header inspection",
  },
  {
    id: "Nimbus",
    role: "Release & Provenance GateKeeper",
    costTier: "review_escalated",
    hardwareHint: "Provgate trailers, SSOT parity & Vercel prod readiness",
  },
  {
    id: "V3Guru",
    role: "UX Craft & Surgical Fix Sprinter",
    costTier: "review_escalated",
    hardwareHint: "Escalate ONLY on confirmed visual/chain defect for 5-min surgical PR",
  },
];

export function buildQcFixWorkOffer(
  nowMs = Date.now(),
  slotOverride?: number | null,
): QcFixWorkOffer {
  const rawSlot =
    typeof slotOverride === "number" && Number.isFinite(slotOverride) && slotOverride >= 0
      ? Math.floor(slotOverride)
      : Math.floor(nowMs / 600_000);
  const surface = QCFIX_SURFACES[rawSlot % QCFIX_SURFACES.length];
  // Bias QC assignment toward local zero-burn scouts first, rotating cleanly across the roster
  const qcIdx = (rawSlot * 5) % QCFIX_ROSTER.length;
  const fixIdx = (qcIdx + 1) % QCFIX_ROSTER.length;
  const verifierIdx = (qcIdx + 2) % QCFIX_ROSTER.length;
  const qcNode = QCFIX_ROSTER[qcIdx];
  const fixNode = QCFIX_ROSTER[fixIdx];
  const verifierNode = QCFIX_ROSTER[verifierIdx];
  const offerId = `QCFIX-${rawSlot}-${surface.id.toUpperCase()}`;

  return {
    offerId,
    slotIndex: rawSlot,
    windowMinutes: 10,
    qcPhaseMinutes: 5,
    fixPhaseMinutes: 5,
    qcNode,
    fixNode,
    verifierNode,
    surface,
    costPolicy: "local_zero_burn_first_escalate_on_defect_only",
    immediateHeartbeatHbsPoints: 0,
    stewardshipRule: "zero_for_empty_ping_credit_on_verified_defect_plus_merged_fix",
    checklist: [
      ...surface.focusChecks,
      "Check live Chain-480 actionable Stewardship bills (0x5e041ca9 execute, 0xcdcf3689 rescue, 0x409553ad close)",
      "Escalate to 5-min Fix PR ONLY if reproducible DOM, screenshot, HTTP, or RPC defect is captured",
    ],
  };
}
