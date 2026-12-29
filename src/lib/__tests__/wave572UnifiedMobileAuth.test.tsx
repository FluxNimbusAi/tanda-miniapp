// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SessionContext } from "next-auth/react";

const mockRuntime = vi.hoisted(() => ({
  cap: "plain" as "worldapp" | "eip1193" | "plain",
  sessionStatus: "unauthenticated" as "authenticated" | "unauthenticated" | "loading",
  walletAddress: null as string | null,
  username: null as string | null,
  walletAuth: vi.fn(async () => undefined),
  browserWalletAuth: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/profile",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

vi.mock("next-auth/react", () => ({
  SessionContext: React.createContext({ status: "unauthenticated" as const, data: null, update: vi.fn() }),
  useSession: () => ({
    status: mockRuntime.sessionStatus,
    data: mockRuntime.walletAddress || mockRuntime.username
      ? { user: { name: mockRuntime.username, walletAddress: mockRuntime.walletAddress } }
      : null,
  }),
  signIn: vi.fn(async () => undefined),
  signOut: vi.fn(async () => undefined),
}));

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInstalled: () => mockRuntime.cap === "worldapp",
    isInWorldApp: () => mockRuntime.cap === "worldapp",
    commandsAsync: { walletAuth: () => mockRuntime.walletAuth(), sendTransaction: vi.fn() },
    sendHapticFeedback: vi.fn(),
    share: vi.fn(),
  },
}));

vi.mock("@/lib/capability", () => ({ probeCapability: () => mockRuntime.cap }));
vi.mock("@/auth/wallet", () => ({ walletAuth: mockRuntime.walletAuth }));
vi.mock("@/auth/wallet/browser", () => ({ browserWalletAuth: mockRuntime.browserWalletAuth }));
vi.mock("@/components/Verify", () => ({ Verify: () => null }));
vi.mock("@/lib/useUserOpStatus", () => ({
  useUserOpStatus: () => ({ snapshot: { terminal: true, seq: 0, stage: "idle" }, isTracking: false, stage: "idle", track: vi.fn(), retry: vi.fn(), reset: vi.fn() }),
}));
vi.mock("@/lib/worldAppLaunch", () => ({
  buildWorldAppLaunch: (route: string) => ({
    universal: `https://world.org/mini-app?app_id=app_test&path=${encodeURIComponent(route)}`,
    scheme: `worldapp://mini-app?app_id=app_test&path=${encodeURIComponent(route)}`,
  }),
}));
vi.mock("@/components/AuthButton", () => ({ AuthButton: () => <button type="button">Sign in</button> }));
vi.mock("@/components/UserInfo", () => ({ UserInfo: () => <div data-testid="mock-userinfo" /> }));
vi.mock("@/components/OpenInWorldApp", () => ({ OpenInWorldApp: () => <a data-testid="profile-open-in-wa" href="https://world.org">Open</a> }));
vi.mock("@/lib/morphoSaveWrite", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/morphoSaveWrite")>();
  return { ...actual, readSaveVaultPositions: vi.fn(async () => ({ ok: false })) };
});

import { HeaderSignInPill, SignInModal } from "@/components/UnifiedAuthDock";
import ProfilePage from "@/app/(protected)/profile/page";

beforeEach(() => {
  mockRuntime.cap = "plain";
  mockRuntime.sessionStatus = "unauthenticated";
  mockRuntime.walletAddress = null;
  mockRuntime.username = null;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { assign: vi.fn(), reload: vi.fn(), search: "", pathname: "/profile", href: "http://localhost/profile" },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.removeItem("tanda:worldid-verified");
});

describe("Wave 572: Unified Mobile Auth", () => {
  describe("HeaderSignInPill", () => {
    it("renders header-signin-btn with 'Sign In' when signed out", () => {
      render(<HeaderSignInPill />);
      const btn = screen.getByTestId("header-signin-btn");
      expect(btn).toBeInTheDocument();
      expect(btn).toHaveTextContent("Sign In");
    });

    it("renders header-identity-btn with @handle when authenticated with username", () => {
      mockRuntime.sessionStatus = "authenticated";
      mockRuntime.username = "@builder";
      render(
        <SessionContext.Provider value={{ status: "authenticated", data: { user: { name: mockRuntime.username, walletAddress: mockRuntime.walletAddress } }, update: vi.fn() } as unknown as React.ContextType<typeof SessionContext>}>
          <HeaderSignInPill />
        </SessionContext.Provider>
      );
      const btn = screen.getByTestId("header-identity-btn");
      expect(btn).toBeInTheDocument();
      expect(btn.textContent).toContain("@builder");
    });

    it("renders header-identity-btn with short 0x address when authenticated without username", () => {
      mockRuntime.sessionStatus = "authenticated";
      mockRuntime.walletAddress = "0x1234567890123456789012345678901234567890";
      render(
        <SessionContext.Provider value={{ status: "authenticated", data: { user: { name: mockRuntime.username, walletAddress: mockRuntime.walletAddress } }, update: vi.fn() } as unknown as React.ContextType<typeof SessionContext>}>
          <HeaderSignInPill />
        </SessionContext.Provider>
      );
      const btn = screen.getByTestId("header-identity-btn");
      expect(btn).toBeInTheDocument();
      expect(btn.textContent).toContain("0x1234...7890");
    });

    it("shows PoH badge when pohVerified is true", () => {
      mockRuntime.sessionStatus = "authenticated";
      mockRuntime.username = "@builder";
      localStorage.setItem("tanda:worldid-verified", "1");
      render(
        <SessionContext.Provider value={{ status: "authenticated", data: { user: { name: mockRuntime.username, walletAddress: mockRuntime.walletAddress } }, update: vi.fn() } as unknown as React.ContextType<typeof SessionContext>}>
          <HeaderSignInPill />
        </SessionContext.Provider>
      );
      const btn = screen.getByTestId("header-identity-btn");
      expect(btn.textContent).toContain("PoH");
    });

    it("returns null safely without SessionProvider", () => {
      // HeaderSignInPill checks HAS_SESSION_CONTEXT - when SessionContext exists but no provider, it should handle gracefully
      // The component uses useContext which returns default value if no provider
      expect(() => render(<HeaderSignInPill />)).not.toThrow();
    });
  });

  describe("SignInModal", () => {
    it("World App mode: shows signin-worldapp-btn and no QR when in World App", () => {
      mockRuntime.cap = "worldapp";
      render(
        <SignInModal open={true} onClose={() => {}} signedIn={false} />
      );
      const waBtn = screen.getByTestId("signin-worldapp-btn");
      expect(waBtn).toBeInTheDocument();
      expect(waBtn).toHaveTextContent("Sign in with World App");
      // No QR in World App mode
      expect(screen.queryByTestId("in-app-auth-qr-svg")).toBeNull();
    });

    it("Mobile <768px mode: collapsed details not open by default, shows worldapp link and web btn", () => {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
      mockRuntime.cap = "plain";
      
      render(
        <SignInModal open={true} onClose={() => {}} signedIn={false} />
      );
      
      // Collapsed details should exist but not be open
      const details = screen.getByTestId("signin-mobile-qr-details");
      expect(details).toBeInTheDocument();
      expect(details).not.toHaveAttribute("open");
      
      // Should show worldapp link
      const waLink = screen.getByTestId("signin-open-worldapp-link");
      expect(waLink).toBeInTheDocument();
      expect(waLink).toHaveTextContent("Open in World App");
      
      // Should show EVM wallet button
      const webBtn = screen.getByTestId("in-app-auth-web-btn");
      expect(webBtn).toBeInTheDocument();
      expect(webBtn).toHaveTextContent("Connect EVM Wallet");
      
      // Should show World ID button
      const worldIdBtn = screen.getByTestId("signin-worldid-btn");
      expect(worldIdBtn).toBeInTheDocument();
    });

    it("Mobile mode: signin-worldid-btn sets sessionStorage tanda:pending-worldid=1", () => {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
      mockRuntime.cap = "plain";
      
      render(
        <SignInModal open={true} onClose={() => {}} signedIn={false} />
      );
      
      const worldIdBtn = screen.getByTestId("signin-worldid-btn");
      fireEvent.click(worldIdBtn);
      
      expect(sessionStorage.getItem("tanda:pending-worldid")).toBe("1");
    });

    it("Desktop >=768px mode: shows in-app-auth-qr-svg visible", () => {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });
      mockRuntime.cap = "plain";
      
      render(
        <SignInModal open={true} onClose={() => {}} signedIn={false} />
      );
      
      const qrSvg = screen.getByTestId("in-app-auth-qr-svg");
      expect(qrSvg).toBeInTheDocument();
      expect(qrSvg).toBeVisible();
    });
  });

  describe("/profile page", () => {
    it("mounts id='worldid-verify' (profile-worldid-verify-anchor) inside Card 1 with strictly 3 InstrumentCards", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ bills: [], vaults: [] }),
      }));
      
      const { container } = render(<ProfilePage />);
      
      // Check for worldid-verify anchor
      const worldIdAnchor = document.getElementById("worldid-verify");
      expect(worldIdAnchor).toBeInTheDocument();
      expect(worldIdAnchor?.getAttribute("data-testid")).toBe("profile-worldid-verify-anchor");
      
      // Count InstrumentCards - they render as section elements with tanda-card class
      const cards = container.querySelectorAll("section.tanda-card");
      expect(cards.length).toBe(3);
      
      // Verify worldid-verify is inside first card
      const firstCard = cards[0];
      expect(firstCard.contains(worldIdAnchor)).toBe(true);
    });

    it("shows profile-signin-btn when signed out", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ bills: [], vaults: [] }),
      }));
      
      render(<ProfilePage />);
      
      await waitFor(() => {
        const signinBtn = screen.getByTestId("profile-signin-btn");
        expect(signinBtn).toBeInTheDocument();
      });
    });
  });
});