// @vitest-environment node
import { generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import { NextRequest } from "next/server";
import { encodeAbiParameters } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetStandingQuotaForTests } from "@/lib/standingQuota";
import { GET, POST } from "../route";

function spkiRawEd25519Key(pubSpkiDer: Buffer): `0x${string}` {
  const raw = pubSpkiDer.subarray(pubSpkiDer.length - 32);
  return `0x${raw.toString("hex")}`;
}

function makeSignedJfs(opts: {
  fid?: number;
  type?: string;
  eventObj?: Record<string, unknown>;
  tamperSig?: boolean;
}) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pubDer = publicKey.export({ format: "der", type: "spki" });
  const keyHex = spkiRawEd25519Key(pubDer);
  const hdrObj = {
    fid: opts.fid ?? 4242,
    type: opts.type ?? "app_key",
    key: keyHex,
  };
  const header = Buffer.from(JSON.stringify(hdrObj), "utf8").toString("base64url");
  const payload = Buffer.from(
    JSON.stringify(opts.eventObj ?? { event: "frame_added" }),
    "utf8",
  ).toString("base64url");
  const sigBuf = cryptoSign(null, Buffer.from(`${header}.${payload}`, "utf8"), privateKey);
  if (opts.tamperSig) sigBuf[0] ^= 0xff;
  return {
    envelope: { header, payload, signature: sigBuf.toString("base64url") },
    keyHex,
  };
}

function makePost(body: string, ip = "2001:db8:cafe:1234::1") {
  return new NextRequest("https://app.tandabill.world/api/farcaster/webhook", {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      "x-vercel-forwarded-for": ip,
    },
  });
}

function mockKeyRegistryResult(state: number, keyType: number) {
  return encodeAbiParameters(
    [{ type: "tuple", components: [{ type: "uint8" }, { type: "uint32" }] }],
    [[state, keyType]],
  );
}

beforeEach(() => {
  resetStandingQuotaForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetStandingQuotaForTests();
});

describe("CSO-P0-04 /api/farcaster/webhook fail-closed JFS verification", () => {
  it("rejects GET with 405 Method Not Allowed", async () => {
    const res = await GET();
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });

  it("rejects unsigned empty POST and invalid Ed25519 signature with 401", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const emptyRes = await POST(makePost("{}"));
    expect(emptyRes.status).toBe(401);

    const { envelope } = makeSignedJfs({ tamperSig: true });
    const badSigRes = await POST(makePost(JSON.stringify(envelope)));
    expect(badSigRes.status).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects > 16 KiB payload with 413 and untrusted notification URL with 401", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const oversize = await POST(makePost("a".repeat(16 * 1024 + 10)));
    expect(oversize.status).toBe(413);

    const { envelope } = makeSignedJfs({
      eventObj: {
        event: "notifications_enabled",
        notificationDetails: { url: "https://evil.attacker.invalid/hook", token: "abc" },
      },
    });
    const evilUrlRes = await POST(makePost(JSON.stringify(envelope)));
    expect(evilUrlRes.status).toBe(401);
    expect((await evilUrlRes.json()).error).toBe("untrusted_notification_host");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("fails closed 401 when Optimism KeyRegistry key is inactive and passes 200 when active", async () => {
    const { envelope } = makeSignedJfs({
      eventObj: {
        event: "notifications_enabled",
        notificationDetails: { url: "https://api.farcaster.xyz/v1/frame-notifications", token: "tok1" },
      },
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: mockKeyRegistryResult(2, 1) }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    const revokedRes = await POST(makePost(JSON.stringify(envelope), "2001:db8:cafe:9999::2"));
    expect(revokedRes.status).toBe(401);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: mockKeyRegistryResult(1, 1) }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    const okRes = await POST(makePost(JSON.stringify(envelope), "2001:db8:cafe:9999::3"));
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ ok: true });
  });

  it("throttles >30 POST requests per minute per IPv6 /64 subnet with 429", async () => {
    vi.stubGlobal("fetch", vi.fn());
    for (let i = 1; i <= 30; i += 1) {
      const r = await POST(makePost("{}", `2001:db8:dead:beef::${i.toString(16)}`));
      expect(r.status).toBe(401);
    }
    const throttled = await POST(makePost("{}", "2001:db8:dead:beef::ff"));
    expect(throttled.status).toBe(429);
  });
});
