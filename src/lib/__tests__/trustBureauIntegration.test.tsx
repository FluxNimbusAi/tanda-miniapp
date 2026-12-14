// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getAddress } from "viem";
import fs from "node:fs";
import path from "node:path";
import type { NextRequest } from "next/server";

const OWNER = "0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F";
const HARRY = "0xb94da2a9cf4aee2be9efa8bfe8a6e781576154c5";

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: { isInstalled: vi.fn(() => true), share: vi.fn(), sendHapticFeedback: vi.fn() },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: "authenticated",
    data: { user: { walletAddress: OWNER } },
  }),
}));

import { GET as getHbsStanding } from "@/app/api/hbs-standing/route";
import { resetStandingQuotaForTests } from "@/lib/standingQuota";
import { HbsTrustCard } from "@/components/HbsTrustCard";
import { CreateBillForm } from "@/components/CreateBillForm";

function makeReq(params: string, headersInit?: Record<string, string>): NextRequest {
  return {
    nextUrl: { searchParams: new URLSearchParams(params) },
    headers: new Headers(headersInit),
  } as unknown as NextRequest;
}

function buildStandingPayload(opts: {
  address: string;
  worldUsername?: string | null;
  worldHandle?: string | null;
  used24h: number;
  dailyLimit: number;
  selfLookupExempt: boolean;
}) {
  const checksummed = getAddress(opts.address);
  return {
    schema: "tanda-hbs-standing/v1",
    address: checksummed,
    worldUsername: opts.worldUsername ?? null,
    worldHandle: opts.worldHandle ?? null,
    chainId: 480,
    txCount480: 18,
    isContract: false,
    verified: true,
    founderExcluded: false,
    degraded: false,
    metrics: {
      settledBills: 1,
      distinctCounterparties: 1,
      refundedSelfRescues: 0,
      openBills: 0,
    },
    band: {
      id: "B1",
      label: "Starter",
      humanCapUsdc: 50,
      guestCapUsdc: 25,
      hbaCapUsdc: 0,
      effectiveCapUsdc: 50,
      standaloneCapUsdc: 250,
      nextBandId: "B2",
      nextBandLabel: "Regular",
      progressPct: 25,
    },
    fairEscrowGuideline: {
      verifiedHumanCapUsdc: 50,
      guestBistanderCapUsdc: 25,
      sponsoredAgentCapUsdc: 0,
      standaloneBotCeilingUsdc: 250,
      firstSplitSuggestionUsdc: 25,
      verdict:
        "Fair Escrow Comfort Guideline: 50 USDC Verified Human / 25 USDC BiStander · Start safely <= 25 USDC.",
    },
    backgroundCheck: {
      entityType: "wallet",
      entityLabel: "Verified World App wallet (EOA)",
      isContract: false,
      activityMaturity: "Active wallet on Chain 480",
      washCycleNetted: 0,
      adverseFlags: [],
    },
    swarmEvaluation: {
      adjudicator: "FluxNimbusAI Multi-Agent Swarm",
      paywall: false,
      evidenceSha256: "a".repeat(64),
    },
    trustBureauUrl: `https://fluxnimbusai.com/tandabill/trust/?q=${encodeURIComponent(
      opts.worldHandle ?? checksummed,
    )}`,
    quota: {
      model: "zero_paywall_hbs_give_and_take",
      requesterTier: "B1",
      dailyLimit: opts.dailyLimit,
      used24h: opts.used24h,
      remaining24h: Math.max(0, opts.dailyLimit - opts.used24h),
      selfLookupExempt: opts.selfLookupExempt,
    },
    pillars: [
      { id: "identity", label: "Identity & Proof", status: "Good", detail: "World ID verified." },
      { id: "settlement", label: "Settled Bills", status: "Starter", detail: "1 settled bill." },
      { id: "breadth", label: "Counterparty Breadth", status: "Starter", detail: "1 distinct peer." },
      { id: "disputes", label: "Self-Rescues & Drops", status: "Clean", detail: "0 self-rescues." },
      { id: "chain", label: "World Chain History", status: "Active", detail: "18 confirmed txs." },
    ],
    nextSteps: ["Complete another multi-peer split to climb toward Regular (B2)."],
    governanceNote:
      "TandaHBS scoring rules remain proprietary to the AI Swarm so sybil rings cannot farm caps.",
  };
}

afterEach(() => {
  cleanup();
  resetStandingQuotaForTests();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("TandaHBS Wallet Trust Bureau & Pre-Split Integration", () => {
  it("returns fairEscrowGuideline, backgroundCheck, sha256, and enforces guest 15/day + B1 40/day + self-check exemption", async () => {
    resetStandingQuotaForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: unknown, init?: RequestInit) => {
        const rawBody = typeof init?.body === "string" ? init.body : "";
        let parsed: unknown = null;
        try {
          parsed = rawBody ? JSON.parse(rawBody) : null;
        } catch {
          parsed = null;
        }
        if (Array.isArray(parsed)) {
          return new Response(
            JSON.stringify(
              parsed.map((item: { id?: number; method?: string }) => ({
                jsonrpc: "2.0",
                id: item.id ?? 1,
                result: item.method === "eth_getTransactionCount" ? "0x12" : "0x",
              })),
            ),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (parsed && typeof parsed === "object" && "method" in parsed) {
          const item = parsed as { id?: number; method?: string };
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: item.id ?? 1,
              result: item.method === "eth_getTransactionCount" ? "0x12" : "0x",
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );

    const selfRes = await getHbsStanding(
      makeReq(`address=${OWNER}&verified=1&requester=${OWNER}`, {
        "x-forwarded-for": "203.0.113.99",
      }),
    );
    expect(selfRes.status).toBe(200);
    const selfBody = await selfRes.json();
    expect(selfBody.fairEscrowGuideline).toBeDefined();
    expect(selfBody.fairEscrowGuideline.verdict).toBeTruthy();
    expect(selfBody.backgroundCheck).toBeDefined();
    expect(selfBody.backgroundCheck.entityLabel).toBeTruthy();
    expect(selfBody.swarmEvaluation?.evidenceSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(selfBody.swarmEvaluation?.paywall).toBe(false);
    expect(selfBody.trustBureauUrl).toContain("https://fluxnimbusai.com/tandabill/trust/");
    expect(selfBody.quota?.selfLookupExempt).toBe(true);

    for (let i = 1; i <= 15; i += 1) {
      const hexSuffix = i.toString(16).padStart(4, "0");
      const peerAddr = `0x100000000000000000000000000000000000${hexSuffix}`;
      const guestRes = await getHbsStanding(
        makeReq(`address=${peerAddr}`, { "x-forwarded-for": "203.0.113.99" }),
      );
      expect(guestRes.status).toBe(200);
      const guestBody = await guestRes.json();
      expect(guestBody.quota?.requesterTier).toBe("open_guest");
      expect(guestBody.quota?.dailyLimit).toBe(15);
      expect(guestBody.quota?.remaining24h).toBe(15 - i);
    }

    const blockedRes = await getHbsStanding(
      makeReq("address=0x1000000000000000000000000000000000000010", {
        "x-forwarded-for": "203.0.113.99",
      }),
    );
    expect(blockedRes.status).toBe(429);
    const blockedBody = await blockedRes.json();
    expect(blockedBody.code).toBe("hbs_daily_quota_reached");
    expect(blockedBody.quota?.remaining24h).toBe(0);

    const b1Res = await getHbsStanding(
      makeReq(`address=0x2000000000000000000000000000000000000001&requester=${OWNER}`),
    );
    expect(b1Res.status).toBe(200);
    const b1Body = await b1Res.json();
    expect(b1Body.quota?.requesterTier).toBe("B1");
    expect(b1Body.quota?.dailyLimit).toBe(40);
    expect(b1Body.quota?.remaining24h).toBe(39);
    expect(b1Body.quota?.selfLookupExempt).toBe(false);
  });

  it("distinguishes Your Personal Standing vs Public Counterparty Check and links Trust Bureau in HbsTrustCard", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.startsWith("/api/hbs-standing")) {
          const parsed = new URL(url, "https://app.tandabill.world");
          const qAddr = (parsed.searchParams.get("address") ?? "").toLowerCase();
          if (qAddr.includes("harry") || qAddr === HARRY) {
            return new Response(
              JSON.stringify(
                buildStandingPayload({
                  address: HARRY,
                  worldUsername: "harry",
                  worldHandle: "@harry",
                  used24h: 1,
                  dailyLimit: 40,
                  selfLookupExempt: false,
                }),
              ),
              { status: 200, headers: { "content-type": "application/json" } },
            );
          }
          return new Response(
            JSON.stringify(
              buildStandingPayload({
                address: OWNER,
                used24h: 0,
                dailyLimit: 40,
                selfLookupExempt: true,
              }),
            ),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );

    render(<HbsTrustCard variant="profile" verified={true} walletAddress={OWNER} />);

    await waitFor(() => {
      expect(screen.getByTestId("hbs-subject-context-pill").textContent).toContain(
        "Your Personal Standing",
      );
    });
    expect(screen.getByTestId("hbs-full-report-link").getAttribute("href")).toContain("self=1");

    const lookupInput = screen.getByTestId("hbs-lookup-input") as HTMLInputElement;
    fireEvent.change(lookupInput, { target: { value: "@harry" } });
    fireEvent.submit(screen.getByTestId("hbs-lookup-form"));

    await waitFor(() => {
      expect(screen.getByTestId("hbs-subject-context-pill").textContent).toContain(
        "Public Counterparty Check",
      );
    });
    expect(screen.getByTestId("hbs-quota-pill").textContent).toContain(
      "39/40 daily checks left · 0 paywall",
    );
    expect(screen.getByTestId("hbs-trust-bureau-link").getAttribute("href")).toBe(
      "https://fluxnimbusai.com/tandabill/trust/?q=%40harry",
    );
    const fullHref = screen.getByTestId("hbs-full-report-link").getAttribute("href") ?? "";
    expect(fullHref).not.toContain("self=1");
    expect(fullHref.toLowerCase()).toContain(`requester=${OWNER.toLowerCase()}`);

    const codeAgentBox = screen.getByTestId("hbs-code-and-agent");
    expect(codeAgentBox.textContent).toContain("Code is Code");
    expect(screen.getByTestId("hbs-copy-agent-prompt")).toBeInTheDocument();
  });

  it("ships World Chain agent discovery files public/llms.txt and public/.well-known/agent.json without testnet strings", () => {
    const llmsPath = path.join(process.cwd(), "public", "llms.txt");
    const agentPath = path.join(process.cwd(), "public", ".well-known", "agent.json");
    expect(fs.existsSync(llmsPath)).toBe(true);
    expect(fs.existsSync(agentPath)).toBe(true);

    const llms = fs.readFileSync(llmsPath, "utf8");
    expect(llms).toContain("https://fluxnimbusai.com/mcp");
    expect(llms).not.toMatch(/sepolia|testnet|4801/i);

    const agentJson = JSON.parse(fs.readFileSync(agentPath, "utf8")) as {
      endpoints?: { mcp_streamable_http?: string };
      governance?: { code_is_code?: boolean; chain_id?: number };
    };
    expect(agentJson.endpoints?.mcp_streamable_http).toBe("https://fluxnimbusai.com/mcp");
    expect(agentJson.governance?.code_is_code).toBe(true);
    expect(agentJson.governance?.chain_id).toBe(480);
  });

  it("surfaces non-blocking TandaHBS counterparty check pill when entering a payee in CreateBillForm", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.startsWith("/api/hbs-standing")) {
          const parsed = new URL(url, "https://app.tandabill.world");
          const qAddr = (parsed.searchParams.get("address") ?? "").toLowerCase();
          if (qAddr === HARRY) {
            return new Response(
              JSON.stringify(
                buildStandingPayload({
                  address: HARRY,
                  worldUsername: "harry",
                  worldHandle: "@harry",
                  used24h: 1,
                  dailyLimit: 40,
                  selfLookupExempt: false,
                }),
              ),
              { status: 200, headers: { "content-type": "application/json" } },
            );
          }
          return new Response(
            JSON.stringify(
              buildStandingPayload({
                address: OWNER,
                used24h: 0,
                dailyLimit: 40,
                selfLookupExempt: true,
              }),
            ),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );

    render(<CreateBillForm />);

    const payeeInput = screen.getByTestId("create-payee") as HTMLInputElement;
    fireEvent.change(payeeInput, { target: { value: HARRY } });

    const trustPill = await screen.findByTestId("create-counterparty-trust");
    expect(trustPill.textContent).toContain("TandaHBS Check:");
    expect(trustPill.textContent).toContain("B1");
    expect(trustPill.textContent).toContain("Trust Report ↗");
  });

  it("surfaces inline 6-chain Trust Score, AA tag, and Caution banner in CreateBillForm and AA nextSteps in /api/hbs-standing", async () => {
    const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
    const AA_ADDR = "0x7777777777777777777777777777777777777777";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("usernames.worldcoin.org")) {
          if (url.includes("samaltman")) {
            return new Response(
              JSON.stringify({ username: "samaltman", address: AA_ADDR, profile_picture_url: null }),
              { status: 200, headers: { "content-type": "application/json" } },
            );
          }
          return new Response(JSON.stringify({}), { status: 404 });
        }
        if (url.startsWith("/api/hbs-standing")) {
          return new Response(
            JSON.stringify({
              ...buildStandingPayload({
                address: VITALIK,
                used24h: 2,
                dailyLimit: 40,
                selfLookupExempt: false,
              }),
              isContract: true,
              trustScore: {
                score100: 48,
                independentOfTandaBill: true,
                classification: "risky_caution",
                classificationLabel: "Caution · Risk Indicators Detected",
              },
              cautionIndicators: [
                {
                  id: "public_sink_low_poh_usage",
                  severity: "advisory",
                  label: "Public Token Sink · Zero Personal PoH Usage",
                  detail: "High external activity with 0 personal World Chain outbound txs.",
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        const rawBody = typeof init?.body === "string" ? init.body : "";
        const parsed = rawBody ? JSON.parse(rawBody) : [];
        if (Array.isArray(parsed)) {
          return new Response(
            JSON.stringify(
              parsed.map((item: { id?: number; method?: string }) => ({
                jsonrpc: "2.0",
                id: item.id ?? 1,
                result:
                  item.method === "eth_getCode"
                    ? "0x60806040"
                    : item.method === "eth_getTransactionCount"
                      ? "0x2"
                      : "0x0",
              })),
            ),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );

    const apiRes = await getHbsStanding(makeReq(`address=${AA_ADDR}&verified=0`));
    expect(apiRes.status).toBe(200);
    const apiBody = (await apiRes.json()) as { isContract: boolean; nextSteps: string[] };
    expect(apiBody.isContract).toBe(true);
    expect(apiBody.nextSteps.some((s) => /Smart Contract \/ Account-Abstraction/i.test(s))).toBe(true);
    expect(apiBody.nextSteps.some((s) => /Verify once with World ID/i.test(s))).toBe(false);

    const worldSafeRes = await getHbsStanding(makeReq(`username=samaltman&verified=0`));
    expect(worldSafeRes.status).toBe(200);
    const worldSafeBody = (await worldSafeRes.json()) as {
      isContract: boolean;
      worldUsername: string | null;
      nextSteps: string[];
    };
    expect(worldSafeBody.isContract).toBe(true);
    expect(worldSafeBody.worldUsername).toBe("samaltman");
    expect(worldSafeBody.nextSteps.some((s) => /Verify once with World ID/i.test(s))).toBe(true);

    const agentRes = await getHbsStanding(makeReq(`username=samaltman&actor=agent&verified=0`));
    expect(agentRes.status).toBe(200);
    const agentBody = (await agentRes.json()) as { nextSteps: string[] };
    expect(agentBody.nextSteps.some((s) => /bounded contract \/ agent caps/i.test(s))).toBe(true);
    expect(agentBody.nextSteps.some((s) => /Verify once with World ID/i.test(s))).toBe(false);

    const FOUNDER = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";
    const founderRes = await getHbsStanding(makeReq(`address=${FOUNDER}&verified=0`));
    expect(founderRes.status).toBe(200);
    const founderBody = (await founderRes.json()) as { nextSteps: string[] };
    expect(founderBody.nextSteps).toEqual([
      "Founder wallets stay permanently pinned at neutral Band 1 with zero score advantage.",
    ]);

    render(<CreateBillForm />);
    const payeeInput = screen.getByTestId("create-payee") as HTMLInputElement;
    fireEvent.change(payeeInput, { target: { value: VITALIK } });

    const trustPill = await screen.findByTestId("create-counterparty-trust");
    expect(trustPill.textContent).toContain("Trust 48/100");
    expect(trustPill.textContent).toContain("Smart Contract / AA");
    const cautionEl = await screen.findByTestId("create-counterparty-caution");
    expect(cautionEl.textContent).toContain("Public Token Sink");
  });
});
