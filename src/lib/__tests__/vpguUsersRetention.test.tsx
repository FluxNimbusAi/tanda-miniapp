// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/welcome",
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("qrcode", () => ({
  default: {
    toString: vi.fn().mockResolvedValue('<svg viewBox="0 0 10 10"><rect width="10" height="10" /></svg>'),
  },
}));

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInstalled: () => false,
    share: vi.fn(),
    chat: vi.fn(),
  },
}));

import {
  CONCIERGE_STORAGE_KEY,
  KAIZEN_RECEIPTS_KEY,
  buildDualDoorInviteLinks,
  clearPersonalConciergeMemory,
  deriveUserLifecyclePlan,
  parseWelcomeParams,
  previewLifecycleStagePlan,
  recordSavedKaizenReceipt,
  rehearseGroupSplit,
  summarizePersonalConciergeMemory,
} from "@/lib/userConcierge";
import { UserConciergeCard } from "@/components/UserConciergeCard";
import { WelcomeConciergeView } from "@/components/WelcomeConciergeView";

describe("VPGU Users (New & Retention) concierge & dual-door welcome", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("parses dual-door welcome params fail-closed and constructs clean invite links", () => {
    const parsed = parseWelcomeParams({
      door: "trust",
      who: "%40Alice.99",
      lang: "es-MX",
    });
    expect(parsed).toEqual({
      door: "trust",
      who: "Alice.99",
      lang: "es",
    });

    const bad = parseWelcomeParams({
      door: ["a", "b"],
      who: "alice?evil=1",
      lang: "xx",
    });
    expect(bad).toEqual({
      door: "both",
      who: null,
      lang: "en",
    });

    const links = buildDualDoorInviteLinks({
      door: "both",
      inviterHandle: "@sofia",
      locale: "pt",
    });
    expect(links.canonicalWelcomeUrl).toBe(
      "https://app.tandabill.world/try?door=both&lang=pt&who=%40sofia",
    );
    expect(links.worldAppUniversalUrl).toContain("https://world.org/mini-app?app_id=app_");
    expect(links.trustBureauUrl).toContain("https://fluxnimbusai.com/tandabill/trust/?lang=pt&q=%40sofia");
    expect(links.trustBureauUrl).not.toContain("self=1");
    expect(links.shareText).toContain("saque imediato");
    expect(links.shareText).toContain("resgate automatico de 72 horas");
  });

  it("computes integer-exact group split rehearsal & TandaHBS comfort fit without shame", () => {
    const micro = rehearseGroupSplit({ totalAmount: "0.02", seatCount: 2, locale: "en" });
    expect(micro.valid).toBe(true);
    expect(micro.perSeatUsdc).toBe("0.01");
    expect(micro.protocolFeeUsdc).toBe("0.00");
    expect(micro.tier).toBe("guest_b1");
    expect(micro.guestReady).toBe(true);
    expect(micro.minHumanBand).toBe("B1");

    const dinner = rehearseGroupSplit({ totalAmount: "100.00", seatCount: 3, locale: "es", roundOffset: 1 });
    expect(dinner.perSeatUsdc).toBe("33.33");
    expect(dinner.remainderCents).toBe(1);
    expect(dinner.remainderFormattedUsdc).toBe("0.01");
    expect(dinner.seatSharesUsdc).toEqual(["33.33", "33.34", "33.33"]);
    expect(dinner.positiveFrictionMode).toBe("hold_to_confirm");
    expect(dinner.tier).toBe("guest_ceiling");
    expect(dinner.guestReady).toBe(true);
    expect(dinner.minHumanBand).toBe("B2");

    // >=10 cent remainder would have rendered "+0.010" before BigInt formatting fix
    const wideRem = rehearseGroupSplit({ totalAmount: "10.07", seatCount: 8, locale: "en" });
    expect(wideRem.remainderCents).toBe(7);
    expect(wideRem.remainderFormattedUsdc).toBe("0.07");

    const circle = rehearseGroupSplit({ totalAmount: "1200.00", seatCount: 4, locale: "id" });
    expect(circle.perSeatUsdc).toBe("300.00");
    expect(circle.tier).toBe("verified_circle");
    expect(circle.guestReady).toBe(false);
    expect(circle.minHumanBand).toBe("B3");
  });

  it("prioritizes live lifecycle stages and previews all 6 milestones cleanly", () => {
    const arrival = deriveUserLifecyclePlan({ signedIn: false, locale: "en" });
    expect(arrival.stage).toBe("invited_arrival");
    expect(arrival.primaryCtaHref).toContain("/try?invited=1");

    const claim = deriveUserLifecyclePlan({
      signedIn: true,
      openBillsCount: 2,
      claimOrRescueCount: 1,
      settledBillsCount: 4,
    });
    expect(claim.stage).toBe("claim_or_rescue_ready");
    expect(claim.primaryCtaHref).toBe("/bills");

    const advocate = deriveUserLifecyclePlan({
      signedIn: true,
      settledBillsCount: 2,
      savedReceipts: [
        {
          receiptId: "KZ-20261208-IDEA-AABB11",
          reaction: "idea",
          persona: "everyday",
          frictionTopic: "approvals",
          createdAtIso: "2026-12-08T12:00:00Z",
          eligibility: "eligible_on_merged_kaizen_pr",
        },
      ],
    });
    expect(advocate.stage).toBe("co_builder_advocate");
    expect(advocate.matchedShippedLoops[0]?.id).toBe("KZ-SHIPPED-04");

    const preview = previewLifecycleStagePlan("trusted_repeater", {
      locale: "pt",
      invitedBy: "@bruno",
    });
    expect(preview.stageNumber).toBe(5);
    expect(preview.primaryCtaHref).toContain("to=%40bruno");
  });

  it("renders WelcomeConciergeView dual doors, interactive split rehearsal, locale sync, and 5-band peer scale", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/hbs-standing")) {
        return new Response(
          JSON.stringify({
            address: "0x2cf606f6ca5a5159816ac3c55eed64c672e54a1b",
            worldHandle: "@alice",
            band: { id: "B3", label: "Trusted", humanCapUsdc: 1500, guestCapUsdc: 300 },
            trustScore: { score100: 78 },
            trustBureauUrl: "https://fluxnimbusai.com/tandabill/trust/?q=%40alice",
            fairEscrowGuideline: {
              verdict: "Verified history across 6 chains — comfortable up to 1,500 USDC.",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ bills: [] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <WelcomeConciergeView
        door="both"
        who="alice"
        lang="en"
        signedIn={false}
        userHandle={null}
        walletAddress={null}
      />,
    );

    expect(screen.getByTestId("welcome-breadcrumbs")).toBeInTheDocument();
    expect(screen.getByTestId("welcome-door-tandabill")).toBeInTheDocument();
    expect(screen.getByTestId("welcome-door-trust")).toBeInTheDocument();
    expect(screen.getByTestId("welcome-contract-proofs")).toBeInTheDocument();
    expect(screen.getByTestId("welcome-create-cta").getAttribute("href")).toContain("to=%40alice");

    // Rehearse dinner preset (24.00 / 3 = 8.00 USDC each)
    fireEvent.click(screen.getByTestId("welcome-preset-dinner"));
    expect(screen.getByTestId("welcome-rehearsal-summary").textContent).toContain("8.00 USDC");
    expect(screen.getByTestId("welcome-create-cta").getAttribute("href")).toContain("amount=24.00");

    // Switch seat slider to 4 -> 6.00 USDC each
    fireEvent.change(screen.getByTestId("welcome-seat-slider"), { target: { value: "4" } });
    expect(screen.getByTestId("welcome-rehearsal-summary").textContent).toContain("6.00 USDC");

    // Switch language to Spanish and confirm both hero + concierge card synchronize
    fireEvent.click(screen.getByTestId("welcome-lang-es"));
    expect(screen.getByTestId("welcome-heading").textContent).toContain("Bienvenido");
    expect(screen.getByTestId("concierge-stage-badge").textContent).toContain("Etapa 1");

    // Run 1-tap sample chip lookup and verify 5-band scale, checkedPeer persistence, and micro-split CTA
    fireEvent.click(screen.getByTestId("welcome-sample-chip-alice"));
    await waitFor(() => {
      expect(screen.getByTestId("welcome-trust-result")).toBeInTheDocument();
    });
    expect(screen.getByTestId("welcome-trust-result").textContent).toContain("B3 · Trusted");
    expect(screen.getByTestId("welcome-band-scale").textContent).toContain("● B3");
    expect(screen.getByTestId("welcome-split-peer-cta").getAttribute("href")).toBe(
      "/create?preset=micro&to=%40alice",
    );
    const savedMem = JSON.parse(window.localStorage.getItem(CONCIERGE_STORAGE_KEY) || "{}");
    expect(savedMem.checkedPeer).toBe(true);
  });

  it("WelcomeConciergeView surfaces calm caution guidance without split coercion when peer has caution signals", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          address: "0x1111111111111111111111111111111111111111",
          worldHandle: "@flagged",
          band: { id: "B1", label: "Starter", humanCapUsdc: 50, guestCapUsdc: 25 },
          trustScore: { score100: 28, classification: "risky_caution" },
          cautionIndicators: [{ id: "churn", label: "Fresh burner pattern" }],
          trustBureauUrl: "https://fluxnimbusai.com/tandabill/trust/?q=%40flagged",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <WelcomeConciergeView
        door="trust"
        who={null}
        lang="en"
        signedIn={false}
        userHandle={null}
        walletAddress={null}
      />,
    );

    fireEvent.change(screen.getByTestId("welcome-trust-input"), {
      target: { value: "@flagged" },
    });
    fireEvent.click(screen.getByTestId("welcome-trust-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("welcome-trust-caution-note")).toBeInTheDocument();
    });
    expect(screen.getByTestId("welcome-trust-caution-note")).toHaveAttribute("role", "status");
    expect(screen.getByTestId("welcome-trust-caution-note").textContent).toContain(
      "Fresh burner pattern",
    );
    expect(screen.queryByTestId("welcome-split-peer-cta")).not.toBeInTheDocument();
    expect(screen.getByTestId("welcome-caution-try-cta")).toBeInTheDocument();
  });

  it("UserConciergeCard supports 6-stage interactive stepper, humanized title, printable QR kit link, Gate-0 feedback, and local memory wipe", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/ce-kaizen")) {
        return new Response(
          JSON.stringify({
            ok: true,
            record: {
              receiptId: "KZ-20261208-IDEA-99FF00",
              reaction: "idea",
              persona: "everyday",
              frictionTopic: "invite-flow",
              createdAtIso: "2026-12-08T18:00:00Z",
              stewardshipEligibility: "eligible_on_merged_kaizen_pr",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ bills: [] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });

    render(<UserConciergeCard variant="welcome" initialDoor="both" initialLocale="en" />);

    expect(screen.getByTestId("user-concierge-card").textContent).toContain(
      "Personal TandaBill Concierge",
    );
    expect(screen.getByTestId("concierge-printable-kit-link").getAttribute("href")).toBe(
      "https://fluxnimbusai.com/tandabill/invite/?lang=en",
    );

    // Interactive 6-stage milestone previewing & reset
    expect(screen.getByTestId("concierge-stage-progress")).toHaveAttribute("value", "1");
    fireEvent.click(screen.getByTestId("concierge-stage-step-4"));
    expect(screen.getByTestId("concierge-stage-badge").textContent).toContain("Stage 4");
    expect(screen.getByTestId("concierge-stage-progress")).toHaveAttribute("value", "4");
    fireEvent.click(screen.getByTestId("concierge-reset-preview"));
    expect(screen.getByTestId("concierge-stage-badge").textContent).toContain("Stage 1");

    // Door switching updates canonical URL & locale switch updates printable kit URL
    fireEvent.click(screen.getByTestId("concierge-lang-es"));
    expect(screen.getByTestId("user-concierge-card").textContent).toContain(
      "Conserje Personal de TandaBill",
    );
    expect(screen.getByTestId("concierge-printable-kit-link").getAttribute("href")).toBe(
      "https://fluxnimbusai.com/tandabill/invite/?lang=es",
    );
    fireEvent.click(screen.getByTestId("concierge-lang-en"));

    fireEvent.click(screen.getByTestId("concierge-door-trust"));
    expect((screen.getByTestId("concierge-share-url") as HTMLInputElement).value).toContain(
      "door=trust",
    );

    // Copy button announces via sibling role="status" and stays enabled
    fireEvent.click(screen.getByTestId("concierge-copy-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("concierge-copy-status").textContent).toContain("Invite link copied");
    });
    expect(screen.getByTestId("concierge-copy-btn")).not.toBeDisabled();

    // Feedback submission persists KZ receipt and surfaces it
    expect(screen.getByTestId("concierge-presence-promise")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("concierge-react-idea"));
    fireEvent.change(screen.getByTestId("concierge-feedback-note"), {
      target: { value: "Please keep the dual door invite link short and clear." },
    });
    fireEvent.click(screen.getByTestId("concierge-feedback-submit"));

    await waitFor(() => {
      expect(screen.getByTestId("concierge-feedback-ok")).toBeInTheDocument();
    });
    expect(screen.getByTestId("concierge-saved-receipts").textContent).toContain(
      "KZ-20261208-IDEA-99FF00",
    );

    // Device memory wipe removes local concierge + receipts keys
    expect(window.localStorage.getItem(CONCIERGE_STORAGE_KEY)).not.toBeNull();
    expect(window.localStorage.getItem(KAIZEN_RECEIPTS_KEY)).not.toBeNull();
    fireEvent.click(screen.getByTestId("concierge-clear-memory"));
    expect(window.localStorage.getItem(CONCIERGE_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(KAIZEN_RECEIPTS_KEY)).toBeNull();
    expect(screen.getByTestId("concierge-wipe-status").textContent).toContain("World Chain");

    // Helper summary check
    recordSavedKaizenReceipt({
      receiptId: "KZ-20261208-CLEAR-112233",
      reaction: "clear",
      persona: "everyday",
      createdAtIso: "2026-12-08T18:01:00Z",
      eligibility: "telemetry_signal_only",
    });
    expect(summarizePersonalConciergeMemory().savedReceiptsCount).toBe(1);
    expect(clearPersonalConciergeMemory().totalLocalItems).toBe(0);
  });
});
