// HBS_Pass3.12 (card t_9d121395): PNCC standing, A1 stake proportional
// rehab, Hodge residual helper, rolling share TWAB/CVaR and cluster concavity.
import { describe, expect, it } from "vitest";
import {
  PNCC_GUEST_TOTAL_CAP_USDC,
  SEVEN_DAY_EPOCH_SECONDS,
  evaluatePnccStanding,
  hodgeResidualDag,
  pnccPairCredit,
  stakeProportionalRehabStep,
  type PnccLedgerEntry,
} from "@/lib/server/standingWashGuard";
import { deriveHbsProfile } from "@/lib/hbsBand";
import { clusterConcaveCredit, rollingShareTwabCvar } from "@/lib/tandaRiverUtility";

const SUBJECT = "0x" + "a".repeat(40);
const addr = (i: number) => "0x" + i.toString(16).padStart(40, "0");
const T0 = 1_760_000_000;
const ep = (n: number) => T0 + n * SEVEN_DAY_EPOCH_SECONDS;

function bill(id: string, cp: string, amount: number, at: number | null, kind?: "erc20"): PnccLedgerEntry {
  return { billId: id, payer: cp, payee: SUBJECT, amountUsdc: amount, settledAt: at, kind };
}

function band(r: ReturnType<typeof evaluatePnccStanding>, actor: "verified_human" | "guest_bistander" = "verified_human") {
  return deriveHbsProfile({
    actorClass: actor,
    settledBills: r.qualifyingSettledBills,
    cleanEpochs: r.cleanEpochs,
    distinctCounterparties: r.countedCounterparties,
    earnedStandingUsdc: Math.round(r.standingUsdc),
    endorserGateOpen: r.endorserGateOpen,
  }).band.id;
}

function shuffle<T>(xs: T[], seed: number): T[] {
  const a = [...xs];
  let s = seed;
  for (let i = a.length - 1; i > 0; i -= 1) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

describe("HBS_Pass3.12 PNCC standing (Section 3.1)", () => {
  it("an EOA star of fresh unverified wallets stays B1 (k = 4 and k = 15)", () => {
    for (const k of [4, 15]) {
      const ledger: PnccLedgerEntry[] = [];
      for (let i = 1; i <= k; i += 1) {
        for (let e = 0; e < 4; e += 1) ledger.push(bill(`s${k}-${i}-${e}`, addr(i), 240, ep(e)));
      }
      const r = evaluatePnccStanding(SUBJECT, ledger, { nowSec: ep(5) });
      expect(r.verifiedPairs).toBe(0);
      expect(r.guestPairs).toBeLessThanOrEqual(2);
      expect(r.countedCounterparties).toBeLessThanOrEqual(2);
      expect(r.pairs.reduce((s, p) => s + p.countedUsdc, 0)).toBeLessThanOrEqual(PNCC_GUEST_TOTAL_CAP_USDC);
      expect(band(r)).toBe("B1");
    }
  });

  it("honest verified dwell pairs with a B2 endorser promote to B3", () => {
    const ledger: PnccLedgerEntry[] = [];
    const verified = new Set<string>();
    const endorsers = new Map<string, number>();
    for (let i = 1; i <= 4; i += 1) {
      verified.add(addr(i));
      endorsers.set(addr(i), i === 1 ? 2 : 1);
      for (let e = 0; e < 4; e += 1) ledger.push(bill(`h-${i}-${e}`, addr(i), 240, ep(e)));
    }
    const r = evaluatePnccStanding(SUBJECT, ledger, {
      verifiedCounterparties: verified,
      endorserBandOrders: endorsers,
      nowSec: ep(5),
    });
    expect(r.verifiedPairs).toBe(4);
    expect(r.endorserGateOpen).toBe(true);
    expect(r.qualifyingSettledBills).toBe(16);
    expect(r.cleanEpochs).toBe(4);
    expect(band(r)).toBe("B3");
  });

  it("the endorser gate blocks B3 when no counterparty is already B2 or better", () => {
    const ledger: PnccLedgerEntry[] = [];
    const verified = new Set<string>();
    for (let i = 1; i <= 4; i += 1) {
      verified.add(addr(i));
      for (let e = 0; e < 4; e += 1) ledger.push(bill(`g-${i}-${e}`, addr(i), 240, ep(e)));
    }
    const r = evaluatePnccStanding(SUBJECT, ledger, { verifiedCounterparties: verified, nowSec: ep(5) });
    expect(r.endorserGateOpen).toBe(false);
    expect(band(r)).toBe("B2");
  });

  it("is order invariant under permutation of the ledger", () => {
    const ledger: PnccLedgerEntry[] = [];
    const verified = new Set([addr(1), addr(3)]);
    for (let i = 1; i <= 6; i += 1) {
      for (let e = 0; e < 3; e += 1) ledger.push(bill(`p-${i}-${e}`, addr(i), 15 + i * 37 + e, ep(e)));
    }
    ledger.push(bill("dust-1", addr(2), 0.5, ep(1)));
    const base = JSON.stringify(evaluatePnccStanding(SUBJECT, ledger, { verifiedCounterparties: verified, nowSec: ep(4) }));
    for (let seed = 1; seed <= 12; seed += 1) {
      const perm = shuffle(ledger, seed);
      expect(JSON.stringify(evaluatePnccStanding(SUBJECT, perm, { verifiedCounterparties: verified, nowSec: ep(4) }))).toBe(base);
    }
  });

  it("caps each bill at $250 and credits concavely per pair", () => {
    const r = evaluatePnccStanding(
      SUBJECT,
      [bill("w1", addr(1), 10_000, ep(0)), bill("w2", addr(1), 10_000, ep(1))],
      { verifiedCounterparties: new Set([addr(1)]), nowSec: ep(3) },
    );
    expect(r.pairs[0].volumeUsdc).toBe(500);
    expect(r.standingUsdc).toBeCloseTo(pnccPairCredit(500), 1);
    expect(r.standingUsdc).toBeLessThan(500);
  });

  it("requires 2 epochs of dwell before a verified pair counts in full", () => {
    const r = evaluatePnccStanding(
      SUBJECT,
      [bill("d1", addr(1), 200, ep(0)), bill("d2", addr(1), 200, ep(0))],
      { verifiedCounterparties: new Set([addr(1)]), nowSec: ep(1) },
    );
    expect(r.verifiedPairs).toBe(0);
    expect(r.guestPairs).toBe(1);
    expect(r.pairs[0].countedUsdc).toBe(250);
  });

  it("voids endorser pairs when the subject faults within H = 4 epochs", () => {
    const ledger: PnccLedgerEntry[] = [];
    for (let e = 0; e < 3; e += 1) ledger.push(bill(`v-${e}`, addr(1), 100, ep(e)));
    const opts = {
      verifiedCounterparties: new Set([addr(1)]),
      endorserBandOrders: new Map([[addr(1), 3]]),
    };
    const fresh = evaluatePnccStanding(SUBJECT, ledger, {
      ...opts,
      faults: [{ amountUsdc: 400, at: ep(3) }],
      nowSec: ep(4),
    });
    expect(fresh.faultActive).toBe(true);
    expect(fresh.pairs[0].voided).toBe(true);
    expect(fresh.countedCounterparties).toBe(0);
    const later = evaluatePnccStanding(SUBJECT, ledger, {
      ...opts,
      faults: [{ amountUsdc: 400, at: ep(3) }],
      nowSec: ep(3 + 4),
    });
    expect(later.faultActive).toBe(false);
    expect(later.pairs[0].voided).toBe(false);
  });

  it("ERC20 transfers are ledgered but earn zero PNCC", () => {
    const r = evaluatePnccStanding(
      SUBJECT,
      [bill("erc20:0x1:0", addr(1), 900, ep(0), "erc20"), bill("erc20:0x2:0", addr(1), 900, ep(1), "erc20")],
      { verifiedCounterparties: new Set([addr(1)]), nowSec: ep(2) },
    );
    expect(r.erc20LedgeredUsdc).toBe(1800);
    expect(r.standingUsdc).toBe(0);
    expect(r.qualifyingSettledBills).toBe(0);
  });
});

describe("HBS_Pass3.12 Amendment A1 stake proportional rehab", () => {
  it("min(1, V_bill / max(25, V_last_fault))", () => {
    expect(stakeProportionalRehabStep(10, 400)).toBeCloseTo(0.025, 6);
    expect(stakeProportionalRehabStep(400, 400)).toBe(1);
    expect(stakeProportionalRehabStep(5, 1)).toBeCloseTo(0.2, 6);
    expect(stakeProportionalRehabStep(0.5, 400)).toBeCloseTo(0.00125, 6);
  });

  it("twenty $0.50 micro splits cannot wash away a $400 fault; twenty $10 bills earn about half a unit", () => {
    const fault = [{ amountUsdc: 400, at: ep(0) }];
    const verified = new Set([addr(1)]);
    const dust: PnccLedgerEntry[] = [];
    const tens: PnccLedgerEntry[] = [];
    for (let i = 0; i < 20; i += 1) {
      dust.push(bill(`dust-${i}`, addr(1), 0.5, ep(1) + i));
      tens.push(bill(`ten-${i}`, addr(1), 10, ep(1 + (i % 2)) + i));
    }
    const d = evaluatePnccStanding(SUBJECT, dust, { verifiedCounterparties: verified, faults: fault, nowSec: ep(3) });
    expect(d.qualifyingSettledBills).toBe(0);
    expect(d.rehabNEff).toBe(0);
    const t = evaluatePnccStanding(SUBJECT, tens, { verifiedCounterparties: verified, faults: fault, nowSec: ep(3) });
    expect(t.rehabNEff).toBeCloseTo(0.5, 3);
    expect(t.qualifyingSettledBills).toBe(0);
  });
});

describe("HBS_Pass3.12 Hodge residual helper (Section 3.2)", () => {
  it("a pure ring is all circulation and a pure path is all gradient", () => {
    const ring = hodgeResidualDag([
      { from: addr(1), to: addr(2), amount: 100 },
      { from: addr(2), to: addr(3), amount: 100 },
      { from: addr(3), to: addr(1), amount: 100 },
    ]);
    expect(ring.residualRatio).toBeCloseTo(1, 4);
    const path = hodgeResidualDag([
      { from: addr(1), to: addr(2), amount: 100 },
      { from: addr(2), to: addr(3), amount: 100 },
    ]);
    expect(path.circulation).toBeCloseTo(0, 4);
    expect(path.edges.every((e) => Math.abs(e.residual) < 1e-3)).toBe(true);
  });

  it("is permutation invariant", () => {
    const edges = [
      { from: addr(1), to: addr(2), amount: 50 },
      { from: addr(2), to: addr(3), amount: 80 },
      { from: addr(3), to: addr(1), amount: 20 },
      { from: addr(3), to: addr(4), amount: 70 },
      { from: addr(4), to: addr(2), amount: 15 },
    ];
    const base = hodgeResidualDag(edges);
    for (let seed = 1; seed <= 8; seed += 1) {
      const r = hodgeResidualDag(shuffle(edges, seed));
      expect(r.potentials).toEqual(base.potentials);
      expect(r.circulation).toBeCloseTo(base.circulation, 4);
      for (const v of Object.values(r.residualInflow)) expect(Math.abs(v)).toBeLessThan(1e-3);
    }
  });
});

describe("HBS_Pass3.12 River share TWAB/CVaR and cluster concavity (Section 3.4)", () => {
  const now = 2_000_000_000;
  it("a one hour flash deposit earns almost nothing over 168h", () => {
    const r = rollingShareTwabCvar(
      [
        { t: now - 3600, shares: 1_000_000 },
        { t: now - 1, shares: 0 },
      ],
      now,
    );
    expect(r.twabShares).toBeLessThan(1_000_000 / 100);
    expect(r.creditShares).toBe(0);
  });

  it("a steady holder earns full credit", () => {
    const r = rollingShareTwabCvar([{ t: now - 200 * 3600, shares: 500 }], now);
    expect(r.twabShares).toBe(500);
    expect(r.cvarShares).toBe(500);
    expect(r.creditShares).toBe(500);
  });

  it("splitting inside one nullifier cluster never beats holding in one wallet", () => {
    const one = clusterConcaveCredit([{ wallet: addr(1), cluster: "n1", credit: 400 }]);
    const split = clusterConcaveCredit([
      { wallet: addr(1), cluster: "n1", credit: 100 },
      { wallet: addr(2), cluster: "n1", credit: 100 },
      { wallet: addr(3), cluster: "n1", credit: 100 },
      { wallet: addr(4), cluster: "n1", credit: 100 },
    ]);
    expect(split).toBe(one);
    expect(one).toBe(20);
  });
});
