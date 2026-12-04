/**
 * BS-4.1 / UX3-#9 EMPTY-STATE single source of copy (spec: courier
 * UX3_SPEC_BS23_20261124.md, sha256-LF caa9d521d31efbc26f80c2605e3958fdb0cdcfe88f37411c021444e0f6534649).
 * The component and its goldens both import from here — copy drift becomes
 * a file diff, never a debate (portalAnchors doctrine, ADR-0010 sibling).
 */
export const EMPTY_STATE_COPY = {
  headline: "Split the tab without the awkward.",
  body: "Everyone pays their share up front, and the money moves only when everyone confirms.",
  subnote: "",
  ctaPrimary: "Create a bill",
  ctaSecondary: "How it works",
  previewChip: "Sample bill",
  // UX-TRUST §3: the canonical hero tile sells the guarded 480 proof, never a
  // "sample" that could point at another chain's ledger.
  liveChip: "See a live bill",
  explainerSteps: [
    { title: "Create", note: "Name the circle and its amount." },
    { title: "Fund", note: "Everyone pays their share into escrow." },
    { title: "Confirm", note: "Money moves only after all confirm." },
  ],
  // UX-TRUST (12-03): the fabricated preview contract died with the old
  // hardcoded rehearsal bill — the EmptyState/hero preview tile now receives a
  // server-resolved href from the CHAIN-GUARDED snapshot (real settled bill of
  // this profile, else the /proofs empty lane). previewChip stays as the
  // legacy label; the canonical hero renders previewLabel instead.
} as const;

/** §4b forbidden strings — marketing honesty law (M5) + jargon quarantine (A3). */
export const FORBIDDEN_STRINGS: readonly string[] = [
  "enforceable debt",
  "programmable trade settlement",
  "nullifier",
  "seat rotation mask",
];
