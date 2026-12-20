// Golden lane (node:test): TandaHBS v0.3 B1..B5 bands, $500 Guest ceiling,
// revocable HBA bounds, PSTI strict inequality, and A4 victim-refund zero penalty.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  GUEST_BISTANDER_CEILING_USDC,
  HBS_BANDS,
  STANDALONE_BOT_CEILING_USDC,
  assessBillComfort,
  checkPsti,
  computeHbaCapUsdc,
  deriveHbsProfile,
  evaluateA4VictimRefundPenalty,
} from "../hbsBand.ts";

const src = (rel: string) =>
  readFileSync(path.resolve(process.cwd(), "src", rel), "utf8").replace(/\r\n/g, "\n");

test("HBS-G1: B1..B5 canonical band caps match TandaHBS v0.3 SSOT (50/250/1500/5000/15000)", () => {
  assert.deepEqual(
    HBS_BANDS.map((b) => b.id),
    ["B1", "B2", "B3", "B4", "B5"],
  );
  assert.deepEqual(
    HBS_BANDS.map((b) => b.humanCapUsdc),
    [50, 250, 1500, 5000, 15000],
  );
  assert.deepEqual(
    HBS_BANDS.map((b) => b.hbaCapUsdc),
    [0, 0, 150, 750, 2500],
  );
  const fullFaith = deriveHbsProfile({
    actorClass: "verified_human",
    settledBills: 65,
    cleanEpochs: 18,
    distinctCounterparties: 16,
    earnedStandingUsdc: 20000,
  });
  assert.equal(fullFaith.band.id, "B5");
  assert.equal(fullFaith.effectiveCapUsdc, 15000);
});

test("HBS-G2: Guest / BiStander saturates at $500 zero-judgment CODEC ceiling (25/100/300/500/500) with equal escrow safety", () => {
  assert.equal(GUEST_BISTANDER_CEILING_USDC, 500);
  assert.deepEqual(
    HBS_BANDS.map((b) => b.guestCapUsdc),
    [25, 100, 300, 500, 500],
  );
  const b5Guest = deriveHbsProfile({
    actorClass: "guest_bistander",
    settledBills: 70,
    cleanEpochs: 20,
    distinctCounterparties: 20,
    earnedStandingUsdc: 1000,
  });
  assert.equal(b5Guest.band.id, "B5");
  assert.equal(b5Guest.effectiveCapUsdc, 500);
  assert.equal(b5Guest.zeroJudgment, true);
  assert.equal(b5Guest.equalEscrowSafety, true);
});

test("HBS-G3: Revocable HBA enforces min(mandate, band, rolling24h/n), instant 0 on revoke, and $250 permanent standalone ceiling", () => {
  assert.equal(STANDALONE_BOT_CEILING_USDC, 250);
  const bounded = computeHbaCapUsdc("B4", {
    active: true,
    revoked: false,
    mandateCapUsdc: 600,
    rolling24hRemainingUsdc: 900,
    concurrentSplits: 3, // 900 / 3 = 300 -> min(600, 750, 300) = 300
  });
  assert.equal(bounded.revokedOrInactive, false);
  assert.equal(bounded.effectiveCapUsdc, 300);

  const revoked = computeHbaCapUsdc("B5", {
    active: true,
    revoked: true,
    mandateCapUsdc: 2500,
    rolling24hRemainingUsdc: 5000,
    concurrentSplits: 1,
  });
  assert.equal(revoked.revokedOrInactive, true);
  assert.equal(revoked.effectiveCapUsdc, 0);

  const standalone = deriveHbsProfile({
    actorClass: "standalone_bot",
    settledBills: 100,
    cleanEpochs: 30,
    distinctCounterparties: 30,
    earnedStandingUsdc: 5000,
  });
  assert.equal(standalone.band.id, "B2");
  assert.equal(standalone.effectiveCapUsdc, 250);
});

test("HBS-G4: PSTI clamps unlocked band so cap sits strictly below earned standing above cold-start B1", () => {
  const cold = checkPsti("B1", 50, 0);
  assert.equal(cold.isColdStart, true);
  assert.equal(cold.satisfied, true);

  const eqViolation = checkPsti("B3", 1500, 1500);
  assert.equal(eqViolation.satisfied, false);

  const clamped = deriveHbsProfile({
    actorClass: "verified_human",
    settledBills: 15,
    cleanEpochs: 5,
    distinctCounterparties: 5,
    earnedStandingUsdc: 400, // qualifies behaviorally for B3 ($1500), PSTI permits B2 ($250 < $400)
  });
  assert.equal(clamped.band.id, "B2");
  assert.equal(clamped.effectiveCapUsdc, 250);
  assert.equal(clamped.pstiClamped, true);
  assert.equal(clamped.psti.satisfied, true);
});

test("HBS-G5: A4 griefing immunity guarantees 72h refundExpired() victim self-rescue carries zero TandaHBS penalty", () => {
  const penalty = evaluateA4VictimRefundPenalty(5);
  assert.equal(penalty.victimRefundCount, 5);
  assert.equal(penalty.standingPenaltyUsdc, 0);
  assert.equal(penalty.epochPenalty, 0);
  assert.equal(penalty.a4ZeroPenalty, true);

  const clean = deriveHbsProfile({
    actorClass: "verified_human",
    settledBills: 12,
    cleanEpochs: 5,
    distinctCounterparties: 4,
    earnedStandingUsdc: 2200,
    victimSelfRescueRefunds: 0,
  });
  const victim = deriveHbsProfile({
    actorClass: "verified_human",
    settledBills: 12,
    cleanEpochs: 5,
    distinctCounterparties: 4,
    earnedStandingUsdc: 2200,
    victimSelfRescueRefunds: 5,
  });
  assert.equal(victim.band.id, clean.band.id);
  assert.equal(victim.effectiveCapUsdc, clean.effectiveCapUsdc);

  const comfort = assessBillComfort(victim, 1200);
  assert.equal(comfort.withinCap, true);
  // U4.5b item-0: deliberate pin move — the wire name left the consumer copy
  // in the U4 prose purge. Semantic invariant kept and strengthened: claims
  // stay one-tap AND the 72h exit (self-rescue window) survives.
  assert.ok(comfort.summary.includes("one-tap claims"), "within-cap comfort copy keeps one-tap claims");
  assert.ok(comfort.summary.includes("72h exit intact"), "within-cap comfort copy keeps the 72h exit invariant");
});

test("HBS-G6: HbsTrustCard mounts on /profile and /create with semantic <article>/<details> and zero compliance-banned copy", () => {
  const card = src("components/HbsTrustCard/index.tsx");
  assert.match(card, /<article[\s\S]*data-testid=\{rootTestId\}/);
  assert.match(card, /<details[\s\S]*data-testid="hbs-band-details"/);
  assert.match(card, /per-seat claim/);
  assert.match(card, /72h self-rescue refund/);
  assert.match(card, /TandaHBS/);
  const bannedRe = new RegExp(["TB" + "TS", "\\$WL" + "D", "pays out" + " on its own", "loyalty" + " perks"].join("|"), "i");
  assert.ok(
    !bannedRe.test(card),
    "compliance-banned strings must never enter HbsTrustCard",
  );

  const prof = src("app/(protected)/profile/page.tsx");
  assert.match(prof, /(?:data-testid|testId)="profile-passport-card"/, "v3.0 Passport Trophy Card mounted on /profile");
  assert.match(prof, /testId="profile-signals-sheet"/, "v3.0 8-Axis/6-Chain bottom sheet mounted on /profile");
  assert.match(prof, /<OpenInWorldApp[\s\S]{0,300}?testId="profile-open-in-wa"/, "owner-ordered WA deep link mounted on /profile");
  assert.ok(!prof.includes("worldapp-cta"), "the bare retired literal stays forbidden");

  const create = src("app/(protected)/create/page.tsx");
  assert.match(create, /<(?:CreateBillForm|V3SplitComposer)(?:\s+\/>|\s[^>]*\/>)/, "/create mounts the focused V3SplitComposer Trophy Card");
  assert.match(create, /testId="create-companion-pill"/, "/create points companion deep-dives to tandabill.world");
});

test("HBS-G7: cross-repo hbs_band_vectors.json matches deriveHbsProfile across all boundaries and PSTI clamps", () => {
  const raw = readFileSync(
    path.resolve(process.cwd(), "src/lib/__tests__/hbs_band_vectors.json"),
    "utf8",
  );
  const payload = JSON.parse(raw) as {
    schema: string;
    vectors: Array<{
      id: string;
      address: string;
      settled_bills: number;
      distinct_counterparties: number;
      clean_epochs: number;
      earned_standing_usdc: number | null;
      requires_psti_standing: boolean;
      victim_self_rescue_refunds: number;
      expected_band: string;
    }>;
  };
  assert.equal(payload.schema, "tandahbs-band-vectors/v1");

  const FOUNDER = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";
  const DUST = "0x07fbbf42c9ab4c400932ff46ae6565f3d92f2142";
  for (const vec of payload.vectors) {
    const addr = vec.address.toLowerCase();
    const pinnedZero = addr === FOUNDER || addr === DUST;
    const derived = deriveHbsProfile({
      actorClass: "verified_human",
      settledBills: pinnedZero ? 0 : vec.settled_bills,
      cleanEpochs: pinnedZero ? 0 : vec.clean_epochs,
      distinctCounterparties: pinnedZero ? 0 : vec.distinct_counterparties,
      earnedStandingUsdc: pinnedZero ? 0 : Number(vec.earned_standing_usdc ?? 0),
      victimSelfRescueRefunds: vec.victim_self_rescue_refunds,
    });
    assert.equal(
      derived.band.id,
      vec.expected_band,
      `Golden vector ${vec.id}: expected ${vec.expected_band}, got ${derived.band.id}`,
    );
  }
});
