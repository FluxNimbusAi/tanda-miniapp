// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
import { HbsTrustCard } from "@/components/HbsTrustCard";
import {
  FOUNDER_EXCLUDED_WALLET,
  buildRiverUtilityPassport,
  simulateRiverWhatIf,
} from "@/lib/tandaRiverUtility";
import { resetStandingQuotaForTests } from "@/lib/standingQuota";

function makeReq(params: string): NextRequest {
  return {
    nextUrl: { searchParams: new URLSearchParams(params) },
    headers: new Headers(),
  } as unknown as NextRequest;
}

afterEach(() => {
  cleanup();
  resetStandingQuotaForTests();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("$TANDA River Utility Passport & Gasless ERC-4337 AA Parity", () => {
  it("detects ERC-4337 EntryPoint v0.6 Smart Account nonce cleanly with zero paymaster gas penalty", async () => {
    const mockFetch = vi.fn(async (url: unknown, init?: { body?: unknown }) => {
      const s = String(url);
      if (s.includes("bills-for")) return new Response(JSON.stringify({ bills: [] }), { status: 200 });
      if (s.includes("usernames.worldcoin.org")) return new Response(JSON.stringify([]), { status: 200 });
      const rawBody = typeof init?.body === "string" ? init.body : "[]";
      const batch = JSON.parse(rawBody) as Array<{
        id: number;
        method?: string;
        params?: Array<{ to?: string } | string>;
      }>;
      // Gasless World App AA smart wallet on Chain 480 & Base: EOA nonce=0, native=0 ETH, USDC=25, EntryPoint v0.6 nonce=42
      if (s.includes("worldchain") || s.includes("base")) {
        return new Response(
          JSON.stringify(
            batch.map((req) => {
              if (req.method === "eth_getTransactionCount") return { jsonrpc: "2.0", id: req.id, result: "0x0" };
              if (req.method === "eth_getCode") return { jsonrpc: "2.0", id: req.id, result: "0x60806040a619486e" };
              if (req.method === "eth_getBalance") return { jsonrpc: "2.0", id: req.id, result: "0x0" };
              const callObj = req.params?.[0];
              const toLower =
                callObj && typeof callObj === "object" && typeof callObj.to === "string"
                  ? callObj.to.toLowerCase()
                  : "";
              if (toLower === "0x5ff137d4b0fdcd49dca30c7cf57e578a026d2789") {
                return { jsonrpc: "2.0", id: req.id, result: `0x${"0".repeat(62)}2a` }; // EntryPoint v0.6 nonce=42
              }
              if (toLower === "0x0000000071727de22e5e9d8baf0edac6f37da032") {
                return { jsonrpc: "2.0", id: req.id, result: `0x${"0".repeat(64)}` }; // v0.7 nonce=0
              }
              if (
                toLower === "0x79a02482a880bce3f13e09da970dc34db4cd24d1" ||
                toLower === "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"
              ) {
                return { jsonrpc: "2.0", id: req.id, result: "0x17d7840" }; // 25 USDC
              }
              return { jsonrpc: "2.0", id: req.id, result: "0x" };
            }),
          ),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify(batch.map((req) => ({ jsonrpc: "2.0", id: req.id, result: "0x" }))),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", mockFetch);

    const aaRes = await evaluateMultichainAndTwoPart({
      address: "0x111111111111111111111111111111111111aaaa",
      verified: true,
      founderExcluded: false,
      bandId: "B1",
      settledBills: 0,
      refundedSelfRescues: 0,
      openBills: 0,
      distinctCounterparties: 0,
      billsTotal: 0,
      worldUsername: null,
    });

    const wChain = aaRes.multichainScan.networks.find((n) => n.chainId === 480)!;
    expect(wChain.smartAccountTxs).toBe(42);
    expect(wChain.txCount).toBe(42);
    expect(wChain.active).toBe(true);
    expect(aaRes.cautionIndicators.some((c) => c.id === "swept_burner_posture")).toBe(false);
    const econ = aaRes.twoPartScore.part1WalletUsage.subcategories.find(
      (c) => c.id === "economic_posture",
    )!;
    expect(econ.score100).toBe(50);

    // /api/hbs-standing exposes both EntryPoint v0.6 txCount480=42 and riverUtility
    const apiRes = await getHbsStanding(
      makeReq("address=0x111111111111111111111111111111111111aaaa&verified=1"),
    );
    expect(apiRes.status).toBe(200);
    const json = await apiRes.json();
    expect(json.txCount480).toBe(42);
    expect(json.isContract).toBe(true);
    expect(json.riverUtility.schema).toBe("tanda-river-utility/v1");
    expect(json.riverUtility.sacredCheckoutTandaRequired).toBe(0);
    expect(json.riverUtility.springs.map((s: { sharePct: number }) => s.sharePct)).toEqual([40, 35, 25]);
    expect(json.hbsV54Parity.hbsEngineVersion).toBe("5.4.0");
    expect(json.hbsV54Parity.etaT).toBe(1);
  });

  it("enforces founder exclusion, BiStander provisional hold, Verified Human Ascent, and 0-gain anti-wash defense", () => {
    const founder = buildRiverUtilityPassport({
      walletAddress: FOUNDER_EXCLUDED_WALLET,
      actorClass: "verified_human",
      verified: true,
      settledBills: 100,
      cleanEpochs: 20,
      distinctCounterparties: 40,
      earnedStandingUsdc: 50000,
    });
    expect(founder.founderExcluded).toBe(true);
    expect(founder.bandId).toBe("B1");
    expect(founder.milestones.every((m) => m.status === "founder_excluded")).toBe(true);

    const guest = buildRiverUtilityPassport({
      actorClass: "guest_bistander",
      verified: false,
      settledBills: 10,
      cleanEpochs: 4,
      distinctCounterparties: 4,
      earnedStandingUsdc: 2000,
    });
    expect(guest.bandId).toBe("B3");
    expect(guest.provisionalHoldActive).toBe(true);
    expect(guest.milestones.filter((m) => m.status === "unlocked")).toHaveLength(0);
    expect(guest.milestones.find((m) => m.bandId === "B2")?.status).toBe("provisional_ready");

    const verifyLift = simulateRiverWhatIf(
      {
        actorClass: "guest_bistander",
        verified: false,
        settledBills: 10,
        cleanEpochs: 4,
        distinctCounterparties: 4,
        earnedStandingUsdc: 2000,
      },
      "verify_world_id",
    );
    expect(verifyLift.after.bandId).toBe("B3");
    expect(verifyLift.capDeltaUsdc).toBe(1200);

    const rescueLift = simulateRiverWhatIf(
      {
        actorClass: "verified_human",
        verified: true,
        settledBills: 3,
        cleanEpochs: 2,
        distinctCounterparties: 2,
        earnedStandingUsdc: 500,
      },
      "stewardship_72h_rescue",
    );
    expect(rescueLift.after.stewardshipActive).toBe(true);
    expect(rescueLift.before.bandId).toBe("B2");
    expect(rescueLift.after.bandId).toBe("B2");

    const wash = simulateRiverWhatIf(
      {
        actorClass: "verified_human",
        verified: true,
        settledBills: 3,
        cleanEpochs: 2,
        distinctCounterparties: 2,
        earnedStandingUsdc: 500,
      },
      "wash_loop_10x",
    );
    expect(wash.antiWashNettedZero).toBe(true);
    expect(wash.standingGainUsdc).toBe(0);
    expect(wash.capDeltaUsdc).toBe(0);
    expect(wash.quotaDelta).toBe(0);
  });

  it("renders interactive River Utility Passport & What-If scenario switching on profile variant of HbsTrustCard", () => {
    render(
      <HbsTrustCard
        variant="profile"
        verified={false}
        history={{
          settledBills: 10,
          cleanEpochs: 4,
          distinctCounterparties: 4,
          earnedStandingUsdc: 2000,
        }}
      />,
    );

    const passport = screen.getByTestId("hbs-river-utility-passport");
    expect(passport).toHaveTextContent("$TANDA River & HBS Utility Passport");
    expect(passport).toHaveTextContent("Checkout settles in USDC or WLD"); // U6-B owner copy law, mail gm_20261214_flux_0342

    fireEvent.click(screen.getByTestId("hbs-whatif-verify"));
    expect(screen.getByTestId("hbs-whatif-result")).toHaveTextContent("+$1200 USDC cap");

    fireEvent.click(screen.getByTestId("hbs-whatif-wash"));
    expect(screen.getByTestId("hbs-whatif-result")).toHaveTextContent("cancels all 10 self-loop");
    expect(screen.getByTestId("hbs-whatif-result")).toHaveTextContent("+$0 USDC cap");
  });
});
