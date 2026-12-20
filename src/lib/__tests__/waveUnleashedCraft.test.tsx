// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import postcss from "postcss";
import type { NextRequest } from "next/server";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const stripRemoteUiKitFonts = require("../../../scripts/postcss-strip-ui-kit-fonts.cjs");

let mockPathname = "/";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("next-auth/react", () => ({
  SessionContext: null,
  useSession: () => ({ status: "unauthenticated", data: null }),
}));

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInWorldApp: () => false,
    commandsAsync: {},
  },
}));

vi.mock("@/auth/wallet", () => ({
  walletAuth: vi.fn(async () => undefined),
}));

vi.mock("@/auth/wallet/browser", () => ({
  browserWalletAuth: vi.fn(async () => undefined),
}));

vi.mock("@/lib/capability", () => ({
  probeCapability: () => "plain",
}));

import { GET as getBadgeSvg } from "@/app/api/badge/[wallet]/route";
import { DesktopTopNav } from "@/components/DesktopTopNav";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { CreateBillForm } from "@/components/CreateBillForm";

const rd = (rel: string) => readFileSync(resolve(process.cwd(), rel), "utf8");

describe("WAVE_UNLEASHED Sprint 1 craft and cascade suite", () => {
  beforeEach(() => {
    mockPathname = "/";
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute("open", "");
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function () {
        this.removeAttribute("open");
      };
    }
    Object.defineProperty(navigator, "userAgent", {
      value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0",
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("wraps @worldcoin/mini-apps-ui-kit-react rules into @layer vendor and keeps globals.css single @import", async () => {
    const globals = rd("src/app/globals.css");
    expect(globals.startsWith("@layer vendor, theme, base, components, utilities;")).toBe(true);
    expect(globals.match(/@import\s+/g)?.length ?? 0).toBeLessThanOrEqual(2);
    expect(globals).toContain('@import "../styles/v3-tokens.css";');
    expect(globals).toContain("border-color: var(--obsidian-border);");

    const vendorCss = `*, :after, :before { border-color: rgb(229 231 235 / 1); } .grid-cols-2 { display: grid; }`;
    const result = await postcss([stripRemoteUiKitFonts()]).process(vendorCss, {
      from: "/app/node_modules/@worldcoin/mini-apps-ui-kit-react/dist/globals.css",
    });
    expect(result.css).toContain("@layer vendor, theme, base, components, utilities;");
    expect(result.css).toContain("@layer vendor {");
    expect(result.css).toContain(".grid-cols-2");

    const appCss = `header { background-color: transparent; }`;
    const appResult = await postcss([stripRemoteUiKitFonts()]).process(appCss, {
      from: "/app/src/app/globals.css",
    });
    expect(appResult.css).not.toContain("@layer vendor");
  });

  it("serves widened 380x88 portable SVG badge with clipPath and score box at x=290", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    const res = await getBadgeSvg(
      {} as NextRequest,
      { params: Promise.resolve({ wallet: "0xF76b2c6e1b2F23438982f040B0fBf4C47f4A6D5F" }) },
    );
    expect(res.status).toBe(200);
    const svg = await res.text();
    expect(svg).toContain('width="380" height="88" viewBox="0 0 380 88"');
    expect(svg).toContain('<rect width="380" height="88" rx="14" fill="#171E2C"/>');
    for (const rectTag of svg.match(/<rect\b[^>]*>/g) ?? []) {
      expect(rectTag).not.toContain("stroke=");
    }
    expect(svg).toContain('<clipPath id="tb-badge-clip"><rect x="60" y="12" width="248" height="66"/></clipPath>');
    expect(svg).toContain('<rect x="290" y="16" width="76" height="56"');
    expect(svg).toContain("Starter Standing · Floor 25.5 · $50/$25 Cap");
    expect(svg).toContain('data-verified-floor="25.5"');
    expect(res.headers.get("X-TandaHBS-Verified-Floor")).toBe("25.5");
  });

  it("keeps Home inactive on /trust/[wallet] routes in DesktopTopNav", () => {
    mockPathname = "/trust/0xF76b2c6e1b2F23438982f040B0fBf4C47f4A6D5F";
    render(<DesktopTopNav />);
    expect(screen.getByTestId("desktop-nav-home")).not.toHaveAttribute("aria-current");
  });

  it("opens unified InAppAuthDialog when signed-out Wallet is clicked without injected EVM wallet", () => {
    render(<UnifiedAuthDock variant="topbar" redirectPath="/profile" compact />);
    fireEvent.click(screen.getByTestId("auth-dock-web"));
    expect(screen.getByTestId("in-app-auth-dialog")).toHaveAttribute("open");
    fireEvent.click(screen.getByTestId("in-app-auth-close"));
    fireEvent.click(screen.getByTestId("auth-dock-phone"));
    expect(screen.getByTestId("phone-launch-qr-dialog")).toHaveAttribute("open");
  });

  it("calls POST /api/verify-receipt from the SVG Badge lens Verify Signed Lease button", async () => {
    const fetchMock = vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes("/api/verify-receipt")) {
        return new Response(
          JSON.stringify({
            valid: true,
            approved: true,
            decision: "ALLOW",
            actorClass: "verified_human",
            maxPerBillMicros: "50000000",
            reasonCode: "OK_LEASE_VALID",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          address: "0xF76b2c6e1b2F23438982f040B0fBf4C47f4A6D5F",
          worldHandle: "@steward",
          verified: true,
          band: { id: "B1", label: "Calm Starter", humanCapUsdc: 50, guestCapUsdc: 25 },
          trustScore: {
            score100: 68,
            classification: "steady",
            classificationLabel: "Steady",
            assurance01: 0.5,
            ci90Halfwidth: 6.2,
          },
          trustAttestation: { schema: "tandahbs-eip712-attestation/v4", signature: "0xabc" },
          twoPartScore: {
            part1WalletUsage: { title: "Part I", score100: 68, subcategories: [] },
            part2TandaBillUsage: { title: "Part II", status: "active", score100: 68, subcategories: [] },
          },
          multichainScan: {
            zeroExpensiveApis: true,
            chainsScanned: 6,
            chainsReachable: 6,
            chainsActive: 2,
            totalVerifiedTxs: 18,
            networks: [],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<WalletTrustShowcase compactOnHome signedIn={false} walletAddress={null} />);
    await screen.findByTestId("wallet-trust-unified-card");
    fireEvent.click(screen.getByTestId("dossier-tab-badge"));
    const verifyBtn = screen.getByTestId("showcase-verify-x402-btn");
    fireEvent.click(verifyBtn);

    await waitFor(() => {
      expect(screen.getByTestId("showcase-verify-x402-result")).toHaveTextContent("Decision: ALLOW");
    });
    expect(screen.getByTestId("showcase-verify-x402-result")).toHaveTextContent("OK_LEASE_VALID");
    expect(screen.getByTestId("showcase-inline-badge-svg")).toHaveAttribute("viewBox", "0 0 380 88");
  });

  it("renders pre-sign-in Participant Claim Preview on CreateBillForm when signed out", () => {
    mockPathname = "/create";
    render(<CreateBillForm />);
    const preview = screen.getByTestId("create-preauth-split-preview");
    expect(preview).toHaveTextContent("$30.00 USDC across 2 seats");
    expect(preview).toHaveTextContent("$0.00 fee · 72h self-rescue");
  });
});
