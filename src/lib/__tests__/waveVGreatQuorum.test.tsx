// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockRuntime = vi.hoisted(() => ({
  cap: "plain" as "worldapp" | "eip1193" | "plain",
  sessionStatus: "unauthenticated" as "authenticated" | "unauthenticated" | "loading",
  walletAuth: vi.fn(async () => undefined),
  browserWalletAuth: vi.fn(async () => undefined),
  push: vi.fn(),
  assign: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRuntime.push, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/profile",
  useSearchParams: () => new URLSearchParams(),
  redirect: vi.fn(),
  permanentRedirect: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...props
  }: {
    children: React.ReactNode;
    href: string;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next-auth/react", () => ({
  SessionContext: React.createContext({
    status: "unauthenticated",
    data: null,
    update: vi.fn(),
  }),
  useSession: () => ({ status: mockRuntime.sessionStatus, data: null }),
  signIn: vi.fn(async () => undefined),
}));

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInstalled: () => mockRuntime.cap === "worldapp",
    isInWorldApp: () => mockRuntime.cap === "worldapp",
    commandsAsync: {
      walletAuth: () => mockRuntime.walletAuth(),
      sendTransaction: vi.fn(),
    },
    sendHapticFeedback: vi.fn(),
    share: vi.fn(),
  },
}));

vi.mock("@/lib/capability", () => ({
  probeCapability: () => mockRuntime.cap,
}));

vi.mock("@/auth/wallet", () => ({
  walletAuth: mockRuntime.walletAuth,
}));

vi.mock("@/auth/wallet/browser", () => ({
  browserWalletAuth: mockRuntime.browserWalletAuth,
}));

vi.mock("@/components/Verify", () => ({ Verify: () => null }));

vi.mock("@/lib/useUserOpStatus", () => ({
  useUserOpStatus: () => ({
    snapshot: { terminal: true, seq: 0, stage: "idle" },
    isTracking: false,
    stage: "idle",
    track: vi.fn(),
    retry: vi.fn(),
    reset: vi.fn(),
  }),
}));

vi.mock("@/lib/worldAppLaunch", () => ({
  buildWorldAppLaunch: (route: string) => ({
    universal: `https://world.org/mini-app?app_id=app_test&path=${encodeURIComponent(route)}`,
    scheme: `worldapp://mini-app?app_id=app_test&path=${encodeURIComponent(route)}`,
  }),
}));

import { HomeHero } from "@/components/Home/Hero";
import { HomeSnapshotPassport } from "@/components/HomeSnapshotPassport";
import { ReserveDesk } from "@/components/ReserveDesk";
import { CreateBillForm } from "@/components/CreateBillForm";
import Loading from "@/app/loading";
import ProfilePage from "@/app/(protected)/profile/page";

beforeEach(() => {
  mockRuntime.cap = "plain";
  mockRuntime.sessionStatus = "unauthenticated";
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      assign: mockRuntime.assign,
      reload: vi.fn(),
      search: "",
      pathname: "/create",
      href: "http://localhost/create",
    },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Wave V-GREAT Quorum: R1 Rate SSOT, InAppAuthDialog, Instant Shell, #520 & #521", () => {
  it("R1: HomeHero and ReserveDesk share live /api/morpho-save rate SSOT and Variable APY UTC stamp", async () => {
    const heroSrc = readFileSync(path.join(process.cwd(), "src/components/Home/Hero.tsx"), "utf8");
    expect(heroSrc).not.toContain("6.85%");
    expect(heroSrc).not.toContain("DEFAULT_VAULT_METRIC");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/api/morpho-save")) {
          return new Response(
            JSON.stringify({
              ok: true,
              asOfUtc: "2026-12-18T14:42:00.000Z",
              vaults: [
                { assetSymbol: "USDC", openApy: 6.73, apy: 6.73 },
                { assetSymbol: "WLD", openApy: 1.43, apy: 1.43 },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ bills: [] }), { status: 200 });
      }),
    );

    render(<HomeHero signedIn={false} liveBillHref="/proofs" />);
    await waitFor(() => {
      expect(screen.getByTestId("hero-save-metric")).toHaveTextContent("6.73% USDC · 1.43% WLD APY");
      expect(screen.getByTestId("hero-save-utc-stamp")).toHaveTextContent("Variable APY · as of 14:42 UTC");
    });

    render(<ReserveDesk address={null} />);
    await waitFor(() => {
      expect(screen.getByTestId("save-usdc-rate")).toHaveTextContent("6.73%");
      expect(screen.getByTestId("save-wld-rate")).toHaveTextContent("1.43%");
      expect(screen.getByTestId("save-apy-utc-stamp")).toHaveTextContent("Variable APY · as of 14:42 UTC");
      expect(screen.getByTestId("save-program-usdc-utc")).toHaveTextContent("Variable APY · as of 14:42 UTC");
      expect(screen.getByTestId("save-program-wld-utc")).toHaveTextContent("Variable APY · as of 14:42 UTC");
    });
  });

  it("R1 comfort-cap & plain-English Verified Human · World ID (PoH) parity across Home, Create, and Profile", () => {
    render(<HomeSnapshotPassport signedIn={false} />);
    const passport = screen.getByTestId("home-snapshot-passport");
    expect(passport).toHaveTextContent("$50 Verified B1 / $25 to $500 Guest");

    fireEvent.click(screen.getByTestId("specimen-tab-steward"));
    expect(screen.getByTestId("home-snapshot-passport")).toHaveTextContent("Verified Human · World ID (PoH) + PoC");

    const createSrc = readFileSync(path.join(process.cwd(), "src/components/CreateBillForm/index.tsx"), "utf8");
    expect(createSrc).toContain("$50 Verified B1");
    expect(createSrc).toContain("$25 to $500 Guest");
    expect(createSrc).toContain("Verified Human · World ID (PoH)");
  });

  it("opens local InAppAuthDialog on desktop /create and /save without world.org top-level redirect", async () => {
    render(<CreateBillForm />);
    const submitBtn = await screen.findByTestId("create-submit");
    expect(submitBtn).toHaveTextContent("Sign in to create bill");
    fireEvent.click(submitBtn);

    const dialog = await screen.findByTestId("in-app-auth-dialog");
    expect(dialog.tagName).toBe("DIALOG");
    expect(dialog).toHaveAttribute("closedby", "any");
    expect(dialog).not.toHaveAttribute("role");
    expect(dialog).not.toHaveAttribute("aria-modal");
    expect(screen.getByTestId("in-app-auth-web-btn")).toBeInTheDocument();
    expect(screen.getByTestId("in-app-auth-qr-svg")).toBeInTheDocument();
    expect(mockRuntime.assign).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("in-app-auth-web-btn"));
    expect(screen.getByTestId("in-app-auth-web-notice")).toHaveTextContent("No EVM browser wallet detected");
    expect(mockRuntime.assign).not.toHaveBeenCalled();

    cleanup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true, vaults: [] }), { status: 200 })),
    );
    render(<ReserveDesk address={null} />);
    fireEvent.click(screen.getByTestId("save-connect-vaults-btn"));
    const saveDialog = await screen.findByTestId("in-app-auth-dialog");
    expect(saveDialog).toHaveTextContent("Connect wallet to TandaSave");
    expect(mockRuntime.assign).not.toHaveBeenCalled();
  });

  it("eliminates blocking loading live state voids and paints non-blocking Syncing live chain pills", () => {
    const savePageSrc = readFileSync(path.join(process.cwd(), "src/app/(protected)/save/page.tsx"), "utf8");
    expect(savePageSrc).not.toContain("getMorphoSave");
    expect(savePageSrc).toContain("tb-below-fold-deferred");

    render(<Loading />);
    const loadingRoot = screen.getByTestId("route-loading");
    expect(loadingRoot.textContent).not.toMatch(/loading live state/i);
    expect(loadingRoot.textContent).not.toMatch(/read-only until the bridge connects/i);
    expect(screen.getByTestId("route-syncing-pill")).toHaveTextContent("Syncing live chain...");

    cleanup();
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    render(<ReserveDesk address={null} />);
    expect(screen.getByTestId("save-syncing-pill")).toHaveTextContent("Syncing live chain...");

    cleanup();
    mockRuntime.sessionStatus = "loading";
    render(<ProfilePage />);
    expect(screen.getByTestId("profile-syncing-pill")).toHaveTextContent("Syncing live chain...");
    expect(screen.getByTestId("profile-signed-out")).toBeInTheDocument();
    expect(screen.getByTestId("profile-worldid-verify-cta")).toBeInTheDocument();
  });

  it("#521: /profile enforces strictly one filled Rose primary CTA and demotes OpenInWorldApp to quiet secondary", async () => {
    const { container } = render(<ProfilePage />);
    const ctaNodes = container.querySelectorAll("[data-cta]");
    expect(ctaNodes).toHaveLength(1);
    expect(ctaNodes[0]).toBe(screen.getByTestId("profile-worldid-verify-cta"));

    const waBtn = await screen.findByTestId("profile-open-in-wa");
    expect(waBtn).not.toHaveAttribute("data-cta");
    expect(waBtn.className).toContain("obsidian-btn-quiet");
    expect(waBtn.className).not.toContain("bg-rose-500");

    const roseNodes = container.querySelectorAll(".bg-rose-500");
    expect(roseNodes).toHaveLength(1);
    expect(roseNodes[0]).toBe(screen.getByTestId("profile-worldid-verify-cta"));
  });

  it("#520 & <450px fluid CSS guards are present across globals.css and route layouts", () => {
    const cssSrc = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
    expect(cssSrc).toContain("@media (max-width: 449px)");
    expect(cssSrc).toContain(".tb-below-fold-deferred");
    expect(cssSrc).toContain("content-visibility: auto");
  });
});
