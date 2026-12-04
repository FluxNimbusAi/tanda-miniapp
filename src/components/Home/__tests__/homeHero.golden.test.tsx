// @vitest-environment jsdom
// UX-TRUST Track A (owner brief 2026-12-03) — ONE canonical Home contract.
// Replaces the ModeGate dual-surface golden (m2UnifiedHome era): the route
// "/" is the entire Home for every visitor and every auth state, the legacy
// routes fold into it, and the hero mounts the sign-in matrix AT INTENT.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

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

describe("canonical Home hero [UX-TRUST §1.1/§3]", () => {
  it("hero ships exactly ONE primary + ONE secondary, no wallet capsule, no guide button", () => {
    render(<HomeHero signedIn liveBillHref="/bills/0xabc" />);
    expect(screen.getByTestId("empty-cta-create")).toBeInTheDocument();
    expect(screen.getByTestId("empty-cta-live-bill")).toBeInTheDocument();
    // §3: "How it works" left the hero card (scroll cue lives on the page).
    expect(screen.queryByTestId("empty-cta-explain")).toBeNull();
    // §1.1: the clipped "Connect wallet | …" capsule never mounts here.
    expect(screen.queryByTestId("wallet-connect")).toBeNull();
    expect(screen.getByTestId("home-hero").textContent ?? "").not.toMatch(/Connect wallet/i);
  });

  it("signed-in primary CTA navigates straight to /create", () => {
    render(<HomeHero signedIn liveBillHref="/proofs" />);
    fireEvent.click(screen.getByTestId("empty-cta-create"));
    expect(H.push).toHaveBeenCalledWith("/create");
    expect(H.walletAuth).not.toHaveBeenCalled();
  });

  it("signed-out primary CTA prompts clean sign-in AT INTENT (capability legs)", async () => {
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
    // jsdom navigation stub: window.location.assign is the plain-leg action.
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

  it("secondary CTA always points at the server-resolved proof href (never a baked address)", () => {
    render(<HomeHero signedIn={false} liveBillHref="/bills/0xfeed" />);
    const chip = screen.getByTestId("empty-cta-live-bill");
    expect(chip.getAttribute("href")).toBe("/bills/0xfeed");
    expect(chip.textContent).toBe("See a live bill");
  });
});
