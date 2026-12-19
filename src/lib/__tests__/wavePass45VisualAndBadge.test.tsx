// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const VITALIK_ADDR = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const QUARANTINED_ADDR = "0x098B716B8Aaf21512996dC57EB0615e2383E2f96";
const BANNED_DASH_RE = /[\u2013\u2014]|\s-\s|--/;

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { LiveStanding } from "@/app/trust/[wallet]/LiveStanding";
import { SettlementTimeline } from "@/components/SettlementTimeline";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function buildVitalikPayload() {
  return {
    schema: "tandahbs/standing-v2",
    address: VITALIK_ADDR,
    worldUsername: null,
    worldHandle: null,
    verified: true,
    founderExcluded: false,
    quarantined: false,
    registryVeto: false,
    bandId: "B1",
    bandLabel: "Baseline",
    trustScore100: 64,
    band: { id: "B1", label: "Baseline", humanCapUsdc: 50, guestCapUsdc: 25 },
    trustScore: {
      score100: 64,
      rawScore100: 64,
      assurance01: 0.87,
      ci90Halfwidth: 4.3,
      classification: "established_usage",
      classificationLabel: "Established Public Wallet",
    },
    twoPartScore: {
      part1WalletUsage: {
        score100: 64,
        label: "Part I",
        subcategories: [
          { key: "longevity", label: "Age", score100: 90, evidence: "Long history" },
          { key: "cadence", label: "Cadence", score100: 82, evidence: "Regular" },
          { key: "diversity", label: "Diversity", score100: 84, evidence: "Multi-chain" },
          { key: "hygiene", label: "Hygiene", score100: 55, evidence: "Public address" },
        ],
      },
      part2TandaBillUsage: {
        score100: 50,
        status: "inactive",
        label: "Part II",
        subcategories: [
          { key: "escrow", label: "Escrow", score100: 50, evidence: "Baseline" },
          { key: "counterparties", label: "Peers", score100: 50, evidence: "Baseline" },
          { key: "rescue", label: "Rescue", score100: 50, evidence: "Baseline" },
          { key: "save", label: "Save", score100: 50, evidence: "Baseline" },
        ],
      },
      compositeScore100: 64,
    },
    internalRewards: {
      internalBand: "B1",
      riverStatus: "building_b1",
      participantMultipliers: {
        verifiedHuman: 1.0,
        guestBistander: 0.5,
        hbaSponsored: 0.25,
        standaloneBot: 0,
      },
    },
    multichainScan: {
      chainsScanned: 6,
      chainsReachable: 6,
      chainsActive: 5,
      totalVerifiedTxs: 1200,
      networks: [
        { chainId: 1, key: "ethereum", name: "Ethereum", pohRoot: false, reachable: true, active: true, txCount: 1000, txTier: "Active", eip7702Delegated: false },
        { chainId: 480, key: "world", name: "World Chain", pohRoot: true, reachable: true, active: true, txCount: 200, txTier: "Active", eip7702Delegated: false },
      ],
    },
  };
}

function buildQuarantinedPayload() {
  return {
    schema: "tandahbs/standing-v2",
    address: QUARANTINED_ADDR,
    worldUsername: null,
    worldHandle: null,
    verified: false,
    founderExcluded: false,
    quarantined: true,
    registryVeto: true,
    bandId: "B1",
    bandLabel: "Baseline",
    trustScore100: 0,
    band: { id: "B1", label: "Blocked", humanCapUsdc: 0, guestCapUsdc: 0 },
    trustScore: {
      score100: 0,
      rawScore100: 0,
      assurance01: 0.99,
      ci90Halfwidth: 0,
      classification: "risky_caution",
      classificationLabel: "Blocked ($0 Cap) · Quarantined",
    },
    twoPartScore: {
      part1WalletUsage: {
        score100: 0,
        label: "Part I",
        subcategories: [
          { key: "longevity", label: "Age", score100: 0, evidence: "Veto" },
          { key: "cadence", label: "Cadence", score100: 0, evidence: "Veto" },
          { key: "diversity", label: "Diversity", score100: 0, evidence: "Veto" },
          { key: "hygiene", label: "Hygiene", score100: 0, evidence: "Veto" },
        ],
      },
      part2TandaBillUsage: {
        score100: 0,
        status: "quarantined",
        label: "Part II",
        subcategories: [
          { key: "escrow", label: "Escrow", score100: 0, evidence: "Veto" },
          { key: "counterparties", label: "Peers", score100: 0, evidence: "Veto" },
          { key: "rescue", label: "Rescue", score100: 0, evidence: "Veto" },
          { key: "save", label: "Save", score100: 0, evidence: "Veto" },
        ],
      },
      compositeScore100: 0,
    },
    internalRewards: {
      internalBand: "B1",
      riverStatus: "quarantined",
      participantMultipliers: {
        verifiedHuman: 0,
        guestBistander: 0,
        hbaSponsored: 0,
        standaloneBot: 0,
      },
    },
    multichainScan: {
      chainsScanned: 6,
      chainsReachable: 6,
      chainsActive: 1,
      totalVerifiedTxs: 4,
      networks: [
        { chainId: 1, key: "ethereum", name: "Ethereum", pohRoot: false, reachable: true, active: true, txCount: 4, txTier: "Low", eip7702Delegated: false },
      ],
    },
  };
}

describe("Gauntlet Pass #45 Visual, Graph & Portable Badge fixes", () => {
  it("prevents Flexbox vertical crush/clipping on /trust/[wallet] trust-bureau-subject", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/app/trust/[wallet]/page.tsx"),
      "utf8",
    );
    const passSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/trust/[wallet]/V3TrustShieldPass.tsx"),
      "utf8",
    );
    expect(src).toContain('data-testid="trust-bureau-subject"');
    expect(src).toContain("shrink-0 max-w-full break-all");
    expect(src).not.toContain('className="max-w-full overflow-hidden rounded-lg');
    expect(src).toContain("<AppTabShell");
    expect(passSrc).toContain("<InstrumentCard");
  });

  it("renders 380x88 /api/badge/[wallet] img plus Markdown & HTML embed controls on /trust/:address", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify(buildVitalikPayload()), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    render(<LiveStanding wallet={VITALIK_ADDR} />);
    const img = await screen.findByTestId("standing-portable-badge-img");
    expect(img).toHaveAttribute("src", `/api/badge/${encodeURIComponent(VITALIK_ADDR)}`);
    expect(img).toHaveAttribute("width", "380");
    expect(img).toHaveAttribute("height", "88");
    expect(screen.getByTestId("standing-inline-badge-svg")).toBeInTheDocument();
    expect(screen.getByTestId("standing-portable-badge-copy")).toBeInTheDocument();
    expect(screen.getByTestId("standing-portable-badge-copy-html")).toHaveTextContent(
      "Copy HTML Embed",
    );
    const embeds = screen.getByTestId("standing-portable-badge-embeds");
    expect(embeds.textContent).toContain(`[![TandaHBS Standing](https://app.tandabill.world/api/badge/${encodeURIComponent(VITALIK_ADDR)})]`);
    expect(embeds.textContent).toContain(`<img src="https://app.tandabill.world/api/badge/${encodeURIComponent(VITALIK_ADDR)}" width="380" height="88"`);
  });

  it("mirrors Verified Floor 59.7/100, Score dial, permanently expanded panels, < 6144B inline SVG, and 380x88 badge img/embeds on Home", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify(buildVitalikPayload()), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    const { container } = render(
      <WalletTrustShowcase compactOnHome signedIn={false} walletAddress={null} scanTarget={VITALIK_ADDR} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("showcase-assurance-pill")).toHaveTextContent(
        "Assurance 87% · Verified Floor 59.7/100",
      );
    });
    expect(screen.getByTestId("showcase-score-dial")).toBeInTheDocument();
    expect(screen.getByTestId("dossier-panel-graphic")).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("dossier-panel-chains")).not.toHaveAttribute("hidden");
    expect(screen.getAllByTestId("showcase-independent-score")).toHaveLength(1);

    const svgBytes = Array.from(container.querySelectorAll("svg")).reduce(
      (sum, el) => sum + el.outerHTML.length,
      0,
    );
    expect(svgBytes).toBeLessThan(6144);

    fireEvent.click(screen.getByTestId("dossier-tab-badge"));
    const badgeImg = screen.getByTestId("showcase-portable-badge-img");
    expect(badgeImg).toHaveAttribute("src", `/api/badge/${encodeURIComponent(VITALIK_ADDR)}`);
    expect(badgeImg).toHaveAttribute("width", "380");
    expect(badgeImg).toHaveAttribute("height", "88");
    expect(screen.getByTestId("showcase-portable-badge-copy")).toBeInTheDocument();
    expect(screen.getByTestId("showcase-portable-badge-copy-html")).toHaveTextContent(
      "Copy HTML Embed",
    );
    const embeds = screen.getByTestId("showcase-portable-badge-embeds");
    expect(embeds.textContent).toContain("Markdown");
    expect(embeds.textContent).toContain("HTML");
  });

  it("strips Band B1 prefix everywhere for quarantined Score-0 0x098B...2f96 on Home and /trust/:address", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify(buildQuarantinedPayload()), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    render(
      <WalletTrustShowcase compactOnHome signedIn={false} walletAddress={null} scanTarget={QUARANTINED_ADDR} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("showcase-internal-rewards")).toBeInTheDocument();
    });
    expect(screen.getByTestId("showcase-internal-rewards").textContent).toContain(
      "Blocked ($0 Cap) · Quarantined",
    );
    expect(screen.getByTestId("showcase-internal-rewards").textContent).not.toContain("Band B1");
    expect(screen.queryByTestId("showcase-assurance-pill")).toBeNull();

    cleanup();

    render(<LiveStanding wallet={QUARANTINED_ADDR} />);
    const panel = await screen.findByTestId("standing-portable-badge-panel");
    expect(panel.textContent).toContain("Blocked ($0 Cap) · Quarantined");
    expect(document.body.textContent).not.toContain("Band B1 · Blocked ($0 Cap)");
    expect(document.body.textContent).not.toContain("$TANDA Recognition · Band B1:");
  });

  it("deduplicates signed-out /bills/:id Lifecycle step 4 text in SettlementTimeline", async () => {
    const billAddr = "0x1111111111111111111111111111111111111111";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.includes("/api/settlements")) {
          return new Response(
            JSON.stringify({
              events: [
                { event: "EscrowFunded", block: 1 },
                { event: "SeatConfirmed", block: 2, seat_id: 0 },
                { event: "SettlementExecuted", block: 3 },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            bill: billAddr,
            active_seats: 2,
            settled: false,
            refunded: false,
          }),
          { status: 200 },
        );
      }),
    );

    render(<SettlementTimeline bill={billAddr} />);
    const cta = await screen.findByTestId("timeline-cta-note");
    expect(cta).toHaveTextContent(
      "Seated participants pull-claim payouts on-chain: the settlement event is your receipt.",
    );
    expect(cta.textContent).not.toContain("Seated participants claim payouts:");
    expect(cta.textContent).not.toMatch(BANNED_DASH_RE);
  });
});
