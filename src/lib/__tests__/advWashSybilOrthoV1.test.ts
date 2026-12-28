import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deriveSharedStandingInputs } from "@/lib/server/standingLedger";
import { evaluatePnccStanding, SEVEN_DAY_EPOCH_SECONDS } from "@/lib/server/standingWashGuard";
import { deriveHbsProfile } from "@/lib/hbsBand";
import { evaluateMultichainAndTwoPart } from "@/lib/multichainTrustEngine";
import type { Snapshot } from "@/lib/snapshot";

const T0 = 1_760_000_000;
const ep = (n: number) => T0 + n * SEVEN_DAY_EPOCH_SECONDS;
const W = (i: number) => `0x${i.toString(16).padStart(40, "0")}`;

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubRpc(balanceHex: string, tokenHex: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = typeof init?.body === "string" ? init.body : "";
      const reqs = body.startsWith("[") ? (JSON.parse(body) as Array<{ id: number; method: string }>) : [];
      const res = reqs.map((r) => {
        if (r.method === "eth_getTransactionCount") return { jsonrpc: "2.0", id: r.id, result: "0x0" };
        if (r.method === "eth_getBalance") return { jsonrpc: "2.0", id: r.id, result: balanceHex };
        if (r.method === "eth_getCode") return { jsonrpc: "2.0", id: r.id, result: "0x" };
        if (r.method === "eth_call") return { jsonrpc: "2.0", id: r.id, result: tokenHex };
        if (r.method === "eth_blockNumber") return { jsonrpc: "2.0", id: r.id, result: "0x100000" };
        return { jsonrpc: "2.0", id: r.id, result: "0x0" };
      });
      return new Response(JSON.stringify(res), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
}

describe("ADV_WASH_SYBIL_ORTHO_V1 (Door-B 2-hop wash, guest concavity, orthogonality)", () => {
  it("cancels closed 3-cycle triangles across closing chords to B1 / 0 net volume", async () => {
    const bills: Snapshot["bills"] = [];
    const settlements: Snapshot["settlements"] = [];
    let idx = 1;
    const addEdge = (payer: string, payee: string, amountUsdc: number, epoch: number) => {
      const addr = W(0x1000 + idx++);
      bills.push({
        bill_address: addr,
        tx_hash: "0x" + idx.toString(16).padStart(64, "0"),
        user_op_hash: null,
        creator: payee,
        seat_count: 2,
        status: "executed",
        legs: [{ who: payer, amount_units: Math.round(amountUsdc * 1e6) }],
      } as Snapshot["bills"][number]);
      settlements.push({
        bill_id: addr,
        payer,
        total_amount: Math.round(amountUsdc * 1e6),
        settled_at: ep(epoch),
        refunded: false,
      } as Snapshot["settlements"][number]);
    };
    for (let e = 0; e < 4; e += 1) {
      addEdge(W(1), W(2), 250, e);
      addEdge(W(2), W(3), 250, e);
      addEdge(W(3), W(1), 250, e);
      addEdge(W(4), W(2), 250, e);
      addEdge(W(2), W(5), 250, e);
      addEdge(W(5), W(4), 250, e);
    }
    const snap = {
      schema: "tanda-bill-snapshot/v1",
      as_of_block: 1,
      generated_at: "2026-12-23T00:00:00Z",
      factory: "0x0eb13774afc2583bb75126a8f7edbd53b9eb3691",
      chain_id: 480,
      bills,
      settlements,
    } as Snapshot;
    const shared = await deriveSharedStandingInputs(
      snap,
      W(2),
      async () => ({ verified: true, stickyQuarantined: false }),
      { nowSec: ep(5) },
    );
    expect(shared.washCycleCancelledUsdc).toBeGreaterThanOrEqual(2000);
    expect(shared.standingUsdc).toBe(0);
    const prof = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: shared.settledBills,
      cleanEpochs: shared.cleanEpochs,
      distinctCounterparties: shared.counterparties,
      earnedStandingUsdc: shared.standingUsdc,
      endorserGateOpen: shared.endorserGateOpen,
    });
    expect(prof.band.id).toBe("B1");
    expect(prof.band.humanCapUsdc).toBeLessThanOrEqual(50);
  });

  it("enforces guest-pool concavity and nullifier Sybil grouping", () => {
    const honest = evaluatePnccStanding(
      W(10),
      [
        { billId: "h1", payer: W(20), payee: W(10), amountUsdc: 125, settledAt: ep(0) },
        { billId: "h2", payer: W(20), payee: W(10), amountUsdc: 125, settledAt: ep(1) },
      ],
      { verifiedCounterparties: new Set([W(20)]), nowSec: ep(3) },
    );
    const sybils = evaluatePnccStanding(
      W(10),
      [1, 2, 3, 4].flatMap((k) => [
        { billId: `s${k}-a`, payer: W(30 + k), payee: W(10), amountUsdc: 31.25, settledAt: ep(0) },
        { billId: `s${k}-b`, payer: W(30 + k), payee: W(10), amountUsdc: 31.25, settledAt: ep(1) },
      ]),
      { nowSec: ep(3) },
    );
    expect(honest.standingUsdc).toBeCloseTo(202.73, 1);
    expect(sybils.standingUsdc).toBeLessThanOrEqual(honest.standingUsdc);
    expect(sybils.countedCounterparties).toBeLessThanOrEqual(1);

    const grouped = evaluatePnccStanding(
      W(10),
      [
        { billId: "n1a", payer: W(41), payee: W(10), amountUsdc: 125, settledAt: ep(0) },
        { billId: "n1b", payer: W(41), payee: W(10), amountUsdc: 125, settledAt: ep(1) },
        { billId: "n2a", payer: W(42), payee: W(10), amountUsdc: 125, settledAt: ep(0) },
        { billId: "n2b", payer: W(42), payee: W(10), amountUsdc: 125, settledAt: ep(1) },
      ],
      {
        verifiedCounterparties: new Set([W(41), W(42)]),
        counterpartyNullifiers: new Map([
          [W(41), "0xabc123"],
          [W(42), "0xabc123"],
        ]),
        nowSec: ep(3),
      },
    );
    expect(grouped.verifiedPairs).toBe(1);
    expect(grouped.countedCounterparties).toBe(1);
  });

  it("keeps economicScore = 50.0 (balance-orthogonal), 0-tx passive wallets as new, and founderExcluded display_tier neutral", async () => {
    const emptyTokenWord = "0x" + "0".repeat(64);
    const fundedTokenWord = "0x" + (10_000_000_000).toString(16).padStart(64, "0");
    stubRpc("0x0", emptyTokenWord);
    const rEmpty = await evaluateMultichainAndTwoPart({
      address: W(99),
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
    stubRpc("0x56bc75e2d63100000", fundedTokenWord);
    const rFunded = await evaluateMultichainAndTwoPart({
      address: W(99),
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
    expect(rFunded.trustScore.classification).toBe("new");
    expect(rFunded.trustScore.score100).toBe(rEmpty.trustScore.score100);
    expect(rFunded.trustScore.ci90Halfwidth).toBe(rEmpty.trustScore.ci90Halfwidth);
    expect(rFunded.trustScore.assurance01).toBe(rEmpty.trustScore.assurance01);
    const econ = rFunded.twoPartScore.part1WalletUsage.subcategories.find((s) => s.id === "economic_posture");
    expect(econ?.score100).toBe(50);

    const routeSrc = readFileSync(join(process.cwd(), "src/app/api/hbs-standing/route.ts"), "utf8");
    expect(routeSrc).toContain('quarantinedTarget ? "quarantined" : founderExcluded ? "founderExcluded" : "public_info"');
  });
});
