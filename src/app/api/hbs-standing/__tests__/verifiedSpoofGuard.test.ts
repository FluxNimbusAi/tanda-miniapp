// @vitest-environment node
// CSO-P0-01 (card t_9d121251): /api/hbs-standing must NEVER trust ?verified=1
// from the URL query string. verified_human derives strictly server-side from
// the :8096 /api/human-verified lane (+ Chain-480 AddressBook fallback), and
// sticky_quarantined=true forces verified_human=false.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { GET as getHbsStanding } from "@/app/api/hbs-standing/route";

const TARGET = "0x" + "c".repeat(40);
const ADDRESS_BOOK = "0x57b930D551e677CC36e2fA036Ae2fe8FdaE0330D";

function makeStandingReq(query: string, ip: string): NextRequest {
  return {
    nextUrl: new URL(`https://app.tandabill.world/api/hbs-standing?${query}`),
    headers: new Headers({ "x-forwarded-for": ip }),
  } as unknown as NextRequest;
}

interface HumanVerifiedStub {
  verified_human?: boolean;
  sticky_quarantined?: boolean;
}

function stubFetch(opts: {
  human: HumanVerifiedStub | "outage";
  chainVerifiedUntil?: number | null;
}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown, init?: { body?: string }) => {
      const u = String(url);
      if (u.includes("/api/human-verified")) {
        if (opts.human === "outage") {
          return new Response("upstream down", { status: 502 });
        }
        return new Response(JSON.stringify(opts.human), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      const body = typeof init?.body === "string" ? init.body : "[]";
      if (body.includes(ADDRESS_BOOK)) {
        // Chain-480 AddressBook eth_call lane
        const until = opts.chainVerifiedUntil ?? 0;
        const result =
          until > 0 ? "0x" + until.toString(16).padStart(64, "0") : "0x0";
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      // World Chain RPC batch -> all zeros (fresh wallet)
      const batch = JSON.parse(body) as Array<{ id: number }>;
      return new Response(
        JSON.stringify(batch.map((r) => ({ jsonrpc: "2.0", id: r.id, result: "0x0" }))),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("CSO-P0-01 ?verified=*** spoof rejection", () => {
  it("ignores ?verified=1 when the human-verified lane says false", async () => {
    stubFetch({ human: { verified_human: false, sticky_quarantined: false } });
    const res = await getHbsStanding(
      makeStandingReq(`address=${TARGET}&verified=1`, "198.51.100.11"),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.verified).toBe(false);
    expect(body.address).toBe(TARGET);
  });

  it("sticky_quarantined=true forces verified_human=false even when the lane says verified", async () => {
    stubFetch({ human: { verified_human: true, sticky_quarantined: true } });
    const res = await getHbsStanding(
      makeStandingReq(`address=${TARGET}&verified=1`, "198.51.100.12"),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.verified).toBe(false);
  });

  it("human-verified lane outage fails closed to verified=false", async () => {
    stubFetch({ human: "outage" });
    const res = await getHbsStanding(
      makeStandingReq(`address=${TARGET}&verified=1`, "198.51.100.13"),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.verified).toBe(false);
  });

  it("server-side truth: verified_human=true from the lane yields verified=true", async () => {
    stubFetch({ human: { verified_human: true, sticky_quarantined: false } });
    const res = await getHbsStanding(
      makeStandingReq(`address=${TARGET}`, "198.51.100.14"),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.verified).toBe(true);
  });

  it("Chain-480 AddressBook addressVerifiedUntil fallback verifies server-side", async () => {
    stubFetch({
      human: { verified_human: false, sticky_quarantined: false },
      chainVerifiedUntil: Math.floor(Date.now() / 1000) + 86_400, // +1 day
    });
    const res = await getHbsStanding(
      makeStandingReq(`address=${TARGET}&verified=1`, "198.51.100.15"),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.verified).toBe(true);
  });
});