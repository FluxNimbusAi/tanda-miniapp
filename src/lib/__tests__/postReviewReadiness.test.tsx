// @vitest-environment jsdom
// Post-Review Readiness unified suite (Crown Jewels LiveReceipt + GuardianVision EIP-712 +
// server-only /api/notify PingUnfundedSeat + D1 refundExpired factory.callBill rescue).
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { decodeFunctionData, encodeFunctionData, getAddress, type Abi } from "viem";

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInstalled: vi.fn(() => true),
    getPermissions: vi.fn(async () => ({
      data: { status: "success", permissions: { notifications: true } },
    })),
    share: vi.fn(),
    sendHapticFeedback: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: "authenticated",
    data: { user: { walletAddress: "0x1111111111111111111111111111111111111111" } },
  }),
}));
vi.mock("@/components/TxLane", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/TxLane")>();
  return { ...actual, sendOps: vi.fn() };
});
vi.mock("@/components/SettlementTimeline", () => ({
  SettlementTimeline: ({ bill }: { bill: string }) => (
    <div data-testid="settlement-timeline" data-bill={bill} />
  ),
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
vi.mock("@/lib/worldUsernames", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/worldUsernames")>();
  return { ...actual, resolveHandle: vi.fn(async () => null) };
});
vi.mock("@worldcoin/mini-apps-ui-kit-react", () => ({
  Button: ({
    onClick,
    children,
  }: {
    onClick: () => void;
    children: React.ReactNode;
  }) => <button onClick={onClick}>{children}</button>,
}));

import { CreateBillForm } from "@/components/CreateBillForm";
import { BillScreen } from "@/components/BillScreen";
import { parseIntent } from "@/lib/intentParser";
import { LiveReceipt } from "@/components/LiveReceipt";
import { deriveWitnessCard } from "@/lib/guardianCard";
import { GuardianVisionCard } from "@/components/GuardianVision";
import { PingUnfundedSeat } from "@/components/BillScreen/PingUnfunded";
import { laneRefundExpired } from "@/lib/routerWrite";
import { refundExpiredCallBillData } from "@/lib/world/hooks";
import { refundExpiredLeg } from "@/lib/routerBundle";
import { DEPLOY_STATE } from "@/config/deployState";
import FactoryABI from "@/abi/TandaBillFactory.json";
import TandaBillV2ABI from "@/abi/TandaBillV2.json";

const D1_BILL = "0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe";
const D1_ROUTER = getAddress("0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6");
const USDC_480 = "0x79a02482a880bce3f13e09da970dc34db4cd24d1";
const NOW_MS = Date.UTC(2026, 11, 6, 18, 0, 0);
const NOW_SEC = Math.floor(NOW_MS / 1000);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Crown Jewel C: LiveReceipt ('You said -> We did') + canonical parseIntent", () => {
  it("renders draft echo lines and tier badge cleanly", () => {
    const draft = parseIntent("split lunch 4 ways, everyone paid about 24 usd", { nowMs: NOW_MS });
    render(<LiveReceipt draft={draft} />);
    expect(screen.getByTestId("live-receipt")).toBeTruthy();
    expect(screen.getByTestId("live-receipt-tier").textContent).toContain("Tier 1");
    expect(screen.getByTestId("live-receipt-what").textContent).toContain("24.00 USDC");
    expect(screen.getByTestId("live-receipt-window").textContent).toContain("pull 100% back");
  });

  it("surfaces ambiguity chip when a rewards token appears and excludes it from settlement", () => {
    const onResolve = vi.fn();
    const draft = parseIntent("split 60 usd, pay me back in $TANDA", { nowMs: NOW_MS });
    expect(draft.assetHint).toBe("USDC");
    render(<LiveReceipt draft={draft} onResolveAmbiguity={onResolve} />);
    const chips = screen.getAllByTestId("live-receipt-ambiguity");
    expect(chips[0].textContent).toContain("never settles");
    fireEvent.click(chips[0]);
    expect(onResolve).toHaveBeenCalledTimes(1);
  });
});

describe("Crown Jewel B: GuardianVision EIP-712 witness fields + fail-closed refusals", () => {
  const sym = (a: string) => (a.toLowerCase() === USDC_480 ? "USDC" : undefined);

  it("renders explicit EIP-712 Permit2 fields without any unauthorized second approve button", () => {
    render(
      <GuardianVisionCard
        card={deriveWitnessCard(
          {
            billId: D1_BILL,
            intentHash: "0xabc123def456",
            payers: 2,
            mOfN: 2,
            shareMinor: 10_000_000,
            decimals: 6,
            asset: USDC_480,
            windowEndSec: NOW_SEC + 72 * 3600,
          },
          {
            token: USDC_480,
            amountMinor: 10_000_000,
            expirationSec: NOW_SEC + 300,
            spender: D1_ROUTER,
          },
          NOW_SEC,
          sym,
        )}
        onSign={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByTestId("guardian-plain-ttl").textContent).toContain("Exact-amount approval");
    const dl = screen.getByTestId("guardian-eip712");
    expect(dl.textContent).toContain("10.00 USDC");
    expect(dl.textContent).toContain(D1_ROUTER);
    const forbiddenLabel = "Approve" + " Witness";
    const buttons = Array.from(document.querySelectorAll("button")).map((b) => b.textContent ?? "");
    expect(buttons.some((t) => t.includes(forbiddenLabel))).toBe(false);
    expect(buttons).toContain("Looks right — sign");
    const signBtn = screen.getByText("Looks right — sign");
    expect(signBtn.getAttribute("data-cta")).not.toBeNull();
  });

  it("refuses expired Permit2 signature and disables signing", () => {
    const card = deriveWitnessCard(
      {
        billId: D1_BILL,
        intentHash: "0xabc123def456",
        payers: 2,
        mOfN: 2,
        shareMinor: 10_000_000,
        decimals: 6,
        asset: USDC_480,
        windowEndSec: NOW_SEC + 72 * 3600,
      },
      {
        token: USDC_480,
        amountMinor: 10_000_000,
        expirationSec: NOW_SEC - 1,
        spender: D1_ROUTER,
      },
      NOW_SEC,
      sym,
    );
    expect(card.block).toContain("expired");
    render(<GuardianVisionCard card={card} onSign={vi.fn()} onDismiss={vi.fn()} />);
    expect(screen.getByTestId("guardian-refusal").textContent).toContain("expired");
    expect(screen.queryByText("Looks right — sign")).toBeNull();
  });
});

describe("Crown Jewel A: server-only /api/notify via PingUnfundedSeat", () => {
  it("dispatches POST /api/notify with bounded copy, engages cooldown, and surfaces share-sheet fallback if permissions false", async () => {
    const { MiniKit } = await import("@worldcoin/minikit-js");
    vi.mocked(MiniKit.getPermissions).mockResolvedValueOnce({
      data: { status: "success", permissions: { notifications: false } },
    } as never);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(
      <PingUnfundedSeat
        seatLabel="@friend"
        billAddress={D1_BILL}
        seatWallet="0xdb96ca9fbccd91defc27f3b3fd998c9d56ae22ac"
        state="live"
        seatFunded={false}
        isSelf={false}
        viewerIsMember={true}
        lastPingMs={null}
        nowMs={NOW_MS}
      />,
    );
    fireEvent.click(screen.getByTestId("ping-seat"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/notify");
    const body = JSON.parse(String(init.body)) as {
      wallet_addresses: string[];
      mini_app_path: string;
      idempotency_key: string;
      localisations: Array<{ language: string; title: string; message: string }>;
    };
    expect(body.wallet_addresses).toEqual(["0xdb96ca9fbccd91defc27f3b3fd998c9d56ae22ac"]);
    expect(body.mini_app_path).toBe(`/bills/${D1_BILL}?src=n2a`);
    expect(body.idempotency_key).toMatch(/^[A-Za-z0-9:._-]{8,128}$/);
    expect(body.localisations[0].title.length).toBeLessThanOrEqual(72);
    expect(body.localisations[0].message.length).toBeLessThanOrEqual(280);
    await waitFor(() => {
      const btn = screen.getByTestId("ping-seat") as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
      expect(btn.textContent).toContain("10 min");
      expect(screen.getByTestId("ping-share-fallback")).toBeTruthy();
    });
  });

  it("enforces 10-minute cooldown lock on UI button", () => {
    render(
      <PingUnfundedSeat
        seatLabel="@friend"
        billAddress={D1_BILL}
        seatWallet="0xdb96ca9fbccd91defc27f3b3fd998c9d56ae22ac"
        state="live"
        seatFunded={false}
        isSelf={false}
        viewerIsMember={true}
        lastPingMs={NOW_MS - 120_000}
        nowMs={NOW_MS}
      />,
    );
    const btn = screen.getByTestId("ping-seat") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toContain("8 min");
  });
});

describe("D1 refundExpired() rescue via factory.callBill + router leg + ABI", () => {
  it("encodes factory.callBill(D1, refundExpired()) and preserves TandaRouter D1 calldata", () => {
    const leg = laneRefundExpired(D1_BILL as `0x${string}`);
    const op = refundExpiredCallBillData(D1_BILL as `0x${string}`);
    expect(op.to.toLowerCase()).toBe(DEPLOY_STATE.factory.toLowerCase());
    expect(leg.to.toLowerCase()).toBe(DEPLOY_STATE.factory.toLowerCase());
    expect(leg.data).toBe(op.data);

    const decoded = decodeFunctionData({
      abi: FactoryABI as unknown as Abi,
      data: op.data as `0x${string}`,
    });
    expect(decoded.functionName).toBe("callBill");
    const [targetBill, innerData] = decoded.args as [`0x${string}`, `0x${string}`];
    expect(targetBill.toLowerCase()).toBe(D1_BILL);
    expect(innerData).toBe(
      encodeFunctionData({ abi: TandaBillV2ABI as unknown as Abi, functionName: "refundExpired" }),
    );
    expect(innerData).toBe("0xfd0661c4");

    const routerLeg = refundExpiredLeg(D1_ROUTER, D1_BILL as `0x${string}`);
    expect(routerLeg.data).toBe(
      "0x7cb03519000000000000000000000000fc584eb1e11f32bd9794ff5cac67486d6e33e7fe",
    );
  });

  it("exposes refundExpired() and expiresAt() on TandaBillV2 ABI", () => {
    const names = (TandaBillV2ABI as Array<{ name?: string; type?: string }>)
      .filter((x) => x.type === "function")
      .map((x) => x.name);
    expect(names).toContain("refundExpired");
    expect(names).toContain("expiresAt");
  });
});

describe("V3Guru Post-Freeze Wiring: WLD 18-dec + Mounted Crown Jewels", () => {
  const WLD_480 = "0x2cfc85d8e48f8eab294be644d9e25c3030863003";

  it("formats 18-decimal WLD BigInt wei cleanly in deriveWitnessCard", () => {
    const card = deriveWitnessCard(
      {
        billId: D1_BILL,
        intentHash: "0xabc123def456",
        payers: 2,
        mOfN: 2,
        shareMinor: BigInt("1500000000000000000"),
        decimals: 18,
        asset: WLD_480,
        windowEndSec: NOW_SEC + 72 * 3600,
      },
      {
        token: WLD_480,
        amountMinor: BigInt("1500000000000000000"),
        expirationSec: NOW_SEC + 300,
        spender: D1_ROUTER,
      },
      NOW_SEC,
      (addr) => (addr.toLowerCase() === WLD_480 ? "WLD" : undefined),
    );
    expect(card.block).toBeNull();
    expect(card.what).toContain("1.50 WLD");
    expect(card.eip712?.symbol).toBe("WLD");
    expect(card.eip712?.amountCeiling).toBe("1.50");
  });

  it("CreateBillForm mounts LiveReceipt live when typing plain English in note", () => {
    render(<CreateBillForm />);
    expect(screen.queryByTestId("live-receipt")).toBeNull();
    fireEvent.change(screen.getByTestId("create-note"), {
      target: { value: "split lunch 4 ways, everyone paid 24 usd" },
    });
    expect(screen.getByTestId("live-receipt")).toBeTruthy();
    expect(screen.getByTestId("live-receipt-what").textContent).toContain("24.00 USDC");
  });

  it("BillScreen mounts PingUnfundedSeat and intercepts fund clicks with GuardianVisionCard", async () => {
    const liveNow = Math.floor(Date.now() / 1000);
    const peer = "0x2222222222222222222222222222222222222222";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        if (String(url).startsWith("/api/bill-status")) {
          return new Response(
            JSON.stringify({
              exists: true,
              state: "draft",
              amount_units: "0",
              settled_units: 0,
              token: DEPLOY_STATE.usdc,
              decimals: 6,
              initiated: false,
              executable: false,
              refundable: false,
              claimable: false,
              active_seats: 2,
              seat_wallets: ["0x1111111111111111111111111111111111111111", peer],
              funded_wallets: ["0x1111111111111111111111111111111111111111"],
              expires_at: liveNow + 72 * 3600,
              max_hold: 72 * 3600,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ events: [], grants: {} }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    render(<BillScreen billId={D1_BILL} />);
    await waitFor(() => {
      expect(screen.getByTestId("bill-unfunded-seats")).toBeTruthy();
    });
    expect(screen.getByTestId("ping-seat")).toBeTruthy();

    fireEvent.change(screen.getByTestId("amount-fund"), { target: { value: "25" } });
    fireEvent.click(screen.getByTestId("action-fund"));

    await waitFor(() => {
      expect(screen.getByTestId("guardian-eip712")).toBeTruthy();
    });
    expect(screen.getByTestId("guardian-eip712").textContent).toContain("25.00");
    expect(screen.getByText("Looks right — sign")).toBeTruthy();
  });

  it("BillScreen renders hold-countdown open & dispatches laneRefundExpired via refund-1tap on expired uninitiated bill", async () => {
    const liveNow = Math.floor(Date.now() / 1000);
    const { sendOps } = await import("@/components/TxLane");
    vi.mocked(sendOps).mockResolvedValueOnce({ ok: true, hash: "0xdeadbeef" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        if (String(url).startsWith("/api/bill-status")) {
          return new Response(
            JSON.stringify({
              exists: true,
              state: "funded",
              amount_units: "100000",
              settled_units: 0,
              token: DEPLOY_STATE.usdc,
              decimals: 6,
              initiated: false,
              initiated_at: null,
              max_hold: null,
              expires_at: liveNow - 15,
              settled: false,
              refunded: false,
              executable: false,
              refundable: false,
              claimable: false,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ events: [], grants: {} }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    render(<BillScreen billId={D1_BILL} />);
    await waitFor(() => {
      expect(screen.getByTestId("refund-1tap")).toBeTruthy();
    });
    expect(screen.getByTestId("hold-countdown").textContent).toContain(
      "Refund door is open.",
    );

    fireEvent.click(screen.getByTestId("refund-1tap"));
    await waitFor(() => {
      expect(screen.getByTestId("confirm-preview")).toBeTruthy();
    });
    expect(screen.getByTestId("confirm-preview").textContent).toContain(
      "Refund the expired bill escrow back to each payer",
    );

    fireEvent.click(screen.getByTestId("confirm-sign"));
    await waitFor(() => {
      expect(vi.mocked(sendOps)).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(sendOps)).toHaveBeenCalledWith([laneRefundExpired(D1_BILL)]);
  });

  it("BillScreen renders refunded D1 receipt accurately without refund-1tap or open write CTAs", async () => {
    const liveNow = Math.floor(Date.now() / 1000);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        if (String(url).startsWith("/api/bill-status")) {
          return new Response(
            JSON.stringify({
              exists: true,
              state: "refunded",
              amount_units: "0",
              settled_units: 0,
              token: DEPLOY_STATE.usdc,
              decimals: 6,
              initiated: false,
              initiated_at: null,
              max_hold: 72 * 3600,
              expires_at: liveNow - 100,
              settled: false,
              refunded: true,
              executable: false,
              refundable: false,
              claimable: false,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            events: [
              { event: "EscrowFunded", block: 38666680, synthetic: true },
              { event: "ExpiredRescueCompleted", block: 38666680, synthetic: true },
            ],
            grants: {},
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    render(<BillScreen billId={D1_BILL} />);
    await waitFor(() => {
      expect(screen.getByTestId("bill-state").textContent).toContain(
        "Refunded via 72h self-rescue",
      );
    });
    expect(screen.getByTestId("bill-money").textContent).toContain(
      "Returned in full via 72h self-rescue",
    );
    expect(screen.getByTestId("bill-what-next").textContent).toContain(
      "zero TandaHBS penalty",
    );
    expect(screen.queryByTestId("refund-1tap")).toBeNull();
    expect(screen.queryByTestId("action-fund")).toBeNull();
    expect(screen.getByTestId("closed-receipt-proof")).toBeTruthy();
    expect(screen.getByTestId("closed-receipt-og").getAttribute("href")).toContain(
      `/api/og?bill=${getAddress(D1_BILL)}`,
    );
    expect(screen.getByTestId("closed-receipt-qr").innerHTML).toContain("<svg");
    expect(screen.getByTestId("closed-receipt-invite-link").getAttribute("href")).toContain(
      "/welcome?door=both",
    );
    const copyBtn = screen.getByTestId("closed-receipt-copy");
    fireEvent.click(copyBtn);
    expect(copyBtn.textContent).toContain("Proof link copied");
  });

  it("CreateBillForm applies parsed LiveReceipt USDC amount in 1 tap and displays live TandaHBS comfort", async () => {
    render(<CreateBillForm />);
    fireEvent.change(screen.getByTestId("create-note"), {
      target: { value: "Dinner 24 usd split 4 ways" },
    });
    const applyBtn = await screen.findByTestId("live-receipt-apply");
    expect(applyBtn.textContent).toContain("24.00 USDC");
    fireEvent.click(applyBtn);

    expect((screen.getByTestId("create-amount") as HTMLInputElement).value).toBe("24.00");
    await waitFor(() => {
      expect(screen.getByTestId("create-hbs-comfort").textContent).toContain(
        "Within B1",
      );
    });
  });
});
