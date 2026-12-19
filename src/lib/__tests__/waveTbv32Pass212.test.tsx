// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const SESSION_WALLET = "0xF76b2c6eA85C30ef3562b471A1E33C8d57786D5F";
const QUARANTINED_ADDR = "0x098B716B8Aaf21512996dC57EB0615e2383E2f96";
const CANARY_BILL = "0x7bA9a0e4D5F3BeF62B656904DF7d51fa1e21dd49";
const BANNED_DASH_RE = /[\u2013\u2014]|\s-\s|--/;

let mockSession: {
  status: "authenticated" | "unauthenticated";
  data: { user: { walletAddress?: string; username?: string } } | null;
} = {
  status: "unauthenticated",
  data: null,
};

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

vi.mock("next-auth/react", () => ({
  useSession: () => mockSession,
  SessionContext: React.createContext(null),
}));

vi.mock("@/components/TxLane", () => ({
  sendOps: vi.fn(async () => ({ ok: false, reason: "cancelled", detail: "test" })),
}));

vi.mock("@/lib/useUserOpStatus", () => ({
  useUserOpStatus: () => ({
    snapshot: { stage: "idle", terminal: true, billAddress: null },
    track: vi.fn(),
    retry: vi.fn(),
    reset: vi.fn(),
  }),
}));

vi.mock("@/lib/morphoSaveWrite", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/morphoSaveWrite")>();
  return {
    ...actual,
    readSaveVaultPositions: vi.fn(async () => ({ ok: false })),
  };
});

import { V3HomeView } from "@/components/Home/V3HomeView";
import { V3SplitComposer } from "@/components/CreateBillForm/V3SplitComposer";
import { V3SaveInstrument } from "@/components/ReserveDesk/V3SaveInstrument";
import { V3LearnCatchAll } from "@/components/LearnHub/V3LearnCatchAll";
import { GuestTableInviteCard } from "@/components/split/GuestTableInviteCard";
import { qrSvg } from "@/lib/qrSvg";
import {
  computeSnapSettleQuote,
  formatEqualSplitSummary,
} from "@/lib/split/snapSettleMath";
import { writeSelfStandingSwr } from "@/lib/selfStandingSwr";

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  mockSession = { status: "unauthenticated", data: null };
});

describe("TBv3.2_Pass2.12 Consumer Tactility, Home Self-Score Sync & DeFi Proof", () => {
  it("falls back to authenticated auth() session address as requester when query param is omitted in /api/hbs-standing", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/api/hbs-standing/route.ts"),
      "utf8",
    );
    expect(src).toContain("const verifiedSessionWallet = await resolveVerifiedSessionWallet(req);");
    expect(src).toContain("verifiedSessionWallet && ADDR_RE.test(verifiedSessionWallet)");
    expect(src).toContain("verifiedSessionWallet.toLowerCase()");
  });

  it("hydrates Home connected session 0x wallet at 72/100 via useSession + shared sessionStorage SWR without 50/100 flash and renders 2-word 8-axis radar labels", async () => {
    const selfPayload = {
      address: SESSION_WALLET,
      verified: true,
      trustScore100: 72,
      band: { id: "B1", label: "Starter" },
      trustScore: { score100: 72, ci90Halfwidth: 5.3 },
      twoPartScore: {
        part1WalletUsage: {
          subcategories: [{ score100: 72 }, { score100: 72 }, { score100: 72 }, { score100: 72 }],
        },
        part2TandaBillUsage: {
          subcategories: [{ score100: 72 }, { score100: 72 }, { score100: 72 }, { score100: 72 }],
        },
      },
      multichainScan: { networks: [{ chainId: 480, active: true }] },
    };
    writeSelfStandingSwr(SESSION_WALLET, selfPayload);
    mockSession = { status: "authenticated", data: { user: { walletAddress: SESSION_WALLET } } };

    const fetchMock = vi.fn(async (url: unknown) => {
      const s = String(url);
      if (s.includes("/api/morpho-save")) {
        return new Response(
          JSON.stringify({ vaults: [{ assetSymbol: "USDC", openApy: 7.36 }, { assetSymbol: "WLD", openApy: 1.42 }] }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify(selfPayload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <V3HomeView
        signedIn={false}
        username={null}
        walletAddress={null}
        initialScan={null}
      />,
    );

    expect(screen.getByTestId("home-crown-score")).toHaveTextContent("72");
    expect(screen.getByTestId("home-crown-verdict")).toHaveTextContent("Floor 66.7");

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          (c) =>
            String(c[0]).includes(`/api/hbs-standing?address=${encodeURIComponent(SESSION_WALLET)}`) &&
            String(c[0]).includes(`requester=${encodeURIComponent(SESSION_WALLET)}`),
        ),
      ).toBe(true);
    });

    fireEvent.click(screen.getByTestId("home-inspect-signals-btn"));
    const sheet = screen.getByTestId("home-signals-sheet");
    for (const label of [
      "Wallet Age",
      "Tx Cadence",
      "Chain Diversity",
      "Address Hygiene",
      "Escrow Record",
      "Peer Circle",
      "Self-Rescue",
      "Reserve Habit",
    ]) {
      expect(sheet.textContent ?? "").toContain(label);
    }
    expect(sheet.textContent ?? "").not.toMatch(BANNED_DASH_RE);
  });

  it("clears stale 0/100 Restricted standing and shows inline feedback on malformed and 404 @username Home scans", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const s = String(url);
        if (s.includes("/api/morpho-save")) {
          return new Response(JSON.stringify({ vaults: [] }), { status: 200 });
        }
        if (s.toLowerCase().includes(QUARANTINED_ADDR.toLowerCase())) {
          return new Response(
            JSON.stringify({
              address: QUARANTINED_ADDR,
              quarantined: true,
              registryVeto: true,
              trustScore100: 0,
              trustScore: { score100: 0, ci90Halfwidth: 0 },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ error: "No World @username matches @ghostuser999", code: "username_not_found" }),
          { status: 404, headers: { "content-type": "application/json" } },
        );
      }),
    );

    render(
      <V3HomeView
        signedIn={false}
        username={null}
        walletAddress={null}
        initialScan={QUARANTINED_ADDR}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("home-crown-verdict")).toHaveTextContent("Restricted 0/100");
    });

    const input = screen.getByPlaceholderText("Scan @username, .eth, or 0x...");
    fireEvent.change(input, { target: { value: "0x1234" } });
    fireEvent.click(screen.getByTestId("home-scan-submit"));

    expect(screen.getByTestId("home-scan-feedback")).toHaveTextContent(
      "Enter a valid World @username, .eth name, or 42-character 0x address.",
    );
    expect(screen.getByTestId("home-crown-verdict").textContent ?? "").not.toContain("Restricted 0/100");
    expect(screen.getByTestId("home-crown-score")).toHaveTextContent("--");

    fireEvent.change(input, { target: { value: "@ghostuser999" } });
    fireEvent.click(screen.getByTestId("home-scan-submit"));

    await waitFor(() => {
      expect(screen.getByTestId("home-scan-feedback")).toHaveTextContent("@ghostuser999 not found");
    });
    expect(screen.getByTestId("home-crown-verdict").textContent ?? "").not.toContain("Restricted 0/100");
  });

  it("renders scannable QR SVG (v6 for 120-byte claim URLs), 2-dec uneven 3-way display, and exact Permit2 proof subline", () => {
    const claimUrl = `https://app.tandabill.world/bills/${CANARY_BILL}?openTable=1&seats=3&amount=100.00&token=WLD`;
    const encoded = qrSvg(claimUrl, { modulePx: 3 });
    expect(encoded.version).toBe(6);
    expect(encoded.d.length).toBeGreaterThan(200);

    const quote = computeSnapSettleQuote(
      ["Seat 1", "Seat 2", "Seat 3"],
      [{ id: "eq", label: "Total", amountAtomic: BigInt(100_000000), claimedBySeatIds: [] }],
      BigInt(0),
    );
    const summary = formatEqualSplitSummary(quote, 6, "USDC");
    expect(summary.primary).toBe("$33.34 / $33.33 each · 3 seats");
    expect(summary.permit2Subline).toBe(
      "Exact Permit2 caps: 33.333334 + 33.333333 + 33.333333 = 100.000000 USDC · 0-unit drift",
    );

    render(
      <GuestTableInviteCard
        seatCount={3}
        amountStr="100"
        tokenSymbol="USDC"
        tokenDecimals={6}
        inviteUrl={claimUrl}
      />,
    );
    expect(screen.getByTestId("guest-table-invite-qr")).toBeInTheDocument();
    expect(screen.getByTestId("guest-table-seat-seat-1")).toHaveTextContent("$33.34 USDC");
    expect(screen.getByTestId("guest-table-seat-seat-2")).toHaveTextContent("$33.33 USDC");
    expect(screen.getByTestId("guest-table-seat-seat-3")).toHaveTextContent("$33.33 USDC");
    expect(screen.getByTestId("guest-table-permit2-subline")).toHaveTextContent(
      "Exact Permit2 caps: 33.333334 + 33.333333 + 33.333333 = 100.000000 USDC · 0-unit drift",
    );
  });

  it("includes For the Table shared input in Itemized + Tip sheet and TandaRouter Worldscan link on /create", () => {
    render(<V3SplitComposer />);
    const routerLink = screen.getByTestId("create-router-worldscan-link");
    expect(routerLink).toHaveAttribute(
      "href",
      "https://worldscan.org/address/0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6#code",
    );
    expect(routerLink).toHaveTextContent("0x720f...a0b6");

    fireEvent.change(screen.getByTestId("create-amount"), { target: { value: "100" } });
    fireEvent.click(screen.getByTestId("create-open-table-toggle"));
    expect(screen.getByTestId("create-per-seat-preview")).toHaveTextContent(
      "$33.34 / $33.33 each · 3 seats",
    );
    expect(screen.getByTestId("create-permit2-subline")).toHaveTextContent(
      "Exact Permit2 caps: 33.333334 + 33.333333 + 33.333333 = 100.000000 USDC · 0-unit drift",
    );

    fireEvent.click(screen.getByTestId("create-style-itemized"));
    const sharedInput = screen.getByTestId("create-item-for-table");
    const totalBefore = screen.getByTestId("create-itemized-total").textContent;
    fireEvent.change(sharedInput, { target: { value: "20.00" } });
    const totalAfter = screen.getByTestId("create-itemized-total").textContent;
    expect(totalAfter).not.toBe(totalBefore);
    // 24 + 36 + 20 = 80 subtotal; + 20% tip (16) + 5.40 tax = 101.40
    expect(totalAfter).toContain("$101.40 USDC");
  });

  it("exposes verified Morpho Re7 USDC and WLD Worldscan links in /save execution sheet and scrubs PAUSED_NO_GO on /learn", () => {
    render(<V3SaveInstrument />);
    fireEvent.click(screen.getByTestId("save-deposit-btn"));
    expect(screen.getByTestId("save-sheet-usdc-vault-link")).toHaveAttribute(
      "href",
      "https://worldscan.org/address/0xb1E80387EbE53Ff75a89736097D34dC8D9E9045B#code",
    );
    expect(screen.getByTestId("save-sheet-wld-vault-link")).toHaveAttribute(
      "href",
      "https://worldscan.org/address/0x348831b46876d3dF2Db98BdEc5E3B4083329Ab9f#code",
    );
    cleanup();

    render(<V3LearnCatchAll faqUrl="https://tandabill.world/trust/#faq" />);
    fireEvent.click(screen.getByTestId("learn-mode-tanda"));
    const tandaCard = screen.getByTestId("learn-tanda-card");
    expect(tandaCard.textContent ?? "").not.toContain("PAUSED_NO_GO");
    expect(tandaCard.textContent ?? "").toContain(
      "unlaunched and held under human review, $0 transferable token today",
    );
    fireEvent.click(screen.getByTestId("learn-mode-faq"));
    expect(screen.getByTestId("learn-faq-card").textContent ?? "").toContain(
      "5-minute (300s) exact-share Permit2 authorization",
    );
  });

  it("renders quiet Privacy · Terms · Support legal row on /profile without <footer> element", () => {
    const profileSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(protected)/profile/page.tsx"),
      "utf8",
    );
    expect(profileSrc).toContain('data-testid="profile-legal-row"');
    expect(profileSrc).toContain('href="/privacy"');
    expect(profileSrc).toContain('href="/terms"');
    expect(profileSrc).toContain('href="https://tandabill.world/support"');
    expect(profileSrc).not.toContain("<footer");
    expect(profileSrc).not.toContain("PAUSED_NO_GO");
  });
});
