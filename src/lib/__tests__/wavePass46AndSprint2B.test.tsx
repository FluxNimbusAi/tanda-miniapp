// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const VITALIK_ADDR = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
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
  useSearchParams: () => new URLSearchParams("openTable=1&seats=3&amount=30"),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, status: "unauthenticated" }),
  signIn: vi.fn(),
}));

import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { TryDinnerTableHero } from "@/components/try/TryDinnerTableHero";
import { CreateBillForm } from "@/components/CreateBillForm";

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
    freshnessWatermark: {
      asOfIso: "2026-12-19T06:00:00.000Z",
      worldChainHeadBlock: 39160999,
      maxReorgDepthBlocks: 64,
      degradedUpstream: [],
    },
    twoPartScore: {
      part1WalletUsage: { score100: 64, label: "Part I", subcategories: [] },
      part2TandaBillUsage: { score100: 50, status: "inactive", label: "Part II", subcategories: [] },
    },
  };
}

describe("Wave Pass 46 Polish & Sprint 2B", () => {
  it("mirrors compact UTC ISO asOf timestamp on Home, preserves Updated HH:MM, and loads 380x88 badge eagerly", async () => {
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
    const asOf = await screen.findByTestId("showcase-asof-stamp");
    expect(asOf).toHaveTextContent("Live standing as of 2026-12-19T06:00:00.000Z");
    expect(asOf).toHaveTextContent("World Chain #39160999");
    expect(screen.getByTestId("showcase-updated-stamp").textContent).toMatch(/^Updated \d{2}:\d{2}$/);

    const svgBytes = Array.from(container.querySelectorAll("svg")).reduce(
      (sum, el) => sum + el.outerHTML.length,
      0,
    );
    expect(svgBytes).toBeLessThan(6144);

    fireEvent.click(screen.getByTestId("dossier-tab-badge"));
    const badgeImg = screen.getByTestId("showcase-portable-badge-img");
    expect(badgeImg).toHaveAttribute("loading", "eager");
    expect(badgeImg).toHaveAttribute("fetchpriority", "low");
  });

  it("renders TryDinnerTableHero with Obsidian tokens, TandaNomics v3.1, zero banned copy, and interactive practice callback", () => {
    const onPractice = vi.fn();
    const { container } = render(
      <TryDinnerTableHero isAgentPersona={false} onStartSafePractice={onPractice} />,
    );
    const hero = screen.getByTestId("try-dinner-table-hero");
    expect(hero).toBeInTheDocument();
    expect(container.querySelectorAll("svg")).toHaveLength(0);

    fireEvent.click(screen.getByTestId("try-safe-practice-cta"));
    expect(onPractice).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("try-glass-box-toggle"));
    const glass = screen.getByTestId("try-glass-box-panel");
    expect(glass).toHaveTextContent("60% Build & Kaizen, 15% Diverse Escrow, and 25% Active Stewardship");
    expect(glass).toHaveTextContent("unlaunched and held under human review, $0 transferable token today");
    expect(glass).toHaveTextContent("5-minute (300s) exact-share Permit2 authorization");
    expect(hero.textContent ?? "").not.toContain("PAUSED_NO_GO");

    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/try/TryDinnerTableHero.tsx"),
      "utf8",
    );
    expect(src).not.toContain("text-white");
    expect(src).not.toContain("bg-emerald-500");
    expect(src).not.toContain("bg-zinc-900");
    expect(src).not.toMatch(/65%\s+concave/i);
    expect(src).not.toMatch(/wa\.me|whatsapp|cash\s*app|\$cashtag/i);
    expect(hero.textContent ?? "").not.toMatch(BANNED_DASH_RE);
  });

  it("renders GuestTableInviteCard inside CreateBillForm Open Table mode with exact snapSettleMath seat bounds", async () => {
    const recorded: string[] = [];
    const writeText = vi.fn(async (text: string) => {
      recorded.push(text);
    });
    Object.assign(navigator, { clipboard: { writeText } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ bills: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    render(<CreateBillForm />);
    fireEvent.click(screen.getByTestId("create-open-table-toggle"));
    fireEvent.click(screen.getByTestId("create-open-table-seats-3"));
    fireEvent.change(screen.getByTestId("create-amount"), { target: { value: "30" } });
    const card = await screen.findByTestId("guest-table-invite-card");
    expect(card).toBeInTheDocument();
    expect(screen.getByTestId("guest-table-sum-verified")).toHaveTextContent(
      "Sum invariant verified · $0.00 fee",
    );
    expect(screen.getByTestId("guest-table-seat-seat-1")).toHaveTextContent("$10.00 USDC");
    expect(screen.getByTestId("guest-table-seat-seat-2")).toHaveTextContent("$10.00 USDC");
    expect(screen.getByTestId("guest-table-seat-seat-3")).toHaveTextContent("$10.00 USDC");

    fireEvent.click(screen.getByTestId("guest-table-mode-itemized"));
    await waitFor(() => {
      expect(screen.getByTestId("guest-table-mode-itemized")).toHaveAttribute("aria-pressed", "true");
    });

    fireEvent.click(screen.getByTestId("guest-table-invite-copy"));
    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = recorded[0] ?? "";
    expect(copied).toContain("https://app.tandabill.world/create?openTable=1");
    expect(copied).not.toMatch(/wa\.me|whatsapp|cash\s*app|\$cashtag/i);
    expect(card.textContent ?? "").not.toMatch(BANNED_DASH_RE);
  });
});
