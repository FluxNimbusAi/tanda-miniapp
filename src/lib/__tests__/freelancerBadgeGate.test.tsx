// @vitest-environment jsdom
// CSO-P1-02a (card t_9d121251): [Copy Verified Freelancer Escrow Badge] is
// gated strictly to B2+ (humanCap >= $250), PoH-verified (server-derived
// verified_human), non-caution and non-quarantined wallets. 0-tx B1 burners
// must NEVER render or copy the badge — pinned on both surfaces.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { LiveStanding } from "@/app/trust/[wallet]/LiveStanding";

const liveSrc = readFileSync(
  path.join(process.cwd(), "src/app/trust/[wallet]/LiveStanding.tsx"),
  "utf8",
);
const showcaseSrc = readFileSync(
  path.join(process.cwd(), "src/components/WalletTrustShowcase/index.tsx"),
  "utf8",
);

describe("CSO-P1-02a Freelancer Badge gating — source pins", () => {
  it("LiveStanding gates the badge on B2+ humanCap, verified, non-caution, non-quarantined", () => {
    expect(liveSrc).toContain("freelancerBadgeEligible");
    expect(liveSrc).toContain("(standing?.band?.humanCapUsdc ?? 0) >= 250");
    expect(liveSrc).toContain("standing?.verified === true");
    expect(liveSrc).toContain("(standing?.cautionIndicators?.length ?? 0) === 0");
    // the legacy score-only gate must be gone from the badge condition
    expect(liveSrc).not.toContain("score !== null && score > 0 && !quarantined ? (");
  });

  it("WalletTrustShowcase gates the badge on B2+ humanCap, verified, non-caution, non-vetoed", () => {
    expect(showcaseSrc).toContain("freelancerBadgeEligible");
    expect(showcaseSrc).toContain("(data?.band?.humanCapUsdc ?? 0) >= 250");
    expect(showcaseSrc).toContain("data?.verified === true");
    expect(showcaseSrc).toContain("!isCaution");
    expect(showcaseSrc).not.toContain("!vetoZero && scoreVal > 0 && subjectAddress ? (");
  });
});

function stubStanding(payload: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ),
  );
}

const B1_BURNER = {
  address: "0x" + "e".repeat(40),
  quarantined: false,
  verified: false,
  cautionIndicators: [],
  band: { id: "B1", label: "first trust", humanCapUsdc: 50, guestCapUsdc: 25 },
  trustScore: { score100: 12, classification: "new" },
};

const B2_VERIFIED = {
  address: "0x" + "f".repeat(40),
  quarantined: false,
  verified: true,
  cautionIndicators: [],
  band: { id: "B2", label: "steady hands", humanCapUsdc: 250, guestCapUsdc: 100 },
  trustScore: { score100: 71, classification: "established" },
};

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup(); // vitest globals off here — no auto-cleanup between renders
});

describe("CSO-P1-02a Freelancer Badge gating — live render", () => {
  it("0-tx B1 burner never renders the Verified Freelancer badge", async () => {
    stubStanding(B1_BURNER);
    render(<LiveStanding wallet={B1_BURNER.address as string} />);
    await waitFor(() => expect(screen.getByTestId("trust-bureau-score")).toBeTruthy());
    expect(screen.queryByTestId("standing-freelancer-badge")).toBeNull();
    expect(screen.queryByTestId("standing-badge-copy")).toBeNull();
  });

  it("B2+ PoH-verified non-caution wallet renders the badge", async () => {
    stubStanding(B2_VERIFIED);
    render(<LiveStanding wallet={B2_VERIFIED.address as string} />);
    await waitFor(() => expect(screen.getByTestId("standing-freelancer-badge")).toBeTruthy());
    expect(screen.getByTestId("standing-badge-copy")).toBeTruthy();
  });

  it("B2+ but unverified (no PoH) wallet never renders the badge", async () => {
    stubStanding({ ...B2_VERIFIED, verified: false });
    render(<LiveStanding wallet={B2_VERIFIED.address as string} />);
    await waitFor(() => expect(screen.getByTestId("trust-bureau-score")).toBeTruthy());
    expect(screen.queryByTestId("standing-freelancer-badge")).toBeNull();
  });
});