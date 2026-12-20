// HBS_Pass3.12 (card t_9d121395, Harley OPS_Pass2.05): pre merge contract
// parity. For every fixture wallet, /api/hbs-standing and /api/badge/[wallet]
// must publish the same verified floor, band and role headers, and every
// error branch must still carry the floor header.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const H = vi.hoisted(() => ({ snapshot: null as unknown }));

vi.mock("@/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/snapshot", async () => {
  const actual = await vi.importActual<typeof import("@/lib/snapshot")>("@/lib/snapshot");
  return { ...actual, loadSnapshot: vi.fn(async () => H.snapshot) };
});

import { GET as hbsStandingGet } from "@/app/api/hbs-standing/route";
import { GET as badgeGet } from "@/app/api/badge/[wallet]/route";
import { resetStandingResilienceCacheForTests } from "@/lib/server/standingResilienceCache";
import { resetStandingQuotaForTests } from "@/lib/standingQuota";
import { SEVEN_DAY_EPOCH_SECONDS } from "@/lib/server/standingWashGuard";
import { CHAIN } from "@/config/chainProfile";

const FOUNDER = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";
const QUARANTINED = "0x098b716b8aaf21512996dc57eb0615e2383e2f96";
const CLEAN = "0xf76b2c6e180f3cc75e9c8514357b20d5b6fa6d5f";
const PEER_A = "0x" + "1".repeat(40);
const PEER_B = "0x" + "2".repeat(40);
const T0 = Math.floor(Date.now() / 1000) - 6 * SEVEN_DAY_EPOCH_SECONDS;

function ledgerSnapshot(subject: string) {
  const bills: unknown[] = [];
  const settlements: unknown[] = [];
  let n = 0;
  for (const peer of [PEER_A, PEER_B]) {
    for (let e = 0; e < 3; e += 1) {
      n += 1;
      const id = "0x" + n.toString(16).padStart(40, "a");
      bills.push({
        bill_address: id,
        tx_hash: "0x" + n.toString(16).padStart(64, "0"),
        user_op_hash: null,
        creator: subject,
        status: "success",
        token: "usdc",
        seat_count: 2,
        created_at: new Date((T0 + e * SEVEN_DAY_EPOCH_SECONDS) * 1000).toISOString(),
        legs: [
          { who: subject, what: "created", amount_units: null },
          { who: peer, what: "seat 1", amount_units: 120_000_000 },
        ],
      });
      settlements.push({
        tx_hash: "0x" + (n + 100).toString(16).padStart(64, "0"),
        bill_id: id,
        payer: peer,
        amount_units: 120_000_000,
        total_amount: 120_000_000,
        settled_at: T0 + e * SEVEN_DAY_EPOCH_SECONDS + 60,
      });
    }
  }
  return {
    schema: "tanda-bill-snapshot/v1",
    as_of_block: 1,
    generated_at: new Date().toISOString(),
    factory: "0x" + "f".repeat(40),
    chain_id: CHAIN.chainId,
    bills,
    settlements,
    seat_grants: [],
  };
}

async function both(wallet: string) {
  const s = await hbsStandingGet(
    new NextRequest(`https://app.tandabill.world/api/hbs-standing?address=${wallet}`),
  );
  const b = await badgeGet(new NextRequest(`https://app.tandabill.world/api/badge/${wallet}`), {
    params: Promise.resolve({ wallet }),
  });
  return { s, b };
}

const CONTRACT_HEADERS = [
  "X-TandaHBS-Verified-Floor",
  "X-TandaHBS-Band",
  "X-TandaHBS-Role",
  "X-TandaHBS-Quarantined",
] as const;

describe("HBS_Pass3.12 /api/hbs-standing vs /api/badge contract parity", () => {
  beforeEach(() => {
    resetStandingResilienceCacheForTests();
    resetStandingQuotaForTests();
    H.snapshot = null;
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline_fixture"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    resetStandingResilienceCacheForTests();
  });

  it("founder wallet: floor 50.0, band B1, role GENESIS_IDEATOR_OG on both surfaces", async () => {
    const { s, b } = await both(FOUNDER);
    for (const h of CONTRACT_HEADERS) {
      expect(s.headers.get(h)).toBe(b.headers.get(h));
    }
    expect(s.headers.get("X-TandaHBS-Verified-Floor")).toBe("50.0");
    expect(s.headers.get("X-TandaHBS-Role")).toBe("GENESIS_IDEATOR_OG");
    expect(s.headers.get("X-TandaHBS-Band")).toBe("B1");
    expect(s.headers.get("X-TandaHBS-Quarantined")).toBe("false");
    expect(s.headers.get("X-TandaHBS-Degraded")).toMatch(/^(true|false)$/);
    expect(b.headers.get("X-TandaHBS-Degraded")).toMatch(/^(true|false)$/);
    const json = (await s.json()) as { role: string | null; floorDigest: { digest: string; fields: string } };
    expect(json.role).toBe("GENESIS_IDEATOR_OG");
    expect(json.floorDigest.fields).toBe("address|floor|band|role");
    expect(s.headers.get("X-TandaHBS-Floor-Digest")).toContain(json.floorDigest.digest);
  });

  it("quarantined wallet: floor 0.0 and band B1 on both surfaces", async () => {
    const { s, b } = await both(QUARANTINED);
    for (const h of CONTRACT_HEADERS) {
      expect(s.headers.get(h)).toBe(b.headers.get(h));
    }
    expect(s.headers.get("X-TandaHBS-Verified-Floor")).toBe("0.0");
    expect(s.headers.get("X-TandaHBS-Quarantined")).toBe("true");
    expect(b.headers.get("X-TandaHBS-Quarantined")).toBe("true");
  });

  it("PNCC ledger wallet: band and role agree when the snapshot carries settled pairs", async () => {
    H.snapshot = ledgerSnapshot(CLEAN);
    const { s, b } = await both(CLEAN);
    expect(s.headers.get("X-TandaHBS-Band")).toBe(b.headers.get("X-TandaHBS-Band"));
    expect(s.headers.get("X-TandaHBS-Role")).toBe(b.headers.get("X-TandaHBS-Role"));
    expect(s.headers.get("X-TandaHBS-Verified-Floor")).toBe(b.headers.get("X-TandaHBS-Verified-Floor"));
    expect(s.headers.get("X-TandaHBS-Quarantined")).toBe(b.headers.get("X-TandaHBS-Quarantined"));
    // Unverified counterparties are guests capped at $250 total: no B3 farming.
    expect(["B1", "B2"]).toContain(s.headers.get("X-TandaHBS-Band"));
  });

  it("every response carries the floor contract and safety headers", async () => {
    const { s, b } = await both(CLEAN);
    for (const res of [s, b]) {
      expect(res.headers.get("X-TandaHBS-Verified-Floor")).toMatch(/^\d+\.\d$/);
      expect(res.headers.get("X-TandaHBS-Floor-Digest")).toMatch(/^(sha256|hmac-sha256)=[0-9a-f]{64}$/);
      expect(res.headers.get("X-TandaHBS-Degraded")).toMatch(/^(true|false)$/);
      expect(res.headers.get("X-TandaHBS-Quarantined")).toMatch(/^(true|false)$/);
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("Cache-Control")).toBeTruthy();
      expect(res.headers.get("Access-Control-Expose-Headers")).toContain("X-TandaHBS-Degraded");
      expect(res.headers.get("Access-Control-Expose-Headers")).toContain("X-TandaHBS-Quarantined");
    }
    expect(s.headers.get("Cache-Control")).toBe("no-store");
    expect(s.headers.get("RateLimit-Limit")).toMatch(/^\d+$/);
  });

  it("400 error branch still emits the floor header fail closed", async () => {
    const res = await hbsStandingGet(
      new NextRequest("https://app.tandabill.world/api/hbs-standing?address=%%%"),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("X-TandaHBS-Verified-Floor")).toBe("0.0");
    expect(res.headers.get("X-TandaHBS-Floor-Basis")).toBe("unavailable");
    expect(res.headers.get("X-TandaHBS-Degraded")).toBe("false");
    expect(res.headers.get("X-TandaHBS-Quarantined")).toBe("false");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("unresolved badge subject still emits floor and band headers", async () => {
    const res = await badgeGet(new NextRequest("https://app.tandabill.world/api/badge/0xF76b...6D5F"), {
      params: Promise.resolve({ wallet: "0xF76b...6D5F" }),
    });
    expect(res.headers.get("X-TandaHBS-Verified-Floor")).toBe("45.7");
    expect(res.headers.get("X-TandaHBS-Band")).toBe("B1");
    expect(res.headers.get("X-TandaHBS-Degraded")).toMatch(/^(true|false)$/);
    expect(res.headers.get("X-TandaHBS-Quarantined")).toBe("false");
  });
});
