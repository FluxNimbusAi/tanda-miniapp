// @vitest-environment node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const H = vi.hoisted(() => ({
  siweImpl: vi.fn(),
  userInfoImpl: vi.fn(),
  session: null as { user?: { walletAddress?: string } } | null,
}));

vi.mock("@worldcoin/minikit-js/siwe", () => ({
  verifySiweMessage: (...args: unknown[]) => H.siweImpl(...args),
}));
vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: { getUserInfo: (...args: unknown[]) => H.userInfoImpl(...args) },
}));
vi.mock("@/auth", () => ({
  auth: async () => H.session,
}));

import { authorizeWallet, resetConsumedNoncesForTesting } from "@/auth/authorize";
import { hashNonce } from "@/auth/wallet/client-helpers";
import {
  extractTrustedClientIpKey,
  normalizeClientIpToSubnet,
  resetCsoHbsShield,
} from "@/lib/csoHbsShield";
import {
  MAX_SAFE_AA_NONCE,
  QUARANTINED_DUST,
  isVerifiedSafeProxy,
  parseStrictAbiUint64,
} from "@/lib/multichainTrustEngine";
import { resetStandingQuotaForTests } from "@/lib/standingQuota";
import { GET as getHbsStanding } from "@/app/api/hbs-standing/route";
import { POST as postNotify } from "@/app/api/notify/route";
import { POST as postCeKaizen, GET as getCeKaizen } from "@/app/api/ce-kaizen/route";
import { resetCeKaizenForTests } from "@/lib/ceKaizenAirlock";

function makeStandingReq(query: string, headers: Record<string, string> = {}): NextRequest {
  return {
    nextUrl: new URL(`https://app.tandabill.world/api/hbs-standing?${query}`),
    headers: new Headers(headers),
  } as unknown as NextRequest;
}

describe("CSO Pass-2 Red-Team Security Hardening Suite (t_9d108009)", () => {
  const ORIG_NODE_ENV = process.env.NODE_ENV;
  const ORIG_VERCEL_ENV = process.env.VERCEL_ENV;
  const ORIG_HMAC = process.env.HMAC_SECRET_KEY;

  beforeEach(() => {
    H.session = null;
    H.siweImpl.mockReset();
    H.userInfoImpl.mockReset();
    resetConsumedNoncesForTesting();
    resetStandingQuotaForTests();
    resetCsoHbsShield();
    resetCeKaizenForTests();
  });

  afterEach(() => {
    (process.env as Record<string, string | undefined>).NODE_ENV = ORIG_NODE_ENV;
    if (ORIG_VERCEL_ENV === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = ORIG_VERCEL_ENV;
    if (ORIG_HMAC === undefined) delete process.env.HMAC_SECRET_KEY;
    else process.env.HMAC_SECRET_KEY = ORIG_HMAC;
    vi.unstubAllGlobals();
  });

  it("RT-WEB-04: normalizes IPv6 /64 subnets and takes last trusted XFF hop", () => {
    const ipA = normalizeClientIpToSubnet("2001:db8:abcd:0012:0001:0002:0003:0004");
    const ipB = normalizeClientIpToSubnet("2001:db8:abcd:12:ffff:eeee:dddd:cccc");
    expect(ipA).toBe("v6:2001:0db8:abcd:0012::/64");
    expect(ipB).toBe(ipA);

    // Spoofed leading XFF hop is ignored in favor of last proxy-appended hop
    const h1 = new Headers({ "x-forwarded-for": "1.2.3.4, 198.51.100.42" });
    const h2 = new Headers({ "x-forwarded-for": "5.6.7.8, 198.51.100.42" });
    expect(extractTrustedClientIpKey(h1)).toBe(extractTrustedClientIpKey(h2));

    // Missing IP headers never return null (collapse to deterministic anon bucket)
    expect(extractTrustedClientIpKey(new Headers())).toMatch(/^ip:[0-9a-f]{16}$/);
  });

  it("RT-WEB-01 + RT-WEB-05: defeats ?requester=target self-exempt rotation, enforces Cache-Control: no-store, and clamps quarantined dust contract to B1", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const s = String(input);
        if (s.includes("usernames.worldcoin.org")) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        if (s.includes("bill_snapshot") || s.includes("/api/bills-for")) {
          return new Response(
            JSON.stringify({
              bills: [
                {
                  bill_id: "0x1111111111111111111111111111111111111111",
                  bill_address: "0x1111111111111111111111111111111111111111",
                  status: "executed",
                  legs: [
                    { who: QUARANTINED_DUST, what: "payee", amount_units: 500_000_000 },
                    { who: "0x2222222222222222222222222222222222222222", what: "payer", amount_units: 500_000_000 },
                  ],
                },
              ],
              settlements: [],
            }),
            { status: 200 },
          );
        }
        const rawBody = typeof init?.body === "string" ? init.body : "[]";
        const batch = JSON.parse(rawBody) as Array<{ id: number }>;
        return new Response(
          JSON.stringify(batch.map((r) => ({ jsonrpc: "2.0", id: r.id, result: "0x0" }))),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    // Quarantined dust contract stays clamped at B1 with Cache-Control: no-store
    const qRes = await getHbsStanding(
      makeStandingReq(`address=${QUARANTINED_DUST}&verified=1`, {
        "x-forwarded-for": "198.51.100.11",
      }),
    );
    expect(qRes.status).toBe(200);
    expect(qRes.headers.get("Cache-Control")).toBe("no-store");
    const qJson = await qRes.json();
    expect(qJson.band.id).toBe("B1");
    expect(qJson.cautionIndicators.some((c: { id: string }) => c.id === "quarantined_dust_contract")).toBe(true);

    // Attacker tries ?address=T_i&requester=T_i across 18 distinct targets from one IPv6 /64
    let blockedAt = -1;
    for (let i = 1; i <= 18; i += 1) {
      const target = `0x300000000000000000000000000000000000${i.toString(16).padStart(4, "0")}`;
      const res = await getHbsStanding(
        makeStandingReq(`address=${target}&requester=${target}`, {
          "x-forwarded-for": `2001:db8:7777:8888::${i.toString(16)}`,
        }),
      );
      if (res.status === 429) {
        blockedAt = i;
        break;
      }
      if (i > 1) {
        const body = await res.json();
        expect(body.quota.selfLookupExempt).toBe(false);
        expect(body.quota.requesterTier).toBe("open_guest");
      }
    }
    expect(blockedAt).toBe(17); // 1 pinned self-lookup + 15 guest lookups -> 17th blocked 429!
  });

  it("RT-WEB-10: rejects self-implemented 0xaffed0e0 Safe nonce spoofing and caps uint64 nonces safely", () => {
    // Legitimate World App SafeProxy bytecode (contains masterCopy() a619486e, no affed0e0)
    expect(isVerifiedSafeProxy("0x60806040527fa619486e00000000")).toBe(true);
    // EIP-1167 minimal proxy
    expect(
      isVerifiedSafeProxy(
        "0x363d3d373d3d3d363d7329fcb43b46531bca003ddc8fcb67ffe91900c7625af43d82803e903d91602b57fd5bf3",
      ),
    ).toBe(true);
    // Malicious contract implementing its own nonce() selector (0xaffed0e0)
    expect(isVerifiedSafeProxy("0x608060405263affed0e060e01b81527fa619486e")).toBe(false);
    // Arbitrary non-Safe contract
    expect(isVerifiedSafeProxy("0x608060405260043610610055")).toBe(false);

    // uint64 max (0xffffffffffffffff) is clamped to MAX_SAFE_AA_NONCE without precision loss
    expect(parseStrictAbiUint64(`0x${"0".repeat(48)}ffffffffffffffff`)).toBe(MAX_SAFE_AA_NONCE);
  });

  it("RT-WEB-03 + RT-WEB-14: rejects placeholder HMAC in Docker NODE_ENV=production and enforces SIWE domain & NaN/expired timestamps", async () => {
    delete process.env.VERCEL_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.HMAC_SECRET_KEY = "changeme";
    const nonce = "a".repeat(32);
    const forged = crypto.createHmac("sha256", "changeme").update(nonce).digest("hex");

    expect(() => hashNonce({ nonce })).toThrow();
    await expect(
      authorizeWallet({
        nonce,
        signedNonce: forged,
        finalPayloadJson: JSON.stringify({ message: "m", signature: "0x01" }),
      }),
    ).resolves.toBeNull();

    // Real secret + SIWE NaN expiration_time / expired / foreign domain must fail closed
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
    process.env.HMAC_SECRET_KEY = "strong-test-hmac-secret-key-for-siwe";
    const sign = (n: string) =>
      crypto.createHmac("sha256", process.env.HMAC_SECRET_KEY!).update(n).digest("hex");

    const cases = [
      { address: "0x1111111111111111111111111111111111111111", expiration_time: "not-a-date" },
      { address: "0x1111111111111111111111111111111111111111", expiration_time: "2020-01-01T00:00:00Z" },
      { address: "0x1111111111111111111111111111111111111111", domain: "evil-phish.example" },
    ];
    for (let idx = 0; idx < cases.length; idx += 1) {
      const n = `${idx}`.repeat(32);
      H.siweImpl.mockResolvedValueOnce({ isValid: true, siweMessageData: cases[idx] });
      const out = await authorizeWallet({
        nonce: n,
        signedNonce: sign(n),
        finalPayloadJson: JSON.stringify({ message: "siwe", signature: "0x1234" }),
      });
      expect(out).toBeNull();
    }
  });

  it("RT-WEB-06 + RT-WEB-15: blocks /api/notify query-smuggling, cross-origin session CSRF, and HTML upstream reflection", async () => {
    process.env.MINIKIT_APP_ID = "app_test_cso";
    process.env.MINIKIT_API_KEY = `mk-${process.pid}`;
    process.env.NOTIFY_INTERNAL_KEY = `nk-${process.pid}`;

    const basePayload = {
      wallet_addresses: ["0x1111111111111111111111111111111111111111"],
      localisations: [{ language: "en", title: "Split ready", message: "Tap to view" }],
      mini_app_path: "/home&app_id=app_attacker",
      idempotency_key: `cso:test:${Date.now()}`,
    };

    // Query smuggling in root-relative mini_app_path rejected with 400
    const smuggleRes = await postNotify(
      new Request("https://app.tandabill.world/api/notify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${process.env.NOTIFY_INTERNAL_KEY}`,
        },
        body: JSON.stringify(basePayload),
      }),
    );
    expect(smuggleRes.status).toBe(400);

    // Cross-origin session POST rejected with 403 CSRF guard
    H.session = { user: { walletAddress: "0x1111111111111111111111111111111111111111" } };
    const csrfRes = await postNotify(
      new Request("https://app.tandabill.world/api/notify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example",
          host: "app.tandabill.world",
        },
        body: JSON.stringify({ ...basePayload, mini_app_path: "/home" }),
      }),
    );
    expect(csrfRes.status).toBe(403);
    H.session = null;

    // Non-JSON HTML upstream error sanitized to application/json
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html><script>alert(1)</script></html>", {
        status: 502,
        headers: { "content-type": "text/html" },
      })),
    );
    const htmlErrRes = await postNotify(
      new Request("https://app.tandabill.world/api/notify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${process.env.NOTIFY_INTERNAL_KEY}`,
        },
        body: JSON.stringify({
          ...basePayload,
          mini_app_path: "/home",
          idempotency_key: `cso:html:${Date.now()}`,
        }),
      }),
    );
    expect(htmlErrRes.status).toBe(502);
    expect(htmlErrRes.headers.get("content-type")).toContain("application/json");
    const errBody = await htmlErrRes.json();
    expect(errBody.error).toBe("upstream non-json error");
  });

  it("RT-WEB-09 + RT-WEB-11: enforces /api/ce-kaizen non-null IP limit, allowlisted CORS, 16KB cap, and digest handle redaction", async () => {
    const valid = {
      track: "quick",
      persona: "everyday",
      reaction: "idea",
      focusStep: 1,
      handle: "@sensitivehandle",
      note: "Clear 5-minute Permit2 approval countdown beside the USDC amount box.",
      interaction: { stepsVisited: 2, chaptersVisited: 0, testedRescue: true, personaSwitches: 0, dwellBucket: "engaged" },
    };

    // Missing IP headers still enforce 5/day limit via ip:anon fallback + no wildcard CORS on foreign origin
    for (let i = 1; i <= 5; i += 1) {
      const r = await postCeKaizen({
        headers: new Headers({ origin: "https://evil.example" }),
        json: async () => ({ ...valid, note: `${valid.note} #${i}` }),
      } as unknown as NextRequest);
      expect(r.status).toBe(200);
      expect(r.headers.get("Access-Control-Allow-Origin")).toBeNull();
    }
    const sixth = await postCeKaizen({
      headers: new Headers(),
      json: async () => ({ ...valid, note: `${valid.note} #6` }),
    } as unknown as NextRequest);
    expect(sixth.status).toBe(429);

    // Oversized >16KB payload rejected with 413
    const huge = await postCeKaizen({
      headers: new Headers({ origin: "https://app.tandabill.world" }),
      json: async () => ({ ...valid, note: "x".repeat(17_000) }),
    } as unknown as NextRequest);
    expect(huge.status).toBe(413);
    expect(huge.headers.get("Access-Control-Allow-Origin")).toBe("https://app.tandabill.world");

    // Public digest redacts raw @handle
    const digestRes = await getCeKaizen();
    const digest = await digestRes.json();
    expect(digest.recentCleanItems[0].handle).toBe("@se***");
    expect(digest.recentCleanItems[0].handle).not.toContain("sensitivehandle");
  });

  it("P2-RT-03.B + P2-RT-04 + RT-WEB-13: verifies SECURITY.md OPSEC, workflow least-privilege permissions, and bare-apex World CSP", () => {
    const root = process.cwd();
    const secMd = fs.readFileSync(path.join(root, "SECURITY.md"), "utf8");
    expect(secMd).not.toContain("support@fluxnimbusai.com");
    expect(secMd).toContain("tandabill-support@agentmail.to");

    for (const wf of ["ci.yml", "lighthouse.yml", "ssot-parity.yml"]) {
      const yml = fs.readFileSync(path.join(root, ".github", "workflows", wf), "utf8");
      expect(yml, wf).toMatch(/permissions:\s*\n\s*contents:\s*read/);
    }

    const nextCfg = fs.readFileSync(path.join(root, "next.config.ts"), "utf8");
    const vercelCfg = fs.readFileSync(path.join(root, "vercel.json"), "utf8");
    for (const cfg of [nextCfg, vercelCfg]) {
      expect(cfg).toContain("https://world.org");
      expect(cfg).toContain("https://worldcoin.org");
      expect(cfg).toContain("https://world-id-assets.com");
    }
  });
});
