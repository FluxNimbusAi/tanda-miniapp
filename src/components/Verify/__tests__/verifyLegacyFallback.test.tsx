// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { NextRequest } from "next/server";

const H = vi.hoisted(() => ({
  presetCalls: [] as unknown[],
  completions: [] as Array<Record<string, unknown>>,
}));

vi.mock("@worldcoin/idkit", () => ({
  IDKit: {
    request: vi.fn(() => ({
      preset: (p: unknown) => {
        H.presetCalls.push(p);
        const next = H.completions.shift() ?? { success: true, result: { protocol_version: "3", nonce: "n2", action: "tanda_bill_settlement", responses: [{ nullifier: "0x" + "1".repeat(64), signal_hash: "0xdead" }] } };
        return { pollUntilCompletion: async () => next };
      },
    })),
  },
  orbLegacy: vi.fn((o: { signal?: string }) => ({ type: "OrbLegacy", ...o })),
  proofOfHuman: vi.fn((o: { signal?: string }) => ({ type: "ProofOfHuman", ...o })),
}));

vi.mock("@worldcoin/mini-apps-ui-kit-react", () => ({
  Button: ({ onClick, children }: { onClick?: () => void; children?: ReactNode }) => (
    <button onClick={onClick}>{children}</button>
  ),
  LiveFeedback: ({
    label,
    state,
    children,
  }: {
    label: Record<string, string>;
    state?: string;
    children?: ReactNode;
  }) => (
    <div data-testid="live-feedback" data-state={state ?? "idle"}>
      {children}
      {state ? <span data-testid="feedback-label">{label[state]}</span> : null}
    </div>
  ),
}));

import { Verify } from "@/components/Verify";
import { PORTAL_RP_ID } from "@/lib/portalAnchors";
import { seatJoinFieldSignalHash, seatJoinSignal } from "@/lib/seatJoin";

const BILL = "0x5dbda2c3270377fa6b2552c8d09a51dcc67112ca";
const WALLET = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";

afterEach(() => {
  cleanup();
  H.presetCalls.length = 0;
  H.completions.length = 0;
  delete process.env.RP_ID;
  delete process.env.INDEX_WRITE_KEY;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("World ID Verify compatibility fallback & BN254 hashToField /api/verify-proof", () => {
  it("surfaces 1-tap Compatibility Mode button when proofOfHuman fails in World App and retries with orbLegacy({ signal })", async () => {
    const signal = seatJoinSignal(BILL, WALLET)!;
    const fieldHash = seatJoinFieldSignalHash(signal);
    H.completions.push(
      { success: false, error: "generic_error" },
      {
        success: true,
        result: {
          protocol_version: "3.0",
          nonce: "nonce-legacy-1",
          action: "tanda_bill_settlement",
          responses: [{ nullifier: "0x" + "2".repeat(64), signal_hash: fieldHash }],
        },
      },
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/rp-signature") {
          return new Response(
            JSON.stringify({
              rp_id: PORTAL_RP_ID,
              sig: "0xsig",
              nonce: "nonce-1",
              created_at: 1,
              expires_at: 9999999999,
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ success: true, granted: true }),
          { status: 200 },
        );
      }),
    );

    const onVerified = vi.fn();
    render(
      <Verify
        compact
        action="tanda_bill_settlement"
        seat={{ bill: BILL, wallet: WALLET }}
        onVerified={onVerified}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /verify with world id/i }));

    const fallbackBtn = await screen.findByTestId("verify-legacy-fallback");
    expect(H.presetCalls[0]).toEqual({ type: "ProofOfHuman", signal });
    expect(onVerified).toHaveBeenCalledWith(false);

    fireEvent.click(fallbackBtn);

    await waitFor(() =>
      expect(screen.getByTestId("feedback-label")).toHaveTextContent("Verified"),
    );
    expect(H.presetCalls[1]).toEqual({ type: "OrbLegacy", signal });
    expect(onVerified).toHaveBeenCalledWith(true);
  });

  it("/api/verify-proof accepts IDKit BN254 hashToField signal_hash, PORTAL_RP_ID fallback, and stateless grant=true", async () => {
    delete process.env.RP_ID;
    delete process.env.INDEX_WRITE_KEY;
    const { POST } = await import("@/app/api/verify-proof/route");
    const signal = `${BILL}:${WALLET}`;
    const fieldHash = seatJoinFieldSignalHash(signal);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 })),
    );

    const req = new NextRequest("http://localhost/api/verify-proof", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        rp_id: PORTAL_RP_ID,
        idkitResponse: {
          protocol_version: "3.0",
          nonce: "n1",
          action: "tanda_bill_settlement",
          responses: [{ nullifier: "0x" + "3".repeat(64), signal_hash: fieldHash }],
        },
        bill: BILL,
        wallet: WALLET,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.granted).toBe(true);
  });
});
