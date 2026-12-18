// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { decodeFunctionData } from "viem";
import { NextRequest } from "next/server";

import TandaBillFactoryAbi from "@/abi/TandaBillFactory.json";
import TandaBillV2Abi from "@/abi/TandaBillV2.json";
import { addSeatCallBillData } from "@/lib/world/hooks";
import { laneAddSeat } from "@/lib/routerWrite";
import { parseCreateUrlPrefill } from "@/lib/createUrlPrefill";
import {
  OPEN_TABLE_SEAT_CHOICES,
  buildOpenTableClaimUrl,
  buildOpenTableDraftUrl,
  clampOpenTableSeats,
  parseOpenTableSearch,
} from "@/lib/openTableLink";
import {
  STANDING_FRESH_TTL_MS,
  STANDING_STALE_MAX_TTL_MS,
  getCachedBadgeSubject,
  getCachedStandingSubject,
  purgeStandingCacheSubject,
  resetStandingResilienceCacheForTests,
  setCachedBadgeSubject,
} from "@/lib/server/standingResilienceCache";
import { resetOpenTableStoreForTests } from "@/lib/server/openTableStore";
import { GET as openTableGet, POST as openTablePost } from "@/app/api/open-table/route";
import { GET as hbsStandingGet } from "@/app/api/hbs-standing/route";
import { GET as badgeGet } from "@/app/api/badge/[wallet]/route";

vi.mock("next-auth/react", () => ({
  SessionContext: React.createContext({
    status: "authenticated",
    data: {
      user: {
        walletAddress: "0x1111111111111111111111111111111111111111",
        username: "organizer",
      },
    },
    update: vi.fn(),
  }),
  useSession: () => ({
    status: "authenticated",
    data: {
      user: {
        walletAddress: "0x1111111111111111111111111111111111111111",
        username: "organizer",
      },
    },
  }),
  signIn: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/create",
}));

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    isInstalled: () => false,
    isInWorldApp: () => false,
    commandsAsync: {
      walletAuth: vi.fn(async () => ({ finalPayload: { status: "error" } })),
    },
  },
}));

vi.mock("@/lib/capability", async () => {
  const actual = await vi.importActual<typeof import("@/lib/capability")>("@/lib/capability");
  return {
    ...actual,
    probeCapability: () => "plain" as const,
  };
});

import { CreateBillForm } from "@/components/CreateBillForm";
import { AuthButton } from "@/components/AuthButton";

const BILL_ADDR = "0x2222222222222222222222222222222222222222" as const;
const CLEAN_WALLET = "0xF76b2c6e180f3cC75e9C8514357B20D5B6fA6D5F" as const;
const QUARANTINED_WALLET = "0x098B716B8Aaf21512996dC57EB0615e2383E2f96" as const;
const GUEST_1 = "0x3333333333333333333333333333333333333333" as const;
const GUEST_2 = "0x4444444444444444444444444444444444444444" as const;
const GUEST_3 = "0x5555555555555555555555555555555555555555" as const;

describe("Wave G2-LITE: Resilient Standing Cache, Open Table, and Profile Auth Copy", () => {
  beforeEach(() => {
    resetStandingResilienceCacheForTests();
    resetOpenTableStoreForTests();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    resetStandingResilienceCacheForTests();
    resetOpenTableStoreForTests();
  });

  it("bounds SWR badge cache TTL, expires beyond STALE_MAX, and purges quarantined subjects", () => {
    const now = 1_760_000_000_000;
    setCachedBadgeSubject(
      CLEAN_WALLET,
      {
        subjectLabel: "0xF76b...6D5F",
        bandId: "B1",
        score100: 69,
        statusText: "Trusted",
        actorKind: "poh",
        pocActive: true,
        humanCapUsdc: 50,
        guestCapUsdc: 25,
        worldChainHeadBlock: 123456,
      },
      now,
    );

    const freshHit = getCachedBadgeSubject(CLEAN_WALLET, now + 10_000);
    expect(freshHit).not.toBeNull();
    expect(freshHit?.ageSec).toBe(10);
    expect(freshHit?.ageSec).toBeLessThan(STANDING_FRESH_TTL_MS / 1000);

    const staleHit = getCachedBadgeSubject(CLEAN_WALLET, now + STANDING_FRESH_TTL_MS + 30_000);
    expect(staleHit).not.toBeNull();
    expect(staleHit?.snapshot.score100).toBe(69);

    const expired = getCachedBadgeSubject(CLEAN_WALLET, now + STANDING_STALE_MAX_TTL_MS + 1000);
    expect(expired).toBeNull();

    setCachedBadgeSubject(
      QUARANTINED_WALLET,
      {
        subjectLabel: "0x098B...2f96",
        bandId: "B1",
        score100: 50,
        statusText: "Starter",
        actorKind: "newcomer",
        pocActive: false,
        humanCapUsdc: 50,
        guestCapUsdc: 25,
        worldChainHeadBlock: null,
      },
      now,
    );
    purgeStandingCacheSubject(QUARANTINED_WALLET);
    expect(getCachedBadgeSubject(QUARANTINED_WALLET, now)).toBeNull();
    expect(getCachedStandingSubject(QUARANTINED_WALLET, now)).toBeNull();
  });

  it("quarantines 0x098B...2f96 at 0/100 ($0 cap, quarantined_bypass) across standing and SVG badge APIs", async () => {
    const standingReq = new NextRequest(
      `https://app.tandabill.world/api/hbs-standing?address=${QUARANTINED_WALLET}`,
    );
    const standingRes = await hbsStandingGet(standingReq);
    expect(standingRes.status).toBe(200);
    const standingJson = (await standingRes.json()) as {
      band: { id: string; effectiveCapUsdc: number };
      trustScore: { score100: number };
      quarantined: boolean;
      freshnessWatermark?: { cacheStatus?: string };
    };
    expect(standingJson.quarantined).toBe(true);
    expect(standingJson.trustScore.score100).toBe(0);
    expect(standingJson.band.effectiveCapUsdc).toBe(0);
    expect(standingJson.freshnessWatermark?.cacheStatus).toBe("quarantined_bypass");
    expect(getCachedStandingSubject(QUARANTINED_WALLET)).toBeNull();

    const badgeReq = new NextRequest(`https://app.tandabill.world/api/badge/${QUARANTINED_WALLET}`);
    const badgeRes = await badgeGet(badgeReq, { params: Promise.resolve({ wallet: QUARANTINED_WALLET }) });
    expect(badgeRes.status).toBe(200);
    expect(badgeRes.headers.get("X-TandaHBS-Quarantined")).toBe("true");
    expect(badgeRes.headers.get("X-TandaHBS-Cache-Status")).toBe("quarantined_bypass");
    expect(badgeRes.headers.get("X-TandaHBS-Degraded")).toBe("false");
    const svg = await badgeRes.text();
    expect(svg).toContain('data-freshness-status="quarantined_bypass"');
    expect(svg).toContain("Blocked");
    expect(svg).not.toContain("Band B1");
  });

  it("serves stale_while_revalidate badge safely on upstream failure without softening quarantine", async () => {
    setCachedBadgeSubject(
      CLEAN_WALLET,
      {
        subjectLabel: "0xF76b...6D5F",
        bandId: "B2",
        score100: 76,
        statusText: "Established",
        actorKind: "poh",
        pocActive: true,
        humanCapUsdc: 250,
        guestCapUsdc: 125,
        worldChainHeadBlock: 999999,
      },
      Date.now() - 120_000,
    );

    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("rpc_timeout"));

    const badgeReq = new NextRequest(`https://app.tandabill.world/api/badge/${CLEAN_WALLET}`);
    const badgeRes = await badgeGet(badgeReq, { params: Promise.resolve({ wallet: CLEAN_WALLET }) });
    expect(badgeRes.status).toBe(200);
    expect(badgeRes.headers.get("X-TandaHBS-Cache-Status")).toBe("stale_while_revalidate");
    expect(badgeRes.headers.get("X-TandaHBS-Degraded")).toBe("true");
    expect(badgeRes.headers.get("X-TandaHBS-Quarantined")).toBe("false");
    const svg = await badgeRes.text();
    expect(svg).toContain('data-freshness-status="stale_while_revalidate"');
    expect(svg).toContain("76");
  });

  it("builds strict domain-bound Open Table URLs, clamps 2..5 seats, and rejects social shortcuts", () => {
    expect(OPEN_TABLE_SEAT_CHOICES).toEqual([2, 3, 4, 5]);
    expect(clampOpenTableSeats(1)).toBeNull();
    expect(clampOpenTableSeats(6)).toBeNull();
    expect(clampOpenTableSeats("4")).toBe(4);

    const draftUrl = buildOpenTableDraftUrl({
      host: "app.tandabill.world",
      seats: 4,
      amount: "80",
      token: "USDC",
    });
    expect(draftUrl).toBe("https://app.tandabill.world/create?openTable=1&seats=4&amount=80");
    expect(draftUrl).not.toMatch(/wa\.me|whatsapp|cash\.app|telegram|t\.me/i);

    const claimUrl = buildOpenTableClaimUrl({
      host: "app.tandabill.world",
      bill: BILL_ADDR,
      seats: 3,
      amount: "60",
      token: "WLD",
    });
    expect(claimUrl).toBe(
      `https://app.tandabill.world/bills/${BILL_ADDR}?openTable=1&seats=3&amount=60&token=WLD`,
    );

    const parsed = parseOpenTableSearch("?openTable=1&seats=5&amount=120.50");
    expect(parsed).toEqual({
      openTable: true,
      targetSeats: 5,
      amount: "120.50",
      token: null,
    });

    const prefill = parseCreateUrlPrefill("?openTable=1&seats=4&amount=80");
    expect(prefill.openTable).toBe(true);
    expect(prefill.openTableSeats).toBe(4);
    expect(prefill.amount).toBe("80");
  });

  it("handles /api/open-table configure, idempotent claim, 403 quarantine veto, and 409 full-seat lock", async () => {
    const configReq = new NextRequest("https://app.tandabill.world/api/open-table", {
      method: "POST",
      body: JSON.stringify({ action: "configure", bill: BILL_ADDR, targetSeats: 3 }),
    });
    const configRes = await openTablePost(configReq);
    expect(configRes.status).toBe(200);
    const configured = (await configRes.json()) as { openTable: boolean; targetSeats: number; claims: unknown[] };
    expect(configured.openTable).toBe(true);
    expect(configured.targetSeats).toBe(3);
    expect(configured.claims).toEqual([]);

    const qReq = new NextRequest("https://app.tandabill.world/api/open-table", {
      method: "POST",
      body: JSON.stringify({
        action: "claim",
        bill: BILL_ADDR,
        targetSeats: 3,
        wallet: QUARANTINED_WALLET,
      }),
    });
    const qRes = await openTablePost(qReq);
    expect(qRes.status).toBe(403);

    const claim1Res = await openTablePost(
      new NextRequest("https://app.tandabill.world/api/open-table", {
        method: "POST",
        body: JSON.stringify({
          action: "claim",
          bill: BILL_ADDR,
          targetSeats: 3,
          wallet: GUEST_1,
          handle: "alice",
        }),
      }),
    );
    expect(claim1Res.status).toBe(200);

    // Idempotent duplicate claim from GUEST_1 does not consume extra seat.
    const dupRes = await openTablePost(
      new NextRequest("https://app.tandabill.world/api/open-table", {
        method: "POST",
        body: JSON.stringify({
          action: "claim",
          bill: BILL_ADDR,
          targetSeats: 3,
          wallet: GUEST_1,
        }),
      }),
    );
    expect(dupRes.status).toBe(200);
    const dupBody = (await dupRes.json()) as { claims: Array<{ wallet: string }> };
    expect(dupBody.claims).toHaveLength(1);

    const claim2Res = await openTablePost(
      new NextRequest("https://app.tandabill.world/api/open-table", {
        method: "POST",
        body: JSON.stringify({
          action: "claim",
          bill: BILL_ADDR,
          targetSeats: 3,
          wallet: GUEST_2,
        }),
      }),
    );
    expect(claim2Res.status).toBe(200);

    // Seats=3 leaves 2 open guest chairs; third claimant gets 409 conflict.
    const claim3Res = await openTablePost(
      new NextRequest("https://app.tandabill.world/api/open-table", {
        method: "POST",
        body: JSON.stringify({
          action: "claim",
          bill: BILL_ADDR,
          targetSeats: 3,
          wallet: GUEST_3,
        }),
      }),
    );
    expect(claim3Res.status).toBe(409);

    const getRes = await openTableGet(
      new NextRequest(`https://app.tandabill.world/api/open-table?bill=${BILL_ADDR}`),
    );
    expect(getRes.status).toBe(200);
    const fetched = (await getRes.json()) as { claims: Array<{ handle: string | null }> };
    expect(fetched.claims).toHaveLength(2);
    expect(fetched.claims[0]?.handle).toBe("alice");
  });

  it("encodes addSeatCallBillData and laneAddSeat byte-identically against Factory and V2 ABIs", () => {
    const op = addSeatCallBillData(BILL_ADDR, GUEST_1);
    const factoryCall = decodeFunctionData({
      abi: TandaBillFactoryAbi as never,
      data: op.data as `0x${string}`,
    });
    expect(factoryCall.functionName).toBe("callBill");
    expect((factoryCall.args?.[0] as string).toLowerCase()).toBe(BILL_ADDR.toLowerCase());

    const innerCall = decodeFunctionData({
      abi: TandaBillV2Abi as never,
      data: factoryCall.args?.[1] as `0x${string}`,
    });
    expect(innerCall.functionName).toBe("addSeat");
    expect((innerCall.args?.[0] as string).toLowerCase()).toBe(GUEST_1.toLowerCase());

    const routed = laneAddSeat(BILL_ADDR, GUEST_1);
    expect(routed.ops).toHaveLength(1);
    expect(routed.ops[0]?.data).toBe(op.data);
  });

  it("renders Open Table UI on CreateBillForm without upfront addresses and updates role=status cleanly", () => {
    const writeText = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ bills: [], schema: "tanda-hbs-standing/v1", metrics: { settledBills: 0, distinctCounterparties: 0 } }),
    } as Response);

    render(<CreateBillForm />);
    const toggle = screen.getByTestId("create-open-table-toggle");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");

    const panel = screen.getByTestId("create-open-table-panel");
    expect(panel).toBeInTheDocument();
    expect(screen.getByTestId("create-open-table-qr")).toBeInTheDocument();

    const seats4Btn = screen.getByTestId("create-open-table-seats-4");
    fireEvent.click(seats4Btn);
    expect(seats4Btn).toHaveAttribute("aria-pressed", "true");

    const urlBox = screen.getByTestId("create-open-table-url");
    expect(urlBox.textContent).toContain("https://app.tandabill.world/create?openTable=1&seats=4");

    const copyBtn = screen.getByTestId("create-open-table-copy");
    fireEvent.click(copyBtn);
    expect(copyBtn).not.toBeDisabled();
    expect(writeText).toHaveBeenCalledWith("https://app.tandabill.world/create?openTable=1&seats=4");
    expect(screen.getByTestId("create-open-table-copy-status")).toHaveTextContent("Copied Open Table link");
  });

  it("renders aligned hydrated plain-browser copy on AuthButton", async () => {
    render(<AuthButton />);
    const note = await screen.findByTestId("auth-plain-note");
    expect(note.textContent).toContain("Connect wallet or World App");
  });
});
