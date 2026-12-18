// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const mockRouterState = vi.hoisted(() => ({
  pathname: "/",
  redirectCalls: [] as string[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => mockRouterState.pathname,
  useSearchParams: () => new URLSearchParams(),
  redirect: (url: string) => {
    mockRouterState.redirectCalls.push(url);
  },
  permanentRedirect: (url: string) => {
    mockRouterState.redirectCalls.push(url);
  },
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
  useSession: () => ({ status: "unauthenticated", data: null }),
  signIn: vi.fn(async () => undefined),
}));

vi.mock("@/auth", () => ({
  auth: vi.fn(async () => null),
}));

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInstalled: () => false,
    isInWorldApp: () => false,
    commandsAsync: {
      walletAuth: vi.fn(),
      sendTransaction: vi.fn(),
    },
  },
}));

import { ROUTE_TITLES, resolveClientDocumentTitle } from "@/lib/routeTitleMatrix";
import { RouteTitleSync } from "@/components/RouteTitleSync";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { AuthButton } from "@/components/AuthButton";
import { metadata as profileMetadata } from "@/app/(protected)/profile/layout";
import { generateMetadata as generateBillMetadata } from "@/app/(protected)/bills/[id]/page";
import { metadata as proofsMetadata } from "@/app/(protected)/proofs/page";
import ExplorerPage, { metadata as explorerMetadata } from "@/app/(protected)/explorer/page";
import { metadata as saveMetadata } from "@/app/(protected)/save/page";
import { generateMetadata as generateCreateMetadata } from "@/app/(protected)/create/page";
import { metadata as learnMetadata } from "@/app/(protected)/learn/page";

const BANNED_DASH_RE = /[\u2014\u2013]| -- | - /;

afterEach(() => {
  cleanup();
  mockRouterState.pathname = "/";
  mockRouterState.redirectCalls = [];
  window.history.replaceState({}, "", "/");
  document.title = "";
});

describe("Wave V-POLISH: Dual-Channel Route Titles, Connect Clarity & Pre-Bridge Stub Guard", () => {
  it("exports exact per-route SSR metadata titles & OG titles across all 7 routes with zero prose dashes", async () => {
    const billsMeta = await generateBillMetadata({
      params: Promise.resolve({ id: "0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe" }),
    });
    const createDefaultMeta = await generateCreateMetadata({
      searchParams: Promise.resolve({}),
    });
    const createLiveReceiptsMeta = await generateCreateMetadata({
      searchParams: Promise.resolve({ view: "live-receipts" }),
    });
    const createMySplitsMeta = await generateCreateMetadata({
      searchParams: Promise.resolve({ view: "my-splits" }),
    });

    const matrix: Array<[string, typeof profileMetadata, string]> = [
      ["/profile", profileMetadata, ROUTE_TITLES.profile],
      ["/bills/[id]", billsMeta, ROUTE_TITLES.billsDetail],
      ["/proofs", proofsMetadata, ROUTE_TITLES.proofs],
      ["/explorer", explorerMetadata, ROUTE_TITLES.explorer],
      ["/save", saveMetadata, ROUTE_TITLES.save],
      ["/create", createDefaultMeta, ROUTE_TITLES.create],
      ["/create?view=live-receipts", createLiveReceiptsMeta, ROUTE_TITLES.explorer],
      ["/create?view=my-splits", createMySplitsMeta, ROUTE_TITLES.mySplits],
      ["/learn", learnMetadata, ROUTE_TITLES.learn],
    ];

    for (const [route, meta, expected] of matrix) {
      expect(meta.title, `${route} SSR title`).toBe(expected);
      expect(meta.openGraph?.title, `${route} OG title`).toBe(expected);
      expect(meta.twitter?.title, `${route} Twitter title`).toBe(expected);
      expect(String(meta.title)).not.toMatch(BANNED_DASH_RE);
      expect(String(meta.description ?? "")).not.toMatch(BANNED_DASH_RE);
    }

    ExplorerPage();
    expect(mockRouterState.redirectCalls).toContain("/create?view=live-receipts");
  });

  it("synchronizes client document.title across routes without default-title fallback drift", () => {
    const cases: Array<[string, string, string]> = [
      ["/", "", ROUTE_TITLES.home],
      ["/profile", "", ROUTE_TITLES.profile],
      ["/bills/d1", "", ROUTE_TITLES.billsDetail],
      ["/proofs", "", ROUTE_TITLES.proofs],
      ["/explorer", "", ROUTE_TITLES.explorer],
      ["/create", "?view=live-receipts", ROUTE_TITLES.explorer],
      ["/create", "?view=my-splits", ROUTE_TITLES.mySplits],
      ["/create", "#live-proofs", ROUTE_TITLES.proofs],
      ["/create", "", ROUTE_TITLES.create],
      ["/save", "", ROUTE_TITLES.save],
      ["/learn", "", ROUTE_TITLES.learn],
      ["/circles", "", ROUTE_TITLES.create],
    ];

    for (const [pathOnly, suffix, expected] of cases) {
      mockRouterState.pathname = pathOnly;
      window.history.replaceState({}, "", `${pathOnly}${suffix}`);
      const res = render(<RouteTitleSync />);
      expect(document.title, `${pathOnly}${suffix}`).toBe(expected);
      expect(
        resolveClientDocumentTitle(
          pathOnly,
          suffix.startsWith("?") ? suffix : "",
          suffix.startsWith("#") ? suffix : "",
        ),
      ).toBe(expected);
      res.unmount();
    }
  });

  it("renders plain-English Wallet / App QR / Human ID labels with WCAG Label-in-Name and clear pre-bridge AuthButton copy", () => {
    render(<UnifiedAuthDock variant="topbar" compact />);
    const walletBtn = screen.getByTestId("auth-dock-web");
    const appQrLink = screen.getByTestId("auth-dock-phone");
    const humanIdLink = screen.getByTestId("auth-dock-poh");

    expect(walletBtn).toHaveTextContent("Wallet");
    expect(appQrLink).toHaveTextContent("App QR");
    expect(humanIdLink).toHaveTextContent("Human ID");
    expect(humanIdLink.textContent).not.toBe("PoH");
    expect(walletBtn.getAttribute("aria-label") ?? "").toContain("Wallet");
    expect(appQrLink.getAttribute("aria-label") ?? "").toContain("App QR");
    expect(humanIdLink.getAttribute("aria-label") ?? "").toContain("Human ID");

    // Pre-bridge SSR render before client capability effect runs must never render a bare '...' placeholder
    const ssrHtml = renderToStaticMarkup(<AuthButton />);
    expect(ssrHtml).toContain("Connect wallet or World App");
    expect(ssrHtml).not.toMatch(/>\s*(?:…|\.\.\.)\s*</);
  });
});
