// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { render, screen, fireEvent } from "@testing-library/react";
import { SessionProvider } from "next-auth/react";
import React from "react";

const ROOT = path.resolve(__dirname, "../../..");

vi.mock("next/navigation", () => ({
  usePathname: () => "/profile",
  useRouter: () => ({ prefetch: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("TBv3.2_Pass3.12 polish, sovereign exits & verified floor parity", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("1. enables prefetch={true} on all 5 bottom-nav routes inside a persistent #070A10 shell", () => {
    const navSrc = fs.readFileSync(
      path.join(ROOT, "src/components/Navigation/index.tsx"),
      "utf8",
    );
    expect(navSrc).toContain("router.prefetch");
    expect(navSrc).toContain("prefetch={true}");
    expect(navSrc).toContain("bottom-nav-prefetch-rail");

    const rootLayout = fs.readFileSync(path.join(ROOT, "src/app/layout.tsx"), "utf8");
    expect(rootLayout).toContain("persistent-obsidian-shell");
    expect(rootLayout).toContain("bg-[#070A10]");

    const loadingSrc = fs.readFileSync(path.join(ROOT, "src/app/loading.tsx"), "utf8");
    expect(loadingSrc).toContain("bg-[#070A10]");
    expect(loadingSrc).not.toContain("Syncing live chain");
    expect(loadingSrc).not.toContain("animate-pulse");
  });

  it("2. harmonizes Home TandaBill and TandaSave pills to matched 14% tonal wells", () => {
    const css = fs.readFileSync(path.join(ROOT, "src/styles/v3-tokens.css"), "utf8");
    expect(css).toContain(".v3-home-pill-pink");
    expect(css).toContain(".v3-home-pill-zima");
    expect(css).toContain("rgba(236, 72, 153, 0.14)");
    expect(css).toContain("rgba(56, 189, 248, 0.14)");
    expect(css).toContain(".v3-primary-btn--pink-recessed");
    expect(css).toContain("#F472B6");

    const homeSrc = fs.readFileSync(
      path.join(ROOT, "src/components/Home/V3HomeView.tsx"),
      "utf8",
    );
    expect(homeSrc).toContain("v3-home-pill-pink");
    expect(homeSrc).toContain("v3-home-pill-zima");
  });

  it("3. replaces external tandabill.world reserve exits with in-house ReserveContractProofDrawer", async () => {
    const { ReserveContractProofDrawer } = await import(
      "@/components/ReserveDesk/ReserveContractProofDrawer"
    );
    render(
      <ReserveContractProofDrawer
        open={true}
        onClose={() => {}}
        testId="test-proof-sheet"
      />,
    );
    const sheet = screen.getByTestId("test-proof-sheet");
    expect(sheet.textContent).toContain("ERC-4626 Non-Custodial Ownership");
    expect(sheet.textContent).toContain("0% platform fee");
    expect(screen.getByTestId("test-proof-sheet-usdc-worldscan").getAttribute("href")).toContain(
      "0xb1E80387EbE53Ff75a89736097D34dC8D9E9045B#code",
    );
    expect(screen.getByTestId("test-proof-sheet-wld-worldscan").getAttribute("href")).toContain(
      "0x348831b46876d3dF2Db98BdEc5E3B4083329Ab9f#code",
    );

    const saveSrc = fs.readFileSync(
      path.join(ROOT, "src/components/ReserveDesk/V3SaveInstrument.tsx"),
      "utf8",
    );
    expect(saveSrc).toContain("ReserveContractProofDrawer");
    expect(saveSrc).not.toContain("https://tandabill.world/trust/#reserves");
  });

  it("4. supports cold Open Table QR preview badged Connect to Publish and recessed pink resting CTA", async () => {
    const { GuestTableInviteCard } = await import(
      "@/components/split/GuestTableInviteCard"
    );
    const onConnect = vi.fn();
    render(
      <GuestTableInviteCard
        seatCount={3}
        amountStr="30.00"
        tokenSymbol="USDC"
        tokenDecimals={6}
        inviteUrl="https://app.tandabill.world/create?openTable=1&seats=3"
        isDraftPreview={true}
        onConnectToPublish={onConnect}
      />,
    );
    expect(screen.getByTestId("guest-table-connect-badge").textContent).toContain(
      "Connect to Publish",
    );
    fireEvent.click(screen.getByTestId("guest-table-connect-btn"));
    expect(onConnect).toHaveBeenCalledTimes(1);

    const composerSrc = fs.readFileSync(
      path.join(ROOT, "src/components/CreateBillForm/V3SplitComposer.tsx"),
      "utf8",
    );
    expect(composerSrc).toContain("v3-primary-btn--pink-recessed");
    expect(composerSrc).toContain("create-open-table-connect-badge");
    expect(composerSrc).toContain("Preview Share QR");
    expect(composerSrc).not.toContain("https://tandabill.world/proofs/");
  });

  it("5. wires canonical App ID, 2-click sovereign exits, and in-house PoC receipts ledger on /profile", async () => {
    const ssot = JSON.parse(
      fs.readFileSync(path.join(ROOT, "scripts/ssot.json"), "utf8"),
    ) as { portal_anchor_ids: string[]; retired_miniapp_ids: string[] };
    expect(ssot.portal_anchor_ids).toContain("app_e691f66620f3537878f639160a0e31f7");
    expect(ssot.retired_miniapp_ids).toContain("app_0419081b3d07ad75ae9c5f048aa15a8b");

    const profileSrc = fs.readFileSync(
      path.join(ROOT, "src/app/(protected)/profile/page.tsx"),
      "utf8",
    );
    expect(profileSrc).toContain('appId="app_e691f66620f3537878f639160a0e31f7"');
    expect(profileSrc).not.toContain("app_0419081b3d07ad75ae9c5f048aa15a8b");

    const ProfilePage = (await import("@/app/(protected)/profile/page")).default;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ bills: [], vaults: [] }),
      }),
    );
    render(
      <SessionProvider
        session={{
          expires: "2099-01-01T00:00:00.000Z",
          user: {
            id: "u1",
            walletAddress: "0xF76b2c6eA85C30ef3562b471A1E33C8d57786D5F",
            username: "tester",
            profilePictureUrl: "",
          },
        }}
      >
        <ProfilePage />
      </SessionProvider>,
    );

    expect(screen.getByTestId("profile-exit-session-btn")).toBeTruthy();
    expect(screen.getByTestId("profile-cashout-splits-btn")).toBeTruthy();
    expect(screen.getByTestId("profile-withdraw-reserves-btn")).toBeTruthy();
    expect(screen.getByTestId("profile-poc-ledger-btn")).toBeTruthy();

    fireEvent.click(screen.getByTestId("profile-poc-ledger-btn"));
    expect(screen.getByTestId("profile-poc-phase2-badge").textContent).toContain(
      "On-Chain Pull-Claim Locked (Phase 2 Gate)",
    );

    fireEvent.click(screen.getByTestId("profile-cashout-splits-btn"));
    expect(screen.getByTestId("profile-cashout-sheet").textContent).toContain("$0.00 locked");

    fireEvent.click(screen.getByTestId("profile-withdraw-reserves-btn"));
    expect(screen.getByTestId("profile-withdraw-sheet").textContent).toContain(
      "ERC-4626",
    );
  });

  it("6. scrubs em/en dashes from /api/hbs-standing prose sources and emits verifiedFloor + header", () => {
    const files = [
      "src/lib/tandaRiverUtility.ts",
      "src/lib/server/tandahbsV2Engine.ts",
      "src/app/api/hbs-standing/route.ts",
    ];
    for (const rel of files) {
      const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
      if (rel !== "src/app/api/hbs-standing/route.ts") {
        expect(src, `${rel} contains em dash`).not.toContain("\u2014");
        expect(src, `${rel} contains en dash`).not.toContain("\u2013");
      } else {
        expect(src).toContain("X-TandaHBS-Verified-Floor");
        expect(src).toContain("verifiedFloor: finalVerifiedFloor");
      }
    }
  });

  it("7. GET /api/hbs-standing emits X-TandaHBS-Verified-Floor matching JSON fields and zero em/en dashes", async () => {
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/api/hbs-standing/route");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("offline test stub")),
    );
    const req = new NextRequest(
      "http://127.0.0.1:3000/api/hbs-standing?q=vitalik.eth",
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    const hdrFloor = res.headers.get("X-TandaHBS-Verified-Floor");
    expect(hdrFloor).toMatch(/^\d+\.\d$/);
    const rawBody = await res.text();
    expect(rawBody).not.toContain("\u2014");
    expect(rawBody).not.toContain("\u2013");
    const json = JSON.parse(rawBody) as {
      verifiedFloor: number;
      trustScore: { verifiedFloor: number };
      fairnessAudit: { verifiedFloor: number; dignityFloorScore: number };
    };
    expect(json.verifiedFloor.toFixed(1)).toBe(hdrFloor);
    expect(json.trustScore.verifiedFloor.toFixed(1)).toBe(hdrFloor);
    expect(json.fairnessAudit.verifiedFloor.toFixed(1)).toBe(hdrFloor);
    expect(json.fairnessAudit.dignityFloorScore).toBe(50);
  });
});
