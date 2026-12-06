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
  },
}));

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
    const card = deriveWitnessCard(
      {
        billId: D1_BILL,
        intentHash: "0xabc123def456",
        payers: 2,
        mOfN: 2,
        shareMinor: 1000,
        asset: USDC_480,
        windowEndSec: NOW_SEC + 72 * 3600,
      },
      {
        token: USDC_480,
        amountMinor: 1000,
        expirationSec: NOW_SEC + 300,
        spender: D1_ROUTER,
      },
      NOW_SEC,
      sym,
    );
    expect(card.block).toBeNull();
    render(<GuardianVisionCard card={card} onSign={vi.fn()} onDismiss={vi.fn()} />);
    const dl = screen.getByTestId("guardian-eip712");
    expect(dl.textContent).toContain("10.00 USDC");
    expect(dl.textContent).toContain(D1_ROUTER);
    const forbiddenLabel = "Approve" + " Witness";
    const buttons = Array.from(document.querySelectorAll("button")).map((b) => b.textContent ?? "");
    expect(buttons.some((t) => t.includes(forbiddenLabel))).toBe(false);
    expect(buttons).toContain("Looks right — sign");
  });

  it("refuses expired Permit2 signature and disables signing", () => {
    const card = deriveWitnessCard(
      {
        billId: D1_BILL,
        intentHash: "0xabc123def456",
        payers: 2,
        mOfN: 2,
        shareMinor: 1000,
        asset: USDC_480,
        windowEndSec: NOW_SEC + 72 * 3600,
      },
      {
        token: USDC_480,
        amountMinor: 1000,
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
  it("dispatches POST /api/notify with bounded copy, valid idempotency_key & no client sendNotification", async () => {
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
