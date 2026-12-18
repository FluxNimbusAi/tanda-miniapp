// @vitest-environment jsdom
// IHITL Home Tab Restructure (2026-12-17) — ONE canonical Home contract.
// Root "/" mounts the 2-Crown Top Row (TandaBill Escrow + TandaSave Reserves)
// above the ethical TandaHBS hook + live 6-chain scanner, with PillarStrip and
// the old duplicate slogan card unmounted and sign-in kept AT INTENT.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const H = vi.hoisted(() => ({
  push: vi.fn(),
  walletAuth: vi.fn(async () => {}),
  browserWalletAuth: vi.fn(async () => {}),
  assign: vi.fn(),
  cap: "plain" as string,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: H.push }),
  usePathname: () => "/",
  redirect: vi.fn(),
  permanentRedirect: vi.fn(),
}));

vi.mock("@/auth/wallet", () => ({ walletAuth: H.walletAuth }));
vi.mock("@/auth/wallet/browser", () => ({ browserWalletAuth: H.browserWalletAuth }));
vi.mock("@/lib/capability", () => ({
  probeCapability: () => H.cap as "worldapp" | "eip1193" | "plain",
}));
vi.mock("@/lib/worldAppLaunch", () => ({
  buildWorldAppLaunch: (path: string) => ({
    universal: `https://world.org/mini-app?app_id=app_test&path=${encodeURIComponent(path)}`,
    scheme: `worldapp://mini-app?app_id=app_test&path=${encodeURIComponent(path)}`,
  }),
}));

import { HomeHero } from "@/components/Home/Hero";

beforeEach(() => {
  H.push.mockClear();
  H.walletAuth.mockClear();
  H.browserWalletAuth.mockClear();
  H.assign.mockClear();
  H.cap = "plain";
});

afterEach(cleanup);

describe("canonical Home 2-Crown Top Row & Ethical Hook [IHITL]", () => {
  it("renders Chapter 01 tappable Instrument Boxes, single Rose CTA, quiet TandaSave card, and borderless proof line", () => {
    render(<HomeHero signedIn liveBillHref="/bills/0xabc" />);

    const escrowCard = screen.getByTestId("crown-card-escrow");
    const saveCard = screen.getByTestId("crown-card-save");
    expect(escrowCard).toBeInTheDocument();
    expect(saveCard).toBeInTheDocument();
    expect(escrowCard.getAttribute("style") ?? "").toMatch(/#FF3B9A/i);
    expect(saveCard.getAttribute("style") ?? "").toMatch(/#38BDF8/i);

    const escrowLink = screen.getByTestId("empty-cta-create");
    expect(escrowLink.tagName).toBe("A");
    expect(escrowLink.getAttribute("href")).toBe("/create");
    expect(escrowLink.className).toContain("tb-instrument-card");
    expect(escrowLink.className).toContain("min-h-[48px]");
    expect(escrowLink).toHaveTextContent("Start Split →");
    expect(escrowLink.querySelector("[data-cta]")).not.toBeNull();
    expect(screen.getByTestId("hero-escrow-metric")).toHaveTextContent("$0 Fee · Multi-Seat Split");

    const saveLink = screen.getByTestId("crown-cta-save");
    expect(saveLink.tagName).toBe("A");
    expect(saveLink.getAttribute("href")).toBe("/save");
    expect(saveLink.className).toContain("tb-instrument-card");
    expect(saveLink.className).toContain("min-h-[48px]");
    expect(saveLink).not.toHaveAttribute("data-cta");
    expect(saveLink.querySelector("[data-cta]")).toBeNull();
    expect(saveLink).toHaveTextContent("Open Vaults →");
    expect(screen.getByTestId("hero-save-metric")).toHaveTextContent("Live Morpho APY · Syncing");
    expect(screen.getByTestId("hero-save-utc-stamp")).toHaveTextContent("Variable APY · syncing live UTC");

    const proofStrip = screen.getByTestId("hero-proof-strip");
    expect(proofStrip.tagName).toBe("P");
    expect(proofStrip).toHaveTextContent("$0 Protocol Fee");

    const heroText = screen.getByTestId("home-hero").textContent ?? "";
    expect(heroText).toContain("TandaBill · Multi-Sig Escrow");
    expect(heroText).toContain("TandaSave · Vault Yield");
    expect(heroText).not.toMatch(/Split the tab without the awkward/i);
    expect(heroText).not.toMatch(/Connect wallet/i);
    expect(screen.queryByTestId("empty-cta-explain")).toBeNull();
    expect(screen.queryByTestId("wallet-connect")).toBeNull();
  });

  it("populates live hero Morpho rate and UTC stamp from /api/morpho-save SSOT", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          asOfUtc: "2026-12-18T14:35:00.000Z",
          vaults: [
            { assetSymbol: "USDC", openApy: 6.73, apy: 6.73 },
            { assetSymbol: "WLD", openApy: 1.43, apy: 1.43 },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      render(<HomeHero signedIn liveBillHref="/bills/0xabc" />);
      await vi.waitFor(() => {
        expect(screen.getByTestId("hero-save-metric")).toHaveTextContent("6.73% USDC · 1.43% WLD APY");
        expect(screen.getByTestId("hero-save-utc-stamp")).toHaveTextContent("Variable APY · as of 14:35 UTC");
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("signed-in TandaBill Escrow CTA navigates straight to /create", () => {
    render(<HomeHero signedIn liveBillHref="/proofs" />);
    fireEvent.click(screen.getByTestId("empty-cta-create"));
    expect(H.push).toHaveBeenCalledWith("/create");
    expect(H.walletAuth).not.toHaveBeenCalled();
  });

  it("signed-out TandaBill Escrow CTA prompts clean sign-in AT INTENT across capability legs", async () => {
    H.cap = "worldapp";
    render(<HomeHero signedIn={false} liveBillHref="/proofs" />);
    fireEvent.click(screen.getByTestId("empty-cta-create"));
    await vi.waitFor(() =>
      expect(H.walletAuth).toHaveBeenCalledWith({ redirectTo: "/create" }),
    );

    cleanup();
    H.cap = "eip1193";
    render(<HomeHero signedIn={false} liveBillHref="/proofs" />);
    fireEvent.click(screen.getByTestId("empty-cta-create"));
    await vi.waitFor(() =>
      expect(H.browserWalletAuth).toHaveBeenCalledWith({ redirectTo: "/create" }),
    );

    cleanup();
    H.cap = "plain";
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign: H.assign, search: "", href: "http://localhost/" },
    });
    render(<HomeHero signedIn={false} liveBillHref="/proofs" />);
    fireEvent.click(screen.getByTestId("empty-cta-create"));
    await vi.waitFor(() =>
      expect(H.assign).toHaveBeenCalledWith(
        "https://world.org/mini-app?app_id=app_test&path=%2Fcreate",
      ),
    );
  });

  it("unmounts PillarStrip from Home and pairs ethical TandaHBS hook + plain-text independence note in WalletTrustShowcase", () => {
    const pageSrc = readFileSync(resolve(process.cwd(), "src/app/page.tsx"), "utf8");
    expect(pageSrc).not.toContain("<PillarStrip");
    expect(pageSrc).toContain("<HomeHero signedIn={!!session} liveBillHref={liveBillHref} />");

    const showcaseSrc = readFileSync(
      resolve(process.cwd(), "src/components/WalletTrustShowcase/index.tsx"),
      "utf8",
    );
    expect(showcaseSrc).toContain("How do you know which wallets to trust?");
    expect(showcaseSrc).toContain("verified humans (PoH) and active contributors (PoC)");
    expect(showcaseSrc).toContain(
      "Not sponsored by or affiliated with World (world.org) or Tools for Humanity.",
    );
    expect(showcaseSrc).not.toMatch(/href=["'][^"']*world\.org/i);
    const hookIdx = showcaseSrc.indexOf('data-testid="showcase-ethical-hook"');
    const noteIdx = showcaseSrc.indexOf('data-testid="showcase-independence-note"');
    expect(hookIdx).toBeGreaterThan(-1);
    expect(noteIdx).toBeGreaterThan(hookIdx);
    const hookSlice = showcaseSrc.slice(hookIdx, hookIdx + 900);
    expect(hookSlice).not.toMatch(/\$TANDA\b/);
  });
});
