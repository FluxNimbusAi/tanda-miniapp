// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { toFunctionSelector, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hashNonce } from "@/auth/wallet/client-helpers";
import { PORTAL_APP_ID } from "@/lib/portalAnchors";

const TANDA_ROUTER_480 = "0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6" as Address;
const FACTORY_480 = "0x0eb13774aFc2583bb75126a8F7EdbD53B9EB3691" as Address;
const PERMIT2_ADDR = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as Address;
const USDC_480 = "0x79A02482A880bCE3F13e09Da970dC34db4CD24d1" as Address;
const WLD_480 = "0x2cFc85d8E48F8EAB294be644d9E25C3030863003" as Address;
const FLUX_BILL = "0xaf224be2244653e56bdd1cb708869b3c70cfbd02" as Address;
const NIMBUS_BILL = "0x0cDDc50B30D3f300e03324B83fDd8574F086A2fD" as Address;
const FLUX_HBA = "0x3339c511143da4c1654d6a5210A1BBACFa10e1f3" as Address;
const NIMBUS_HBA = "0x4edC9dd38117702303fB78Ab0Db8118b28cCfcD1" as Address;
const SYNTH_USER_OP = `0x${"11".repeat(32)}`;
const SYNTH_TX_HASH = `0x${"22".repeat(32)}`;
const BANNED_DASH_RE = /[\u2013\u2014]/;

// Deterministic throwaway test key for real EIP-191 SIWE signing (never holds funds)
const TEST_SIGNER = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
);

const ALLOWLISTED_TARGETS = new Set([
  TANDA_ROUTER_480.toLowerCase(),
  FACTORY_480.toLowerCase(),
  PERMIT2_ADDR.toLowerCase(),
]);

const PERMIT2_APPROVE_SEL = toFunctionSelector(
  "approve(address,address,uint160,uint48)",
);
const SIGNATURE_TRANSFER_SELS = [
  toFunctionSelector("permitTransferFrom(((address,uint256),uint256,uint256),(address,uint256),address,bytes)"),
  toFunctionSelector("permitWitnessTransferFrom(((address,uint256),uint256,uint256),(address,uint256),address,bytes32,string,bytes)"),
];

function buildSiweMessage(opts: {
  address: string;
  nonce: string;
  domain?: string;
  expirationTime?: string;
  requestId?: string;
}): string {
  const lines = [
    `${opts.domain ?? "app.tandabill.world"} wants you to sign in with your Ethereum account:`,
    opts.address,
    "",
    "Sign in to TandaBill telemetry verification.",
    "",
    `URI: https://${opts.domain ?? "app.tandabill.world"}`,
    "Version: 1",
    "Chain ID: 480",
    `Nonce: ${opts.nonce}`,
    "Issued At: 2026-12-19T06:00:00.000Z",
  ];
  if (opts.expirationTime) lines.push(`Expiration Time: ${opts.expirationTime}`);
  if (opts.requestId) lines.push(`Request ID: ${opts.requestId}`);
  return lines.join("\n");
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
  delete process.env.NEXT_PUBLIC_TANDA_ROUTER_480;
  delete process.env.MINIKIT_TX_UPSTREAM_BASE;
  delete process.env.MINIKIT_APP_ID;
  delete process.env.DEV_PORTAL_API_KEY;
  delete process.env.HMAC_SECRET_KEY;
  delete process.env.BILL_INDEX_URL;
  delete process.env.RP_ID;
  delete process.env.VERCEL;
});

describe("WAVE_WORLD_TELEMETRY_17 Surface 1: Entrypoint Allowlist and Permit2 Audit", () => {
  it("routes every client write verb strictly to allowlisted static contracts and never dynamic clones", async () => {
    process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = "480";
    process.env.NEXT_PUBLIC_TANDA_ROUTER_480 = TANDA_ROUTER_480;
    const {
      laneCreateBill,
      laneDeposit,
      laneAction,
      laneAddSeat,
      laneRefundExpired,
    } = await import("@/lib/routerWrite");

    const allOps: Array<{ label: string; to: string; data: string }> = [];

    const createUsdc = laneCreateBill(USDC_480, [FLUX_HBA, NIMBUS_HBA]);
    expect(createUsdc.ops).not.toBeNull();
    for (const op of createUsdc.ops ?? []) allOps.push({ label: "createBill:USDC", ...op });

    const createWld = laneCreateBill(WLD_480, [NIMBUS_HBA, FLUX_HBA]);
    expect(createWld.ops).not.toBeNull();
    for (const op of createWld.ops ?? []) allOps.push({ label: "createBill:WLD", ...op });

    // MiniKit v2 inWorldApp deposit uses 120s Permit2 TTL (avoiding ZeroFuseRejected) + trailing SC2 clear, no raw ERC20 approve
    const depMini = laneDeposit({
      bill: FLUX_BILL,
      token: USDC_480,
      amount: BigInt(100000),
      permit2Allowance: BigInt(0),
      nowSec: 1797660000,
      billRouter: TANDA_ROUTER_480,
      inWorldApp: true,
    });
    expect(depMini.lane).toBe("router");
    expect(depMini.ops.length).toBe(3);
    expect(depMini.ops[0].to.toLowerCase()).toBe(PERMIT2_ADDR.toLowerCase());
    expect(depMini.ops[0].data.slice(0, 10)).toBe(PERMIT2_APPROVE_SEL);
    // expiration uint48 is the final 32-byte word of PERMIT2.approve: nowSec + 120
    expect(BigInt(`0x${depMini.ops[0].data.slice(-64)}`)).toBe(BigInt(1797660120));
    expect(depMini.ops[1].to.toLowerCase()).toBe(TANDA_ROUTER_480.toLowerCase());
    expect(depMini.ops[2].to.toLowerCase()).toBe(PERMIT2_ADDR.toLowerCase());
    expect(depMini.ops[2].data.slice(0, 10)).toBe(PERMIT2_APPROVE_SEL);
    // SC2 clear leg: amount = 0 and expiration = 0
    expect(BigInt(`0x${depMini.ops[2].data.slice(-128, -64)}`)).toBe(BigInt(0));
    expect(BigInt(`0x${depMini.ops[2].data.slice(-64)}`)).toBe(BigInt(0));
    for (const op of depMini.ops) allOps.push({ label: "deposit:minikit", ...op });

    // Browser EOA deposit includes bounded TTL and targets static contracts (except ERC20 approve when allowance is 0)
    const depBrowser = laneDeposit({
      bill: NIMBUS_BILL,
      token: WLD_480,
      amount: BigInt("500000000000000000"),
      permit2Allowance: BigInt("500000000000000000"),
      nowSec: 1797660000,
      billRouter: TANDA_ROUTER_480,
      inWorldApp: false,
    });
    for (const op of depBrowser.ops) allOps.push({ label: "deposit:browser", ...op });

    const fns = [
      "addExpense",
      "initiateSettlement",
      "confirmSettlement",
      "executeSettlement",
      "claimSettlement",
      "refundSettlement",
    ] as const;
    for (const fn of fns) {
      const r = laneAction(FLUX_BILL, fn, BigInt(0), TANDA_ROUTER_480);
      expect(r.ops).not.toBeNull();
      for (const op of r.ops ?? []) allOps.push({ label: `action:${fn}`, ...op });
    }

    const addSeat = laneAddSeat(FLUX_BILL, NIMBUS_HBA, TANDA_ROUTER_480);
    for (const op of addSeat.ops) allOps.push({ label: "addSeat", ...op });

    const rescue = laneRefundExpired(FLUX_BILL, TANDA_ROUTER_480);
    allOps.push({ label: "refundExpired", ...rescue });

    for (const op of allOps) {
      const toL = op.to.toLowerCase();
      expect(toL, `${op.label} targeted dynamic clone`).not.toBe(FLUX_BILL.toLowerCase());
      expect(toL, `${op.label} targeted dynamic clone`).not.toBe(NIMBUS_BILL.toLowerCase());
      expect(ALLOWLISTED_TARGETS.has(toL), `${op.label} target ${op.to} not allowlisted`).toBe(true);
      const sel = op.data.slice(0, 10);
      for (const sigSel of SIGNATURE_TRANSFER_SELS) {
        expect(sel, `${op.label} used deprecated SignatureTransfer selector`).not.toBe(sigSel);
      }
    }
  });
});

describe("WAVE_WORLD_TELEMETRY_17 Surface 2: userOpHash Bridge and Law S0 Error Narration", () => {
  it("resolves userOpHash through /api/v2/minikit/transaction instead of calling EVM RPC receipt", async () => {
    const { pollWriteConfirmation } = await import("@/lib/world/hooks");
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes(`/api/v2/minikit/transaction/${SYNTH_USER_OP}`)) {
        return new Response(
          JSON.stringify({ status: "completed", transaction_hash: SYNTH_TX_HASH }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      throw new Error(`unexpected URL ${url}`);
    };

    const res = await pollWriteConfirmation(
      { ok: true, hash: SYNTH_USER_OP, lane: "minikit" },
      { fetchImpl, intervalMs: 5, timeoutMs: 200 },
    );
    expect(res).toEqual({
      confirmed: true,
      txHash: SYNTH_TX_HASH,
      via: "minikit_relayer",
    });
    expect(calls).toEqual([`/api/v2/minikit/transaction/${SYNTH_USER_OP}`]);
  });

  it("queries Portal v2 /minikit/transaction with app_id and type=transaction and attaches sanitized debug info on failure", async () => {
    process.env.MINIKIT_TX_UPSTREAM_BASE = "https://developer.world.org/api/v2/minikit/transaction";
    process.env.MINIKIT_APP_ID = PORTAL_APP_ID;
    process.env.DEV_PORTAL_API_KEY = "sk_test_never_leak";

    const seen: Array<{ url: string; auth: string | null }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        const h = new Headers(init?.headers);
        seen.push({ url, auth: h.get("authorization") });
        if (url.includes("/transaction/debug")) {
          return new Response(
            JSON.stringify({
              transactions: [
                {
                  userOpHash: SYNTH_USER_OP,
                  simulationError: "ForeignRouter()",
                  debugUrl: "https://dashboard.tenderly.co/tx/world/123",
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ status: "failed", error_code: "simulation_failed" }),
          { status: 200 },
        );
      }),
    );

    const { GET } = await import("@/app/api/v2/minikit/transaction/[hash]/route");
    const res = (await GET({} as NextRequest, {
      params: Promise.resolve({ hash: SYNTH_USER_OP }),
    })) as unknown as Response;
    const body = (await res.json()) as Record<string, unknown>;

    expect(res.status).toBe(200);
    expect(seen[0].url).toBe(
      `https://developer.world.org/api/v2/minikit/transaction/${SYNTH_USER_OP}?app_id=${PORTAL_APP_ID}&type=transaction`,
    );
    expect(seen[0].auth).toBe("Bearer sk_test_never_leak");
    expect(body.debug).toEqual({
      simulationError: "ForeignRouter()",
      debugUrl: "https://dashboard.tenderly.co/tx/world/123",
    });
    expect(JSON.stringify(body)).not.toContain("sk_test_never_leak");
  });

  it("narrates MiniKit v2 error codes cleanly with zero Unicode prose dashes", async () => {
    const { classifyTxError, narrateTxError } = await import("@/lib/txErrorNarrator");
    const cases: Array<[string, string]> = [
      ["invalid_contract", "invalid_contract"],
      ["simulation_failed", "simulation_failed"],
      ["permitted_amount_exceeds_slippage", "permit_deadline_too_long"],
      ["daily_tx_limit_reached", "daily_limit"],
      ["user rejected the transaction", "user_rejected"],
    ];
    for (const [raw, kind] of cases) {
      expect(classifyTxError(raw)).toBe(kind);
      const sentence = narrateTxError(raw);
      expect(sentence.length).toBeGreaterThan(15);
      expect(sentence).not.toMatch(BANNED_DASH_RE);
    }
  });
});

describe("WAVE_WORLD_TELEMETRY_17 Surface 3: minBlock Sticky Read-After-Write Gating", () => {
  it("retries /api/settlements until as_of_block reaches requested minBlock and rejects invalid minBlock", async () => {
    let calls = 0;
    vi.doMock("@/lib/chainBill", () => ({
      clearExpiredRescueMemo: vi.fn(),
      findExpiredRescueOnChain: vi.fn(async () => ({
        found: false,
        hasPulledRefund: false,
        paidTotal: BigInt(0),
        block: null,
        txHash: null,
      })),
      readChainBill: vi.fn(async () => {
        calls += 1;
        return {
          as_of_block: calls === 1 ? 39162899 : 39162901,
          core: { escrow_balance: "100000" },
          settlements: [],
          events: [],
          seats: [],
        };
      }),
    }));
    vi.doMock("@/lib/snapshot", () => ({
      loadSnapshot: vi.fn(async () => null),
    }));

    const { GET } = await import("@/app/api/settlements/route");

    const badReq = {
      nextUrl: new URL(`http://localhost/api/settlements?bill=${FLUX_BILL}&minBlock=abc`),
    } as NextRequest;
    const badRes = (await GET(badReq)) as unknown as Response;
    expect(badRes.status).toBe(400);

    const okReq = {
      nextUrl: new URL(`http://localhost/api/settlements?bill=${FLUX_BILL}&minBlock=39162900`),
    } as NextRequest;
    const okRes = (await GET(okReq)) as unknown as Response;
    const okBody = (await okRes.json()) as Record<string, unknown>;
    expect(okRes.status).toBe(200);
    expect(calls).toBe(2);
    expect(okBody.as_of_block).toBe(39162901);
    expect(okBody.requestedMinBlock).toBe(39162900);
    expect(okBody.minBlockSatisfied).toBe(true);
  });

  it("retries /api/live-status until blockNumber reaches requested minBlock and rejects invalid minBlock", async () => {
    process.env.BILL_INDEX_URL = "http://127.0.0.1:1";
    let blockCalls = 0;
    vi.doMock("@/lib/snapshot", () => ({
      loadSnapshot: vi.fn(async () => null),
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("127.0.0.1:1")) throw new Error("offline");
        const payload = JSON.parse(String(init?.body ?? "{}")) as { method?: string };
        if (payload.method === "eth_blockNumber") {
          blockCalls += 1;
          const blk = blockCalls === 1 ? 39162898 : 39162905;
          return new Response(JSON.stringify({ result: `0x${blk.toString(16)}` }), { status: 200 });
        }
        return new Response(JSON.stringify({ result: [] }), { status: 200 });
      }),
    );

    const { GET } = await import("@/app/api/live-status/route");
    const badRes = (await GET({
      nextUrl: new URL("http://localhost/api/live?minBlock=0"),
    } as NextRequest)) as unknown as Response;
    expect(badRes.status).toBe(400);

    const okRes = (await GET({
      nextUrl: new URL("http://localhost/api/live?minBlock=39162900"),
    } as NextRequest)) as unknown as Response;
    const okBody = (await okRes.json()) as Record<string, unknown>;
    expect(okRes.status).toBe(200);
    expect(blockCalls).toBe(2);
    expect(okBody.blockNumber).toBe(39162905);
    expect(okBody.requestedMinBlock).toBe(39162900);
    expect(okBody.minBlockSatisfied).toBe(true);
  });
});

describe("WAVE_WORLD_TELEMETRY_17 Surface 4: SIWE, Username Timeout, and Proof Isolation", () => {
  it("mints >=8 char alphanumeric nonces via /api/auth/nonce and enforces valid/replay/expired/requestId via /api/complete-siwe", async () => {
    process.env.HMAC_SECRET_KEY = "telemetry_test_secret_key_for_unit_tests";
    const { GET: getNonce } = await import("@/app/api/auth/nonce/route");
    const { POST: completeSiwe } = await import("@/app/api/complete-siwe/route");
    const { resetConsumedNoncesForTesting } = await import("@/auth/authorize");
    resetConsumedNoncesForTesting();

    const nonceRes = (await getNonce()) as unknown as Response;
    expect(nonceRes.status).toBe(200);
    const { nonce, signedNonce } = (await nonceRes.json()) as {
      nonce: string;
      signedNonce: string;
    };
    expect(nonce).toMatch(/^[a-zA-Z0-9]{8,}$/);
    expect(signedNonce).toBe(hashNonce({ nonce }));

    // 1. Valid SIWE with matching requestId
    const validMsg = buildSiweMessage({
      address: TEST_SIGNER.address,
      nonce,
      expirationTime: new Date(Date.now() + 600_000).toISOString(),
      requestId: "req-telemetry-17",
    });
    const validSig = await TEST_SIGNER.signMessage({ message: validMsg });
    const okRes = (await completeSiwe(
      new Request("http://localhost/api/complete-siwe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          nonce,
          signedNonce,
          requestId: "req-telemetry-17",
          payload: {
            status: "success",
            address: TEST_SIGNER.address,
            version: 1,
            message: validMsg,
            signature: validSig,
          },
        }),
      }) as unknown as NextRequest,
    )) as unknown as Response;
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as { isValid: boolean; address: string };
    expect(okBody.isValid).toBe(true);
    expect(okBody.address.toLowerCase()).toBe(TEST_SIGNER.address.toLowerCase());

    // 2. Replay of the same consumed nonce fails closed with 401
    const replayRes = (await completeSiwe(
      new Request("http://localhost/api/complete-siwe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          nonce,
          signedNonce,
          requestId: "req-telemetry-17",
          payload: {
            status: "success",
            address: TEST_SIGNER.address,
            version: 1,
            message: validMsg,
            signature: validSig,
          },
        }),
      }) as unknown as NextRequest,
    )) as unknown as Response;
    expect(replayRes.status).toBe(401);

    // 3. Expired SIWE fails closed with 401
    const n2 = "freshnonce123456";
    const s2 = hashNonce({ nonce: n2 });
    const expMsg = buildSiweMessage({
      address: TEST_SIGNER.address,
      nonce: n2,
      expirationTime: "2020-01-01T00:00:00.000Z",
    });
    const expSig = await TEST_SIGNER.signMessage({ message: expMsg });
    const expRes = (await completeSiwe(
      new Request("http://localhost/api/complete-siwe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          nonce: n2,
          signedNonce: s2,
          payload: {
            status: "success",
            address: TEST_SIGNER.address,
            version: 1,
            message: expMsg,
            signature: expSig,
          },
        }),
      }) as unknown as NextRequest,
    )) as unknown as Response;
    expect(expRes.status).toBe(401);

    // 4. Request ID mismatch fails closed with 401
    const n3 = "reqmismatch98765";
    const s3 = hashNonce({ nonce: n3 });
    const reqMsg = buildSiweMessage({
      address: TEST_SIGNER.address,
      nonce: n3,
      requestId: "req-actual",
    });
    const reqSig = await TEST_SIGNER.signMessage({ message: reqMsg });
    const mismatchRes = (await completeSiwe(
      new Request("http://localhost/api/complete-siwe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          nonce: n3,
          signedNonce: s3,
          requestId: "req-expected",
          payload: {
            status: "success",
            address: TEST_SIGNER.address,
            version: 1,
            message: reqMsg,
            signature: reqSig,
          },
        }),
      }) as unknown as NextRequest,
    )) as unknown as Response;
    expect(mismatchRes.status).toBe(401);

    // 5. Malformed JSON returns 400
    const badJsonRes = (await completeSiwe(
      new Request("http://localhost/api/complete-siwe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{bad-json",
      }) as unknown as NextRequest,
    )) as unknown as Response;
    expect(badJsonRes.status).toBe(400);
  });

  it("maps usernames.worldcoin.org abort timeout cleanly without poisoning cache", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const err = new Error("aborted");
        err.name = "AbortError";
        throw err;
      }),
    );
    const { resolveHandle, UsernameServiceError } = await import("@/lib/worldUsernames");
    await expect(resolveHandle("slowuser")).rejects.toMatchObject({
      name: UsernameServiceError.name,
      code: "timeout",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ username: "slowuser", address: FLUX_HBA }),
          { status: 200 },
        ),
      ),
    );
    const recovered = await resolveHandle("slowuser");
    expect(recovered?.address).toBe(FLUX_HBA);
  });

  it("fails closed on /api/verify-proof when action mismatches or portal rejects proof", async () => {
    process.env.VERCEL = "1";
    const { POST } = await import("@/app/api/verify-proof/route");
    const { PORTAL_RP_ID } = await import("@/lib/portalAnchors");

    const badActionRes = (await POST(
      new Request("http://localhost/api/verify-proof", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rp_id: PORTAL_RP_ID,
          action: "evil_unrelated_action",
          idkitResponse: { action: "evil_unrelated_action" },
        }),
      }) as unknown as NextRequest,
    )) as unknown as Response;
    expect(badActionRes.status).toBe(400);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ code: "invalid_proof" }), { status: 400 }),
      ),
    );
    const portalRejectRes = (await POST(
      new Request("http://localhost/api/verify-proof", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rp_id: PORTAL_RP_ID,
          action: "tanda_bill_settlement",
          idkitResponse: { action: "tanda_bill_settlement", responses: [] },
        }),
      }) as unknown as NextRequest,
    )) as unknown as Response;
    expect(portalRejectRes.status).toBe(400);
  });
});
