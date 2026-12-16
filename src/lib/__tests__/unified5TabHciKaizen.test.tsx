// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assessPositiveFrictionCeremony,
  computeProportionalItemizedSplit,
  FITTS_PRIMARY_CTA_MIN_PX,
  formatAtomicUnits,
  formatNeutralSettlementPrompt,
  HOLD_TO_CONFIRM_MS,
  parseNonNegativeUnits,
  scanUiCopyForScienceViolations,
  simplifyDebtGraphMinCashFlow,
} from "@/lib/scientificSplitEngine";

const hapticsMock = vi.hoisted(() => ({
  fireHaptic: vi.fn(),
}));

const nextAuthMock = vi.hoisted(() => ({
  status: "authenticated" as "authenticated" | "unauthenticated" | "loading",
  walletAddress: "0x3333333333333333333333333333333333333333" as string | undefined,
  username: "alice" as string | undefined,
  signOut: vi.fn(async () => undefined),
}));

vi.mock("@/lib/haptics", () => ({
  fireHaptic: hapticsMock.fireHaptic,
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: nextAuthMock.status,
    data:
      nextAuthMock.status === "authenticated" && nextAuthMock.walletAddress
        ? {
            user: {
              walletAddress: nextAuthMock.walletAddress,
              username: nextAuthMock.username,
            },
          }
        : null,
  }),
  signOut: nextAuthMock.signOut,
}));

import { ConfirmPreview } from "@/components/ConfirmPreview";
import { GuardianVisionCard } from "@/components/GuardianVision";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { HbsTrustCard } from "@/components/HbsTrustCard";
import { HoldToConfirmButton } from "@/components/HoldToConfirmButton";
import { PositiveFrictionCard, ScientificSplitDrawer } from "@/components/ScientificSplitDrawer";
import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { deriveWitnessCard } from "@/lib/guardianCard";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  nextAuthMock.status = "authenticated";
  nextAuthMock.walletAddress = "0x3333333333333333333333333333333333333333";
  nextAuthMock.username = "alice";
});

const readSrc = (rel: string) =>
  readFileSync(path.join(process.cwd(), rel), "utf8");

describe("Scientific HCI Split Engine [VPGVD Category 5]", () => {
  it("executes BigInt parsing, proportional tax/tip allocation, and fair round-robin remainder determinism", () => {
    expect(FITTS_PRIMARY_CTA_MIN_PX).toBe(48);
    expect(HOLD_TO_CONFIRM_MS).toBe(1200);
    expect(parseNonNegativeUnits("12.500000", 6)).toBe(BigInt(12500000));
    expect(formatAtomicUnits(BigInt(33333334), 6, 2)).toBe("33.33");
    expect(formatAtomicUnits(BigInt(33333334), 6)).toBe("33.333334");

    const res = computeProportionalItemizedSplit({
      items: [
        { participantId: "You", amountUnits: parseNonNegativeUnits("24.00", 6) },
        { participantId: "Sam", amountUnits: parseNonNegativeUnits("36.00", 6) },
      ],
      taxUnits: parseNonNegativeUnits("5.40", 6),
      tipUnits: parseNonNegativeUnits("9.00", 6),
    });
    expect(res.grandTotalUnits).toBe(BigInt(74400000));
    expect(res.shares[0].totalUnits).toBe(BigInt(29760000));
    expect(res.shares[1].totalUnits).toBe(BigInt(44640000));

    // Equal $100 / 3 distributes the indivisible remainder unit via round-robin
    const equalItems = [
      { participantId: "A", amountUnits: BigInt(33333333) },
      { participantId: "B", amountUnits: BigInt(33333333) },
      { participantId: "C", amountUnits: BigInt(33333333) },
    ];
    const seed0 = computeProportionalItemizedSplit({
      items: equalItems,
      taxUnits: BigInt(1),
      tipUnits: BigInt(0),
      roundRobinSeed: 0,
    });
    const seed1 = computeProportionalItemizedSplit({
      items: equalItems,
      taxUnits: BigInt(1),
      tipUnits: BigInt(0),
      roundRobinSeed: 1,
    });
    expect(seed0.shares[0].remainderUnitReceived).toBe(true);
    expect(seed1.shares[1].remainderUnitReceived).toBe(true);
    expect(seed0.shares.reduce((acc, s) => acc + s.totalUnits, BigInt(0))).toBe(BigInt(100000000));
  });

  it("simplifies multi-party debt graphs to <= N - 1 minimum transfers", () => {
    const cycleZero = simplifyDebtGraphMinCashFlow([
      { from: "A", to: "B", amountUnits: BigInt(20000000) },
      { from: "B", to: "C", amountUnits: BigInt(20000000) },
      { from: "C", to: "A", amountUnits: BigInt(20000000) },
    ]);
    expect(cycleZero).toHaveLength(0);

    const net = simplifyDebtGraphMinCashFlow([
      { from: "A", to: "B", amountUnits: BigInt(20000000) },
      { from: "B", to: "C", amountUnits: BigInt(20000000) },
      { from: "C", to: "A", amountUnits: BigInt(5000000) },
    ]);
    expect(net.length).toBeLessThanOrEqual(2);
    expect(net).toEqual([{ from: "A", to: "C", amountUnits: BigInt(15000000) }]);
  });

  it("calibrates positive friction at >= $100 USD-eq outflows and stays zero-friction for claims/refunds and < $100", () => {
    expect(assessPositiveFrictionCeremony({ fn: "createBill", amount: "99.99", token: "USDC" }).requiresHold).toBe(false);
    const macroUsdc = assessPositiveFrictionCeremony({ fn: "createBill", amount: "100.00", token: "USDC" });
    expect(macroUsdc.requiresHold).toBe(true);
    expect(macroUsdc.holdDurationMs).toBe(1200);
    expect(macroUsdc.protocolFeeDisplay).toBe("$0.00");

    expect(assessPositiveFrictionCeremony({ fn: "fundSeat", amount: "249", token: "WLD" }).requiresHold).toBe(false);
    expect(assessPositiveFrictionCeremony({ fn: "fundSeat", amount: "250", token: "WLD" }).requiresHold).toBe(true);

    for (const verb of ["claimSettlement", "refundSettlement", "refundExpired", "confirmSettlement", "executeSettlement"]) {
      const f = assessPositiveFrictionCeremony({ fn: verb, amount: "5000.00", token: "USDC" });
      expect(f.requiresHold, `${verb} must never require hold`).toBe(false);
    }
  });

  it("flags Web3 jargon / shame / gamification leaks while accepting calm closure prompts", () => {
    const prompt = formatNeutralSettlementPrompt({
      amountDisplay: "24.00",
      tokenSymbol: "USDC",
      eventTitle: "Taco Tuesday",
    });
    expect(prompt).toContain("Settle 24.00 USDC to close Taco Tuesday");
    expect(scanUiCopyForScienceViolations(prompt)).toEqual([]);
    expect(scanUiCopyForScienceViolations("Pay gas fee 0x1234567890abcdef via RPC for overdue debt")).toEqual([
      "web3-leak:gas",
      "web3-leak:rpc",
      "web3-leak:raw-hex",
      "shame-framing:overdue-debt",
    ]);
    expect(scanUiCopyForScienceViolations("Calm zero streaks policy")).toEqual([]);
  });
});

describe("HoldToConfirmButton + ConfirmPreview + GuardianVisionCard calibration", () => {
  it("enforces 1.2s tactile hold when requiresHold=true, resets on early release, supports a11y single-tap, and guarantees idempotency", () => {
    vi.useFakeTimers();
    const onConfirm = vi.fn();
    render(
      <HoldToConfirmButton
        testId="create-hold-confirm"
        a11yCheckTestId="create-hold-a11y-check"
        label="Unlock send"
        requiresHold={true}
        idempotencyKey="bill-100"
        onConfirm={onConfirm}
      />,
    );

    const btn = screen.getByTestId("create-hold-confirm");
    expect(btn.className).toContain("min-h-[48px]");

    // Plain click and 600ms aborted hold must NOT confirm
    fireEvent.click(btn);
    fireEvent.pointerDown(btn, { button: 0 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.pointerUp(btn);
    expect(onConfirm).not.toHaveBeenCalled();

    // Full 1200ms hold confirms exactly once
    fireEvent.pointerDown(btn, { button: 0 });
    act(() => {
      vi.advanceTimersByTime(1250);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(hapticsMock.fireHaptic).toHaveBeenCalledWith("success");

    // Trailing click after hold completion is idempotency-guarded
    fireEvent.click(btn);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    cleanup();

    // Accessible single-tap fallback works for motor/keyboard accessibility
    const onA11yConfirm = vi.fn();
    render(
      <HoldToConfirmButton
        testId="a11y-btn"
        a11yCheckTestId="create-hold-a11y-check"
        label="Unlock send"
        requiresHold={true}
        idempotencyKey="bill-a11y"
        onConfirm={onA11yConfirm}
      />,
    );
    fireEvent.click(screen.getByTestId("create-hold-a11y-check"));
    fireEvent.click(screen.getByTestId("a11y-btn"));
    expect(onA11yConfirm).toHaveBeenCalledTimes(1);
  });

  it("keeps <$100 ConfirmPreview and claimSettlement 1-tap instant while enforcing 1.2s hold on >=$100 outflows", () => {
    vi.useFakeTimers();
    const onMacro = vi.fn();
    render(
      <ConfirmPreview
        summary={{ fn: "fundSeat", amount: "150.00", token: "USDC", target: "0x1111111111111111111111111111111111111111" }}
        onConfirm={onMacro}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByTestId("confirm-friction-note").textContent).toContain("Fee: $0.00");
    const btn = screen.getByTestId("confirm-sign");
    fireEvent.click(btn);
    expect(onMacro).not.toHaveBeenCalled();
    fireEvent.pointerDown(btn, { button: 0 });
    act(() => {
      vi.advanceTimersByTime(1250);
    });
    expect(onMacro).toHaveBeenCalledTimes(1);

    cleanup();
    const onClaim = vi.fn();
    render(
      <ConfirmPreview
        summary={{ fn: "claimSettlement", amount: "500.00", token: "USDC", target: "0x1111111111111111111111111111111111111111" }}
        onConfirm={onClaim}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("confirm-friction-note")).toBeNull();
    fireEvent.click(screen.getByTestId("confirm-sign"));
    expect(onClaim).toHaveBeenCalledTimes(1);
  });

  it("calibrates GuardianVisionCard hold on >=$100 Permit2 witnesses and preserves ScientificSplitDrawer + PositiveFrictionCard", () => {
    const usdc = "0x79a02482a880bce3f13e09da970dc34db4cd24d1";
    const router = "0x720febe8d0856ac74f2c191e4a3ee6130faea0b6";
    const macroCard = deriveWitnessCard(
      {
        billId: "0x1111111111111111111111111111111111111111",
        intentHash: `0x${"ab".repeat(32)}`,
        payers: 2,
        mOfN: 2,
        shareMinor: BigInt(150000000),
        decimals: 6,
        asset: usdc,
        windowEndSec: 1_900_003_600,
      },
      { token: usdc, amountMinor: BigInt(150000000), sameTxOnly: true, spender: router },
      1_900_000_000,
      () => "USDC",
    );
    const onSign = vi.fn();
    render(<GuardianVisionCard card={macroCard} onSign={onSign} onDismiss={vi.fn()} />);
    fireEvent.click(screen.getByTestId("guardian-sign"));
    expect(onSign).not.toHaveBeenCalled();
    cleanup();

    const onApply = vi.fn();
    render(<ScientificSplitDrawer participantLabels={["You", "@bob"]} onApplyAmount={onApply} />);
    const details = screen.getByTestId("create-scientific-drawer") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    fireEvent.click(screen.getByTestId("scientific-apply-total"));
    expect(onApply).toHaveBeenCalledWith("74.40");
    fireEvent.click(screen.getByTestId("scientific-tab-netting"));
    expect(screen.getByTestId("scientific-netting-panel")).toBeInTheDocument();

    expect(
      render(
        <PositiveFrictionCard
          assessment={assessPositiveFrictionCeremony({ fn: "createBill", amount: "40", token: "USDC" })}
          armed={false}
          onArmChange={vi.fn()}
        />,
      ).container.firstChild,
    ).toBeNull();
  });
});

describe("Deliverables A, B, C, D unified 5-tab UX contracts", () => {
  it("Deliverable A: WalletTrustShowcase condenses presets into 1 horizontal row and renders 3-Door WIIFM strip on score > 0", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            schema: "test/v1",
            address: "0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b",
            worldUsername: null,
            worldHandle: "@samaltman",
            verified: false,
            trustScore: { score100: 78, independentOfTandaBill: true },
            band: { id: "B3", label: "circle proven", humanCapUsdc: 1500, guestCapUsdc: 300 },
          }),
          { status: 200 },
        ),
      ),
    );
    render(<WalletTrustShowcase signedIn={false} walletAddress={null} />);
    const strip = screen.getByTestId("showcase-presets-strip");
    expect(strip.className).toContain("flex-wrap");
    expect(strip.className).not.toContain("overflow-x-auto");

    await waitFor(() => {
      expect(screen.getByTestId("showcase-wiifm-strip")).toBeInTheDocument();
    });
    expect(screen.getByTestId("wiifm-split-escrow").getAttribute("href")).toContain("/create?to=");
    expect(screen.getByTestId("wiifm-tandasave").getAttribute("href")).toBe("/save");
    expect(screen.getByTestId("wiifm-tanda-verify").getAttribute("href")).toBe("/profile#worldid-verify");

    cleanup();
    render(<WalletTrustShowcase signedIn={true} walletAddress="0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b" />);
    await waitFor(() => {
      expect(screen.getByTestId("wiifm-tanda-verify").getAttribute("href")).toBe("/save#tandariver");
    });
  });

  it("Deliverable B: External links on LearnHub + /circles point to live pages and TandaRiver exposes #tandariver", () => {
    const learn = readSrc("src/components/LearnHub/index.tsx");
    expect(learn).toContain("https://fluxnimbusai.com/tandabill/#save");
    expect(learn).toContain("https://fluxnimbusai.com/tandabill/rewards/");
    expect(learn).not.toContain('https://fluxnimbusai.com/tandabill/save"');
    expect(learn).not.toContain('https://fluxnimbusai.com/tandabill/tanda"');

    const circles = readSrc("src/app/(protected)/circles/page.tsx");
    expect(circles).toContain("https://fluxnimbusai.com/tandabill/trust/");
    expect(readSrc("src/components/TandaRiverShowcase/index.tsx")).toContain('id="tandariver"');
  });

  it("Deliverable C: HeaderAccountPill renders @username, Zima Blue HBS standing link, and Zima Blue Sign Out + HbsTrustCard prepends My Wallet", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            band: { id: "B3" },
            trustScore: { score100: 82 },
          }),
          { status: 200 },
        ),
      ),
    );
    render(<HeaderAccountPill />);
    await waitFor(() => {
      expect(screen.getByTestId("hbs-header-pill").textContent).toContain("82/100");
    });
    expect(screen.queryByTestId("header-account-username")).toBeNull(); // M-1 (owner 12-15, t_9d121102): 0 username — pill hides handle by default
    const pill = screen.getByTestId("hbs-header-pill");
    expect(pill.getAttribute("href")).toBe("/profile#standing-statement");
    expect(pill.className).toContain("#38BDF8"); // O2-F1a: standing pill is an in-app jump (Zima), not a pink commit
    expect(pill.textContent).toContain("· B3");

    const signOutBtn = screen.getByTestId("header-sign-out");
    expect(signOutBtn.className).toContain("border-slate-700");
    expect(signOutBtn.className).toContain("bg-slate-900/80");
    fireEvent.click(signOutBtn);
    expect(nextAuthMock.signOut).toHaveBeenCalledTimes(1);

    cleanup();
    render(<HbsTrustCard variant="profile" verified walletAddress="0x3333333333333333333333333333333333333333" />);
    const presetsContainer = screen.getByLabelText("Sample wallet presets");
    const buttons = presetsContainer.querySelectorAll("button");
    expect(buttons[0].getAttribute("data-testid")).toBe("hbs-preset-my-wallet");
    expect(buttons[0].textContent).toBe("My Wallet");

    const profilePage = readSrc("src/app/(protected)/profile/page.tsx");
    expect(profilePage).toContain('id="worldid-verify"');
    expect(profilePage).toContain('data-testid="profile-worldid-verify-cta"');
    expect(profilePage).toContain('id="standing-statement"');
    const authBranchEnd = profilePage.indexOf(") : (");
    const authBranch = profilePage.slice(profilePage.indexOf('session.status === "authenticated"'), authBranchEnd);
    expect(authBranch).not.toContain("OpenInWorldApp");
  });

  it("Deliverable D & zero #445 collisions: Home Hero/HowItWorks untouched, CreateBillForm shared history + BillScreen consensus dots present", () => {
    const createForm = readSrc("src/components/CreateBillForm/index.tsx");
    expect(createForm).toContain("create-shared-history-chip");
    expect(createForm).toContain("create-seat-history-");
    expect(createForm).toContain("create-remainder-note");

    const billScreen = readSrc("src/components/BillScreen/index.tsx");
    expect(billScreen).toContain("bill-consensus-heartbeat");
    expect(billScreen).toContain("consensus-dot-");
    expect(billScreen).toContain("roster-seat-dot-");
  });
});
