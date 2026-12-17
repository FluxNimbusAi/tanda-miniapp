// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import type { NextRequest } from "next/server";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/trust/@builder",
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    data: {
      user: {
        name: "builder",
        email: "0x2cf606f6ca5a5159816ac3c55eed64c672e54a1b",
      },
    },
    status: "authenticated",
  }),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInstalled: () => false,
    commandsAsync: {},
  },
}));

import { evaluateMultichainAndTwoPart } from "@/lib/multichainTrustEngine";
import { GET as getHbsStanding } from "@/app/api/hbs-standing/route";
import { resetStandingQuotaForTests } from "@/lib/standingQuota";
import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { LiveStanding } from "@/app/trust/[wallet]/LiveStanding";
import { HbsTrustCard } from "@/components/HbsTrustCard";

function makeReq(params: string, headersInit?: Record<string, string>): NextRequest {
  return {
    nextUrl: { searchParams: new URLSearchParams(params) },
    headers: new Headers(headersInit),
  } as unknown as NextRequest;
}

function mockHealthyRpcResponses() {
  return vi.fn(async (input: unknown) => {
    const s = String(input);
    if (s.includes("worldchain")) {
      return new Response(
        JSON.stringify([
          { jsonrpc: "2.0", id: 1, result: "0x3c" },
          { jsonrpc: "2.0", id: 2, result: "0x" },
          { jsonrpc: "2.0", id: 3, result: "0xde0b6b3a7640000" },
          { jsonrpc: "2.0", id: 4, result: "0x5f5e100" },
          { jsonrpc: "2.0", id: 5, result: "0xde0b6b3a7640000" },
          { jsonrpc: "2.0", id: 6, result: "0x10" },
          { jsonrpc: "2.0", id: 7, result: "0x24" },
          { jsonrpc: "2.0", id: 12, result: "0x32" },
          { jsonrpc: "2.0", id: 13, result: "0x0" },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(
      JSON.stringify([
        { jsonrpc: "2.0", id: 1, result: "0x80" },
        { jsonrpc: "2.0", id: 2, result: "0x" },
        { jsonrpc: "2.0", id: 3, result: "0xde0b6b3a7640000" },
        { jsonrpc: "2.0", id: 4, result: "0x5f5e100" },
      ]),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  });
}

afterEach(() => {
  cleanup();
  resetStandingQuotaForTests();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Wave V-LUXE Institutional Single-Surface Dossier & Law S0 Parity", () => {
  it("enforces Law S0 (zero Unicode em-dashes and en-dashes) across all 6 target trust files", () => {
    const targetFiles = [
      "src/lib/multichainTrustEngine.ts",
      "src/app/trust/[wallet]/page.tsx",
      "src/app/trust/[wallet]/LiveStanding.tsx",
      "src/components/WalletTrustShowcase/index.tsx",
      "src/components/HbsTrustCard/index.tsx",
      "src/app/api/hbs-standing/route.ts",
    ];
    for (const rel of targetFiles) {
      const content = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(content, `${rel} must contain zero U+2014 em-dashes`).not.toContain("\u2014");
      expect(content, `${rel} must contain zero U+2013 en-dashes`).not.toContain("\u2013");
    }
  });

  it("produces Law S0 hygiene_shield copy (EOA vs Smart Contract) and exact singular/plural 72h refund grammar", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("offline test mode");
      }),
    );

    const eoaSingle = await evaluateMultichainAndTwoPart({
      address: "0x4444444444444444444444444444444444444444",
      verified: true,
      founderExcluded: false,
      bandId: "B2",
      settledBills: 4,
      refundedSelfRescues: 1,
      openBills: 0,
      distinctCounterparties: 4,
      billsTotal: 5,
      worldUsername: "eoa_one",
      chain480Fallback: { txCount: 5, isContract: false },
    });

    const eoaHygiene = eoaSingle.twoPartScore.part1WalletUsage.subcategories.find(
      (s) => s.id === "hygiene_shield",
    );
    expect(eoaHygiene?.detail).toBe(
      "Clean EOA security: zero EIP-7702 delegation overrides, zero burner sweep signals.",
    );
    expect(eoaHygiene?.detail).not.toContain("\u2014");
    expect(eoaHygiene?.detail).not.toContain("\u2013");

    const singleSteward = eoaSingle.twoPartScore.part2TandaBillUsage.subcategories.find(
      (s) => s.id === "escrow_stewardship",
    );
    expect(singleSteward?.detail).toContain(
      "1 clean 72h automatic refund recorded with zero penalty.",
    );

    const singleMercy = eoaSingle.fairnessAudit.activeProtections.find(
      (p) => p.id === "a4_self_rescue_mercy",
    );
    expect(singleMercy?.detail ?? "").toMatch(/1 permissionless\b/);

    const aaPlural = await evaluateMultichainAndTwoPart({
      address: "0x5555555555555555555555555555555555555555",
      verified: true,
      founderExcluded: false,
      bandId: "B2",
      settledBills: 4,
      refundedSelfRescues: 3,
      openBills: 0,
      distinctCounterparties: 4,
      billsTotal: 7,
      worldUsername: "aa_three",
      chain480Fallback: { txCount: 5, isContract: true },
    });

    const aaHygiene = aaPlural.twoPartScore.part1WalletUsage.subcategories.find(
      (s) => s.id === "hygiene_shield",
    );
    expect(aaHygiene?.detail).toMatch(/^Smart Contract \/ AA bytecode verified:/);
    expect(aaHygiene?.detail).not.toContain("\u2014");

    const pluralSteward = aaPlural.twoPartScore.part2TandaBillUsage.subcategories.find(
      (s) => s.id === "escrow_stewardship",
    );
    expect(pluralSteward?.detail).toContain(
      "3 clean 72h automatic refunds recorded with zero penalty.",
    );

    const pluralMercy = aaPlural.fairnessAudit.activeProtections.find(
      (p) => p.id === "a4_self_rescue_mercy",
    );
    expect(pluralMercy?.detail ?? "").toMatch(/3 permissionless\b/);
  });

  it("renders single-surface institutional dossier with 3px precision meters, non-wrapping score clusters, and hairline dividers across all 3 surfaces", async () => {
    vi.stubGlobal("fetch", mockHealthyRpcResponses());
    const routeRes = await getHbsStanding(
      makeReq("address=0x2cf606f6ca5a5159816ac3c55eed64c672e54a1b", {
        "x-forwarded-for": "198.51.100.77",
      }),
    );
    expect(routeRes.status).toBe(200);
    const sampleStanding = await routeRes.json();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify(sampleStanding), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    const assertSurfaceDossier = (
      root: HTMLElement,
      breakdownTestId: string,
      surfaceName: string,
    ) => {
      const breakdown = root.querySelector(`[data-testid="${breakdownTestId}"]`);
      expect(breakdown, `${surfaceName}: missing ${breakdownTestId}`).not.toBeNull();
      const bdClass = breakdown?.getAttribute("class") ?? "";
      expect(bdClass, `${surfaceName}: breakdown must use hairline divider, not rounded box`).not.toContain(
        "rounded-xl border",
      );
      expect(bdClass, `${surfaceName}: breakdown must include border-t`).toContain("border-t");

      const meters = breakdown!.querySelectorAll("progress.hbs-meter");
      expect(meters.length, `${surfaceName}: expected 8 hbs-meter bars inside ${breakdownTestId}`).toBe(8);
      meters.forEach((m, idx) => {
        const cls = m.getAttribute("class") ?? "";
        expect(cls, `${surfaceName} meter #${idx} must use h-[3px]`).toContain("h-[3px]");
        const part = m.getAttribute("data-meter-part");
        expect(["1", "2"], `${surfaceName} meter #${idx} must have data-meter-part 1|2`).toContain(part);
      });

      const clusters = root.querySelectorAll("[data-sub-score-cluster]");
      expect(clusters.length, `${surfaceName}: expected 8 score clusters`).toBe(8);
      clusters.forEach((c, idx) => {
        const cls = c.getAttribute("class") ?? "";
        expect(cls, `${surfaceName} cluster #${idx} must include shrink-0`).toContain("shrink-0");
        expect(cls, `${surfaceName} cluster #${idx} must include whitespace-nowrap`).toContain(
          "whitespace-nowrap",
        );
      });

      const text = root.textContent ?? "";
      expect(text, `${surfaceName} rendered text must contain zero em-dashes`).not.toContain("\u2014");
      expect(text, `${surfaceName} rendered text must contain zero en-dashes`).not.toContain("\u2013");
    };

    // 1. Home WalletTrustShowcase
    const home = render(<WalletTrustShowcase compactOnHome signedIn={false} walletAddress={null} />);
    await waitFor(() => {
      const bd = home.container.querySelector('[data-testid="showcase-deep-breakdown"]');
      expect(bd).not.toBeNull();
      expect(bd!.querySelectorAll("progress.hbs-meter").length).toBe(8);
    });
    const part1Home = home.container.querySelector('[data-testid="showcase-part1"]');
    const part2Home = home.container.querySelector('[data-testid="showcase-part2"]');
    expect(part1Home?.getAttribute("class") ?? "").not.toContain("rounded-xl border");
    expect(part2Home?.getAttribute("class") ?? "").not.toContain("rounded-xl border");
    assertSurfaceDossier(home.container, "showcase-deep-breakdown", "WalletTrustShowcase");
    cleanup();

    // 2. Public /trust/[wallet] LiveStanding
    const standing = render(<LiveStanding wallet="@builder" />);
    await waitFor(() => {
      const bd = standing.container.querySelector('[data-testid="standing-deep-breakdown"]');
      expect(bd).not.toBeNull();
      expect(bd!.querySelectorAll("progress.hbs-meter").length).toBe(8);
    });
    assertSurfaceDossier(standing.container, "standing-deep-breakdown", "LiveStanding");
    cleanup();

    // 3. Profile HbsTrustCard
    const profile = render(
      <HbsTrustCard
        variant="profile"
        verified
        walletAddress={String(sampleStanding.address)}
      />,
    );
    await waitFor(() => {
      const bd = profile.container.querySelector('[data-testid="hbs-twopart-panel"]');
      expect(bd).not.toBeNull();
      expect(bd!.querySelectorAll("progress.hbs-meter").length).toBe(8);
    });
    assertSurfaceDossier(profile.container, "hbs-twopart-panel", "HbsTrustCard");
    cleanup();
  });
});
