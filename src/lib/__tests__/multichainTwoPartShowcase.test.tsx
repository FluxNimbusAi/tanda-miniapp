// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { NextRequest } from "next/server";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { evaluateMultichainAndTwoPart } from "@/lib/multichainTrustEngine";
import { GET as getHbsStanding } from "@/app/api/hbs-standing/route";
import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { resetStandingQuotaForTests } from "@/lib/standingQuota";

function makeReq(params: string, headersInit?: Record<string, string>): NextRequest {
  return {
    nextUrl: { searchParams: new URLSearchParams(params) },
    headers: new Headers(headersInit),
  } as unknown as NextRequest;
}

afterEach(() => {
  cleanup();
  resetStandingQuotaForTests();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("TandaHBS v2.0 Two-Part Multi-Chain Engine & Home Showcase", () => {
  it("computes high independent 6-chain Trust Score (75+) for healthy EVM wallet with 0 TandaBill bills while keeping PoH gated at B1", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const s = String(url);
        if (s.includes("worldchain")) {
          return new Response(
            JSON.stringify([
              { jsonrpc: "2.0", id: 1, result: "0x2a" },
              { jsonrpc: "2.0", id: 2, result: "0x" },
              { jsonrpc: "2.0", id: 3, result: "0xde0b6b3a7640000" },
              { jsonrpc: "2.0", id: 4, result: "0x5f5e100" },
              { jsonrpc: "2.0", id: 5, result: "0xde0b6b3a7640000" },
              { jsonrpc: "2.0", id: 6, result: "0x10" },
              { jsonrpc: "2.0", id: 7, result: "0x20" },
            ]),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify([
            { jsonrpc: "2.0", id: 1, result: "0x1f4" },
            { jsonrpc: "2.0", id: 2, result: "0x" },
            { jsonrpc: "2.0", id: 3, result: "0xde0b6b3a7640000" },
            { jsonrpc: "2.0", id: 4, result: "0x5f5e100" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    const res = await evaluateMultichainAndTwoPart({
      address: "0x3333333333333333333333333333333333333333",
      verified: false,
      founderExcluded: false,
      bandId: "B1",
      settledBills: 0,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 0,
      billsTotal: 0,
      worldUsername: null,
    });

    expect(res.trustScore.independentOfTandaBill).toBe(true);
    expect(res.trustScore.classification).toBe("normal_use");
    expect(res.trustScore.score100).toBeGreaterThanOrEqual(75);
    expect(res.twoPartScore.part1WalletUsage.subcategories).toHaveLength(4);
    expect(res.twoPartScore.part2TandaBillUsage.subcategories).toHaveLength(4);
    expect(res.twoPartScore.part2TandaBillUsage.status).toBe("uninitiated");
    expect(res.internalRewards.internalBand).toBe("B1");
    expect(res.internalRewards.pohNonBypassEnforced).toBe(true);
    expect(res.internalRewards.earnToBurnBound).toBe(2.4);
    expect(res.multichainScan.chainsScanned).toBe(6);
    expect(res.multichainScan.chainsActive).toBe(6);

    const serialized = JSON.stringify(res);
    for (const secretKey of [
      "part1_subweights",
      "part1_params",
      "part2_subweights",
      "part2_params",
      "internal_composite_weights",
      "class_weights",
    ]) {
      expect(serialized).not.toContain(secretKey);
    }
  });

  it("exposes twoPartScore and internalRewards cleanly in GET /api/hbs-standing and renders WalletTrustShowcase", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const u = String(input);
        if (u.startsWith("/api/hbs-standing")) {
          const qs = u.split("?")[1] || "";
          return getHbsStanding(makeReq(qs, { "x-forwarded-for": "198.51.100.42" }));
        }
        if (u.includes("usernames.worldcoin.org")) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        if (u.includes("/api/bills-for") || u.includes("bill_snapshot")) {
          return new Response(
            JSON.stringify({
              bills: [
                { bill_id: "0xc0901cfd785c31dcb7c4f93620f46ead11910222", status: "executed", counterparty: "0xf76b2c6ea85c30ef3562b471a1e33c8d57786d5f" },
                { bill_id: "0xabe5154c7dab3ef075abf656f4becabbd554208e", status: "executed", counterparty: "0xdb96ca9fbccd91defc27f3b3fd998c9d56ae22ac" },
                { bill_id: "0xb9004d09003b1be5ee6d0d6d5a9f2781a956283f", status: "executed", counterparty: "0xdb96ca9fbccd91defc27f3b3fd998c9d56ae22ac" },
              ],
            }),
            { status: 200 },
          );
        }
        const rawBody = typeof init?.body === "string" ? init.body : "";
        const parsed = rawBody ? (JSON.parse(rawBody) as Array<{ id?: number; method?: string }> | { id?: number; method?: string }) : [];
        if (Array.isArray(parsed)) {
          return new Response(
            JSON.stringify(
              parsed.map((item) => ({
                jsonrpc: "2.0",
                id: item.id ?? 1,
                result:
                  item.method === "eth_getTransactionCount"
                    ? "0x1e"
                    : item.method === "eth_getBalance" || item.method === "eth_call"
                      ? "0x5f5e100"
                      : "0x",
              })),
            ),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x1e" }),
          { status: 200 },
        );
      }),
    );

    render(<WalletTrustShowcase signedIn={false} walletAddress={null} />);

    const queryInput = screen.getByTestId("showcase-query-input") as HTMLInputElement;
    expect(queryInput.value).toBe("");
    expect(queryInput.placeholder).toBe("@username, .eth, or 0x wallet");
    expect(screen.getByRole("button", { name: "World Handle (@samaltman)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Public Whale · vitalik.eth" })).toBeTruthy();
    expect(screen.getByTestId("wallet-trust-showcase").textContent).not.toMatch(/@harry/i);

    await waitFor(() => {
      expect(screen.getByTestId("showcase-twopart-grid")).toBeTruthy();
    });
    expect(screen.getByTestId("showcase-independent-score").textContent).toMatch(/^\d+$/);
    expect(screen.getByTestId("showcase-internal-rewards").textContent).toContain("Sustainable Pool");
    expect(screen.getByTestId("wallet-trust-showcase").textContent).toContain("Multi-Chain Ecosystem Breadth");
    expect(screen.getByTestId("wallet-trust-showcase").textContent).toContain("Escrow Settlement Reliability");
  });

  it("flags public_sink_low_poh_usage for high external activity with 0 personal World Chain outbound txs and passive World Chain tokens", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const s = String(url);
        if (s.includes("worldchain")) {
          return new Response(
            JSON.stringify([
              { jsonrpc: "2.0", id: 1, result: "0x0" },
              { jsonrpc: "2.0", id: 2, result: "0x" },
              { jsonrpc: "2.0", id: 3, result: "0x0" },
              { jsonrpc: "2.0", id: 4, result: "0x5f5e100" },
              { jsonrpc: "2.0", id: 5, result: "0xde0b6b3a7640000" },
            ]),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify([
            { jsonrpc: "2.0", id: 1, result: "0x258" },
            { jsonrpc: "2.0", id: 2, result: "0x" },
            { jsonrpc: "2.0", id: 3, result: "0xde0b6b3a7640000" },
            { jsonrpc: "2.0", id: 4, result: "0x5f5e100" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    const res = await evaluateMultichainAndTwoPart({
      address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
      verified: false,
      founderExcluded: false,
      bandId: "B1",
      settledBills: 0,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 0,
      billsTotal: 0,
      worldUsername: null,
    });

    expect(res.trustScore.classification).toBe("risky_caution");
    expect(res.cautionIndicators.some((c) => c.id === "public_sink_low_poh_usage")).toBe(true);
    expect(res.trustScore.score100).toBeLessThanOrEqual(64);
  });

  it("labels Smart Contract / AA wallets accurately in hygiene_shield and keeps proprietary weights absent from public stub", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const s = String(url);
        if (s.includes("worldchain")) {
          return new Response(
            JSON.stringify([
              { jsonrpc: "2.0", id: 1, result: "0x2" },
              { jsonrpc: "2.0", id: 2, result: "0x60806040" },
              { jsonrpc: "2.0", id: 3, result: "0x0" },
            ]),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify([
            { jsonrpc: "2.0", id: 1, result: "0x0" },
            { jsonrpc: "2.0", id: 2, result: "0x" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    const res = await evaluateMultichainAndTwoPart({
      address: "0x7777777777777777777777777777777777777777",
      verified: false,
      founderExcluded: false,
      bandId: "B1",
      settledBills: 0,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 0,
      billsTotal: 0,
      worldUsername: null,
    });
    const hygiene = res.twoPartScore.part1WalletUsage.subcategories.find((s) => s.id === "hygiene_shield");
    expect(hygiene?.detail).toContain("Smart Contract / AA bytecode verified");

    const fs = await import("node:fs");
    const path = await import("node:path");
    const src = fs.readFileSync(path.join(process.cwd(), "src", "lib", "multichainTrustEngine.ts"), "utf8");
    expect(src.includes("TANDAHBS_PROPRIETARY_PROFILE_V1")).toBe(true);
    for (const neutralStub of [
      "chain_breadth: 0.25",
      "tx_log_coef: 10.0",
      "settlement_log_coef: 15.0",
      "wallet_hbs: 0.5",
      "earn_to_burn_alpha_max: 2.0",
    ]) {
      expect(src.includes(neutralStub)).toBe(true);
    }
  });

  it("reads World App SafeProxy nonces with gasless paymaster neutrality and enforces F2 isPoHVerified parity", async () => {
    const SAFE_ADDR = "0x7aa0000000000000000000000000000000000001";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const s = String(input);
        if (s.includes("usernames.worldcoin.org")) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        if (s.includes("/api/bills-for") || s.includes("bill_snapshot")) {
          return new Response(JSON.stringify({ bills: [] }), { status: 200 });
        }
        if (s.includes("worldchain")) {
          const rawBody = typeof init?.body === "string" ? init.body : "";
          const parsed = rawBody ? (JSON.parse(rawBody) as Array<{ id?: number; method?: string }>) : [];
          // Handle both 5-call fetchChainMetrics (id 1..5) and 11-call multichain batch
          if (parsed.length <= 5) {
            return new Response(
              JSON.stringify([
                { jsonrpc: "2.0", id: 1, result: "0x1" },
                { jsonrpc: "2.0", id: 2, result: "0x60806040527fa619486e00000000" },
                { jsonrpc: "2.0", id: 3, result: `0x${"0".repeat(62)}4b` },
                { jsonrpc: "2.0", id: 4, result: "0x" },
                { jsonrpc: "2.0", id: 5, result: "0x" },
              ]),
              { status: 200, headers: { "content-type": "application/json" } },
            );
          }
          return new Response(
            JSON.stringify([
              { jsonrpc: "2.0", id: 1, result: "0x1" },
              { jsonrpc: "2.0", id: 2, result: "0x60806040527fa619486e00000000" },
              { jsonrpc: "2.0", id: 3, result: "0x0" },
              { jsonrpc: "2.0", id: 4, result: "0x0" },
              { jsonrpc: "2.0", id: 5, result: "0x0" },
              { jsonrpc: "2.0", id: 8, result: `0x${"0".repeat(62)}4b` },
              { jsonrpc: "2.0", id: 9, result: "0x" },
              { jsonrpc: "2.0", id: 10, result: "0x24edee4" },
            ]),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify([
            { jsonrpc: "2.0", id: 1, result: "0x0" },
            { jsonrpc: "2.0", id: 2, result: "0x" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    const safeRes = await evaluateMultichainAndTwoPart({
      address: SAFE_ADDR,
      verified: false,
      founderExcluded: false,
      bandId: "B1",
      settledBills: 0,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 0,
      billsTotal: 0,
      worldUsername: null,
    });
    expect(safeRes.multichainScan.networks[0].smartAccountTxs).toBe(75);
    expect(safeRes.multichainScan.networks[0].contractSubtype).toBe("safe_proxy_aa");
    expect(safeRes.cautionIndicators).toHaveLength(0);
    expect(safeRes.trustScore.score100).toBeGreaterThanOrEqual(58);
    expect(safeRes.trustScore.assurance01).toBeGreaterThan(0.5);
    const econSub = safeRes.twoPartScore.part1WalletUsage.subcategories.find((s) => s.id === "economic_posture");
    expect(econSub?.score100).toBe(50);

    const routeRes = await getHbsStanding(makeReq(`address=${SAFE_ADDR}`, { "x-forwarded-for": "198.51.100.88" }));
    expect(routeRes.status).toBe(200);
    const routeJson = (await routeRes.json()) as {
      txCount480: number;
      isContract: boolean;
      cautionIndicators: unknown[];
      trustScore: { score100: number; assurance01: number };
      hbsV54Parity: { hbsEngineVersion: string; etaT: number; dPotDBalance: number; epostUsdcCreditExtrapolation: number };
    };
    expect(routeJson.isContract).toBe(true);
    expect(routeJson.txCount480).toBe(75);
    expect(routeJson.cautionIndicators).toHaveLength(0);
    expect(routeJson.trustScore.score100).toBeGreaterThanOrEqual(58);
    expect(routeJson.trustScore.assurance01).toBeGreaterThan(0.5);
    expect(routeJson.hbsV54Parity.hbsEngineVersion).toBe("5.4.0");
    expect(routeJson.hbsV54Parity.dPotDBalance).toBe(0);
    expect(routeJson.hbsV54Parity.etaT).toBe(1);
    expect(routeJson.hbsV54Parity.epostUsdcCreditExtrapolation).toBe(0);

    const handleRes = await getHbsStanding(makeReq(`handle=${SAFE_ADDR}`, { "x-forwarded-for": "198.51.100.89" }));
    expect(handleRes.status).toBe(200);
    const handleJson = (await handleRes.json()) as {
      txCount480: number;
      isContract: boolean;
    };
    expect(handleJson.isContract).toBe(true);
    expect(handleJson.txCount480).toBe(75);

    // F2 isPoHVerified parity: verified=true grants +18 lift over unverified settled wallet
    const baseInput = {
      address: "0x7aa0000000000000000000000000000000000002",
      founderExcluded: false,
      bandId: "B1",
      settledBills: 1,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 1,
      billsTotal: 1,
      worldUsername: null,
    };
    const unv = await evaluateMultichainAndTwoPart({ ...baseInput, verified: false });
    const ver = await evaluateMultichainAndTwoPart({ ...baseInput, verified: true });
    const pohUnv = unv.twoPartScore.part2TandaBillUsage.subcategories.find((s) => s.id === "poh_kaizen_mastery")!.score100;
    const pohVer = ver.twoPartScore.part2TandaBillUsage.subcategories.find((s) => s.id === "poh_kaizen_mastery")!.score100;
    expect(pohVer - pohUnv).toBe(18);
  });

  it("computes d30 4-horizon cadence and enforces zero-penalty canonical Permit2 posture (Wave 2)", async () => {
    const ADDR_P2 = "0x9bb0000000000000000000000000000000000003";
    const mockPermit2 = (unlimited: boolean) =>
      vi.fn(async (url: unknown) => {
        const s = String(url);
        if (s.includes("worldchain")) {
          return new Response(
            JSON.stringify([
              { jsonrpc: "2.0", id: 1, result: "0x3c" },
              { jsonrpc: "2.0", id: 2, result: "0x" },
              { jsonrpc: "2.0", id: 3, result: "0xde0b6b3a7640000" },
              { jsonrpc: "2.0", id: 4, result: "0x5f5e100" },
              { jsonrpc: "2.0", id: 5, result: "0xde0b6b3a7640000" },
              { jsonrpc: "2.0", id: 6, result: "0x14" },
              { jsonrpc: "2.0", id: 7, result: "0x28" },
              { jsonrpc: "2.0", id: 8, result: "0x" },
              { jsonrpc: "2.0", id: 9, result: "0x0000000000000000000000000000000000000000000000000000000000000000" },
              { jsonrpc: "2.0", id: 10, result: "0x17d7840" },
              { jsonrpc: "2.0", id: 12, result: "0x32" },
              {
                jsonrpc: "2.0",
                id: 13,
                result: unlimited
                  ? "0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"
                  : "0x0000000000000000000000000000000000000000000000000000000000000000",
              },
            ]),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify([
            { jsonrpc: "2.0", id: 1, result: "0x40" },
            { jsonrpc: "2.0", id: 2, result: "0x" },
            { jsonrpc: "2.0", id: 3, result: "0xde0b6b3a7640000" },
            { jsonrpc: "2.0", id: 4, result: "0x5f5e100" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      });

    vi.stubGlobal("fetch", mockPermit2(false));
    const revRes = await evaluateMultichainAndTwoPart({
      address: ADDR_P2,
      verified: true,
      founderExcluded: false,
      bandId: "B2",
      settledBills: 4,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 3,
      billsTotal: 4,
      worldUsername: null,
      issuedAt: 1765000000,
    });

    vi.stubGlobal("fetch", mockPermit2(true));
    const unlRes = await evaluateMultichainAndTwoPart({
      address: ADDR_P2,
      verified: true,
      founderExcluded: false,
      bandId: "B2",
      settledBills: 4,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 3,
      billsTotal: 4,
      worldUsername: null,
      issuedAt: 1765000000,
    });

    expect(revRes.historicInsights.permit2Hygiene.status).toBe("zero_or_revoked");
    expect(unlRes.historicInsights.permit2Hygiene.status).toBe("unlimited_standing");
    expect(revRes.historicInsights.permit2Hygiene.scorePenalty).toBe(0);
    expect(unlRes.historicInsights.permit2Hygiene.scorePenalty).toBe(0);
    expect(revRes.historicInsights.permit2Hygiene.punitive).toBe(false);
    expect(unlRes.historicInsights.permit2Hygiene.punitive).toBe(false);
    expect(revRes.trustScore.score100).toBe(unlRes.trustScore.score100);

    expect(revRes.historicInsights.cadence480.available).toBe(true);
    expect(revRes.historicInsights.cadence480.prior1y).toBe(20);
    expect(revRes.historicInsights.cadence480.window90_365d).toBe(20);
    expect(revRes.historicInsights.cadence480.window30_90d).toBe(10);
    expect(revRes.historicInsights.cadence480.window0_30d).toBe(10);
    expect(revRes.historicInsights.cadence480.vintage30dActive).toBe(true);
  });

  it("resists dust-poke inflation on Hill N_eff while rewarding balanced multi-chain presence", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const s = String(url);
        const txHex = s.includes("ethereum") ? "0x1f4" : s.includes("polygon") ? "0x1" : "0x0";
        return new Response(
          JSON.stringify([
            { jsonrpc: "2.0", id: 1, result: txHex },
            { jsonrpc: "2.0", id: 2, result: "0x" },
            { jsonrpc: "2.0", id: 3, result: txHex === "0x0" ? "0x0" : "0xde0b6b3a7640000" },
            { jsonrpc: "2.0", id: 4, result: "0x0" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    const dustRes = await evaluateMultichainAndTwoPart({
      address: "0x1cc0000000000000000000000000000000000004",
      verified: false,
      founderExcluded: false,
      bandId: "B1",
      settledBills: 0,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 0,
      billsTotal: 0,
      worldUsername: null,
    });
    expect(dustRes.historicInsights.hillEffectiveChains).toBeLessThan(1.05);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify([
            { jsonrpc: "2.0", id: 1, result: "0x78" },
            { jsonrpc: "2.0", id: 2, result: "0x" },
            { jsonrpc: "2.0", id: 3, result: "0xde0b6b3a7640000" },
            { jsonrpc: "2.0", id: 4, result: "0x5f5e100" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    const balancedRes = await evaluateMultichainAndTwoPart({
      address: "0x1cc0000000000000000000000000000000000005",
      verified: false,
      founderExcluded: false,
      bandId: "B1",
      settledBills: 0,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 0,
      billsTotal: 0,
      worldUsername: null,
    });
    expect(balancedRes.historicInsights.hillEffectiveChains).toBeGreaterThan(5.5);
  });

  it("renders Wave 2 Historic Behavior Insights, Fairness Shields, and Copy EIP-712 Receipt UX cleanly in WalletTrustShowcase", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const s = String(input);
        if (s.includes("worldchain")) {
          return new Response(
            JSON.stringify([
              { jsonrpc: "2.0", id: 1, result: "0x3c" },
              { jsonrpc: "2.0", id: 2, result: "0x" },
              { jsonrpc: "2.0", id: 3, result: "0xde0b6b3a7640000" },
              { jsonrpc: "2.0", id: 4, result: "0x5f5e100" },
              { jsonrpc: "2.0", id: 5, result: "0xde0b6b3a7640000" },
              { jsonrpc: "2.0", id: 6, result: "0x10" },
              { jsonrpc: "2.0", id: 7, result: "0x24" },
              { jsonrpc: "2.0", id: 12, result: "0x32" },
              { jsonrpc: "2.0", id: 13, result: "0x0" },
            ]),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify([
            { jsonrpc: "2.0", id: 1, result: "0x80" },
            { jsonrpc: "2.0", id: 2, result: "0x" },
            { jsonrpc: "2.0", id: 3, result: "0xde0b6b3a7640000" },
            { jsonrpc: "2.0", id: 4, result: "0x5f5e100" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    const routeRes = await getHbsStanding(
      makeReq("address=0x2cf606f6ca5a5159816ac3c55eed64c672e54a1b", {
        "x-forwarded-for": "198.51.100.99",
      }),
    );
    expect(routeRes.status).toBe(200);
    const payload = (await routeRes.json()) as {
      historicInsights: { archetypeLabel: string; cadence480: { available: boolean } };
      fairnessAudit: { dignityFloorScore: number; activeProtections: unknown[]; humanOverridePossible: boolean };
      trustAttestation: { digestSha256: string; typedData: { primaryType: string } };
      trustScore: { ci90Halfwidth: number };
    };
    expect(payload.trustScore.ci90Halfwidth).toBeGreaterThan(0);
    expect(payload.fairnessAudit.dignityFloorScore).toBe(50);
    expect(payload.fairnessAudit.humanOverridePossible).toBe(false);
    expect(payload.fairnessAudit.activeProtections.length).toBe(7);
    expect(payload.trustAttestation.digestSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(payload.trustAttestation.typedData.primaryType).toBe("TrustAttestation");

    const founderRes = await evaluateMultichainAndTwoPart({
      address: "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8",
      verified: true,
      founderExcluded: true,
      bandId: "B5",
      settledBills: 100,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 40,
      billsTotal: 100,
      worldUsername: "d3b0m3n",
    });
    expect(founderRes.trustScore.score100).toBe(50);
    expect(founderRes.trustScore.ci90Halfwidth).toBe(0);
    expect(founderRes.fairnessAudit.nextBandUnlock.isMaxForClass).toBe(true);
    expect(founderRes.internalRewards.internalBand).toBe("B1");

    const copiedPayloads: string[] = [];
    const writeTextMock = vi.fn(async (text: string) => {
      copiedPayloads.push(text);
    });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    render(<WalletTrustShowcase signedIn={false} walletAddress={null} />);
    await waitFor(() => {
      expect(screen.getByTestId("showcase-historic-insights")).toBeTruthy();
      expect(screen.getByTestId("showcase-fairness-audit")).toBeTruthy();
    });
    expect(screen.getByTestId("showcase-archetype-pill").textContent).toBe(
      payload.historicInsights.archetypeLabel,
    );
    expect(screen.getByTestId("showcase-assurance-pill").textContent).toMatch(
      /Assurance \d+% · Verified Floor \d+(\.\d)?\/100/,
    );
    const copyBtn = screen.getByTestId("showcase-copy-attestation");
    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("status").textContent).toContain("Copied");
    });
    expect(copiedPayloads[0]).toContain("TrustAttestation");
  });
});
