// P1.1b wiring lane (t_p11b_nudge_render): the engine ↔ /api/notify seam
// contract, driven through the REAL route handler with a stubbed upstream.
// The cadence-nudge engine (tanda services/nudge_engine.py notify_payload,
// pinned by its --self-test) sends a ROOT-RELATIVE mini_app_path ("/home")
// and treats only `200 + {ok:true|deduped:true}` as sent. Before this lane
// both facts broke the seam: bare paths were 400'd and successful sends
// (World's {status:"success"} schema, no `ok` field) were passed through
// verbatim — every nudge dead-lettered after 3 retries. These tests pin the
// fixed contract so neither leg can silently regress.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// route.ts statically imports @/auth (next-auth), whose module-load chain
// ('next-auth/lib/env.js' -> 'next/server') cannot resolve inside the vitest
// worker — this suite failed at COLLECT time with ERR_MODULE_NOT_FOUND until
// the leg was mocked (vi.mock is hoisted above imports). The dispatcher's
// auth gate is "internal bearer OR session"; pinning the session leg to
// "no session" keeps every bearer/401 expectation honest while making
// collection deterministic on every runner and OS. The app itself still
// builds against the real auth module (CI `npm run build` covers that leg).
const H = vi.hoisted(() => ({
  session: null as { user?: { walletAddress?: string } } | null,
}));

vi.mock('@/auth', () => ({ auth: async () => H.session }));

import { POST } from '../route';

const W1 = '0x1111111111111111111111111111111111111111';
const W2 = '0x2222222222222222222222222222222222222222';
const APP_ID = 'app_test_seam';
// Runtime-generated so nothing secret-shaped is ever committed.
const INTERNAL = `itest-${process.pid}-${Date.now()}`;

type UpstreamCall = { url: string; body: Record<string, unknown> };
let calls: UpstreamCall[] = [];
let upstreamStatus = 200;
let upstreamJson: unknown = { status: 'success', app_id: APP_ID };

function makeReq(body: unknown, bearer?: string): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  return new Request('http://localhost/api/notify', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

/** Verbatim shape of nudge_engine.py::notify_payload output (L433-443). */
function enginePayload(over: Record<string, unknown> = {}) {
  return {
    wallet_addresses: [W1, W2],
    localisations: [
      {
        language: 'en',
        title: "You're 1 of 3 holding up Team dinner — tap to confirm",
        message: 'Settlement expires in 52h — confirm now or escrow auto-refunds',
      },
    ],
    mini_app_path: '/home',
    idempotency_key: `n2b:0xabc0:0:${W1}:${Date.now()}:${Math.random()}`,
    ...over,
  };
}

async function post(body: unknown, bearer = INTERNAL) {
  const res = await POST(makeReq(body, bearer));
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

beforeEach(() => {
  H.session = null;
  calls = [];
  upstreamStatus = 200;
  upstreamJson = { status: 'success', app_id: APP_ID };
  process.env.MINIKIT_APP_ID = APP_ID;
  process.env.MINIKIT_API_KEY = `mk-test-${process.pid}`;
  process.env.NOTIFY_INTERNAL_KEY = INTERNAL;
  delete process.env.NEXT_PUBLIC_APP_ID;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: unknown, init: unknown) => {
      const opts = init as { body: string };
      calls.push({ url: String(url), body: JSON.parse(opts.body) as Record<string, unknown> });
      return Response.json(upstreamJson, { status: upstreamStatus });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('engine → dispatcher: mini_app_path seam (fix #1)', () => {
  it('root-relative "/home" resolves to the canonical worldapp:// deep link', async () => {
    const { status, json } = await post(enginePayload());
    expect(status).toBe(200);
    expect(json.ok).toBe(true); // engine L584 success test
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://developer.worldcoin.org/api/v2/minikit/send-notification');
    expect(calls[0].body.mini_app_path).toBe(
      `worldapp://mini-app?app_id=${APP_ID}&path=/home`,
    );
    expect(calls[0].body.app_id).toBe(APP_ID);
    expect(calls[0].body.wallet_addresses).toEqual([W1, W2]);
  });

  it('full worldapp:// links pinned to this app_id pass through untouched', async () => {
    const deep = `worldapp://mini-app?app_id=${APP_ID}&path=/history`;
    await post(enginePayload({ mini_app_path: deep }));
    expect(calls[0].body.mini_app_path).toBe(deep);
  });

  it('protocol-relative, schemeless, and javascript: paths are still 400', async () => {
    for (const p of ['//evil.example/x', 'home', 'javascript:alert(1)']) {
      const { status, json } = await post(enginePayload({ mini_app_path: p }));
      expect(status, p).toBe(400);
      expect(json.ok).toBe(false);
    }
    expect(calls).toHaveLength(0); // nothing smuggled upstream
  });

  it('omitted path still falls back to /home deep link (pre-existing behavior)', async () => {
    const noPath: Record<string, unknown> = { ...enginePayload() };
    delete noPath.mini_app_path; // no unused-var destructuring (next build lint)
    await post(noPath);
    expect(calls[0].body.mini_app_path).toBe(
      `worldapp://mini-app?app_id=${APP_ID}&path=/home`,
    );
  });
});

describe('engine → dispatcher: response contract (fix #2)', () => {
  it('2xx upstream merges ok:true while keeping World fields for in-app callers', async () => {
    upstreamJson = { status: 'success', app_id: APP_ID, result: { total_sent: 2 } };
    const { status, json } = await post(enginePayload());
    expect(status).toBe(200);
    expect(json).toEqual({
      status: 'success',
      app_id: APP_ID,
      result: { total_sent: 2 },
      ok: true,
    });
  });

  it('non-2xx upstream stays verbatim — no ok, engine keeps rows queued', async () => {
    upstreamStatus = 502;
    upstreamJson = { status: 'error', detail: 'upstream flaked' };
    const { status, json } = await post(enginePayload());
    expect(status).toBe(502);
    expect(json.ok).toBeUndefined();
  });

  it('idempotent replay short-circuits with {ok:true,deduped:true}, zero upstream calls', async () => {
    const key = 'n2b:replay:0:' + Date.now();
    const a = await post(enginePayload({ idempotency_key: key }));
    const b = await post(enginePayload({ idempotency_key: key }));
    expect(a.json.ok).toBe(true);
    expect(b.json).toEqual({ ok: true, deduped: true });
    expect(calls).toHaveLength(1);
  });

  it('duplicate wallets collapse before egress (route dedup, spec §4)', async () => {
    await post(enginePayload({ wallet_addresses: [W1, W1, W2] }));
    expect(calls[0].body.wallet_addresses).toEqual([W1, W2]);
  });
});

describe('dispatcher auth + config gates (engine retry semantics)', () => {
  it('no bearer + no session → 401 unauthorized (never reaches upstream)', async () => {
    // NOTE: post(body, undefined) would silently apply the INTERNAL default
    // (JS default-parameter semantics) — go through makeReq with no bearer so
    // the request truly carries no authorization header.
    const res = await POST(makeReq(enginePayload()));
    const json = (await res.json()) as Record<string, unknown>;
    expect(res.status).toBe(401);
    expect(json.error).toBe('unauthorized');
    expect(calls).toHaveLength(0);
  });

  it('wrong bearer → 401 too', async () => {
    const { status } = await post(enginePayload(), 'not-the-key');
    expect(status).toBe(401);
  });

  it('missing MINIKIT_API_KEY → 501 not-configured (engine treats as retryable)', async () => {
    delete process.env.MINIKIT_API_KEY;
    const { status, json } = await post(enginePayload());
    expect(status).toBe(501);
    expect(String(json.error)).toContain('not configured');
    expect(calls).toHaveLength(0);
  });

  it('over-long title (>72) rejected before egress — engine truncates, route enforces', async () => {
    const bad = enginePayload();
    (bad.localisations as Array<{ title: string }>)[0].title = 'x'.repeat(73);
    const { status } = await post(bad);
    expect(status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

// ==== C3 hard-enforcement goldens (Flux scan item 3, COMMAND 57839) ====
describe("notify idempotency law (C3)", () => {
  it("400 when idempotency_key is absent", async () => {
    const payload = enginePayload({});
    delete (payload as { idempotency_key?: string }).idempotency_key;
    const res = await POST(makeReq(payload, INTERNAL));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("idempotency_key");
  });
  it("400 on malformed key (too short / injection-shaped)", async () => {
    for (const key of ["short", " spaces not allowed!!!"]) {
      const res = await POST(makeReq(enginePayload({ idempotency_key: key }), INTERNAL));
      expect(res.status).toBe(400);
    }
  });
});

// ==== API-1 anti-phishing & deep-link relay lockdown ====
describe('API-1 push phishing & third-party deep-link relay protections', () => {
  const addrAt = (n: number) => `0x${n.toString(16).padStart(40, '0')}`;

  it('rejects foreign app_id and polluted deep links for both session and internal callers', async () => {
    const maliciousPaths = [
      'worldapp://mini-app?app_id=someoneelse&path=/history',
      'worldapp://mini-app?app_id=ATTACKER_APP&path=/claim',
      `worldapp://mini-app?app_id=${APP_ID}&app_id=ATTACKER_APP&path=/home`,
      `worldapp://mini-app?app_id=${APP_ID}&path=//evil.example/phish`,
      `worldapp://evil-host?app_id=${APP_ID}&path=/home`,
    ];
    for (const p of maliciousPaths) {
      const internalRes = await POST(makeReq(enginePayload({ mini_app_path: p }), INTERNAL));
      expect(internalRes.status, `internal: ${p}`).toBe(400);

      H.session = { user: { walletAddress: addrAt(901) } };
      const sessionRes = await POST(makeReq(enginePayload({ mini_app_path: p })));
      expect(sessionRes.status, `session: ${p}`).toBe(400);
      H.session = null;
    }
    expect(calls).toHaveLength(0);
  });

  it('caps session callers to 10 recipients while keeping internal cron at up to 200', async () => {
    const eleven = Array.from({ length: 11 }, (_, i) => addrAt(100 + i));
    const twenty = Array.from({ length: 20 }, (_, i) => addrAt(200 + i));

    H.session = { user: { walletAddress: addrAt(902) } };
    const overSession = await POST(makeReq(enginePayload({ wallet_addresses: eleven })));
    expect(overSession.status).toBe(400);

    const tenSession = await POST(
      makeReq(enginePayload({ wallet_addresses: eleven.slice(0, 10) })),
    );
    expect(tenSession.status).toBe(200);

    H.session = null;
    const internalBatch = await POST(
      makeReq(enginePayload({ wallet_addresses: twenty }), INTERNAL),
    );
    expect(internalBatch.status).toBe(200);
  });

  it('rejects external http:// and https:// phishing URLs in title or message for session callers', async () => {
    H.session = { user: { walletAddress: addrAt(903) } };
    const badTitle = enginePayload({
      localisations: [
        {
          language: 'en',
          title: 'Claim at https://phish.example/airdrop',
          message: 'Tap now',
        },
      ],
    });
    const badMsg = enginePayload({
      localisations: [
        {
          language: 'en',
          title: 'TandaBill update',
          message: 'Open http://evil.example/drain to confirm share',
        },
      ],
    });
    expect((await POST(makeReq(badTitle))).status).toBe(400);
    expect((await POST(makeReq(badMsg))).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('enforces per-session-wallet sliding-window rate limit (5 sends/hr) without blocking other wallets', async () => {
    H.session = { user: { walletAddress: addrAt(904) } };
    for (let i = 0; i < 5; i++) {
      const okRes = await POST(
        makeReq(enginePayload({ idempotency_key: `sess:904:${i}:${Date.now()}` })),
      );
      expect(okRes.status).toBe(200);
    }
    const sixth = await POST(
      makeReq(enginePayload({ idempotency_key: `sess:904:5:${Date.now()}` })),
    );
    expect(sixth.status).toBe(429);

    H.session = { user: { walletAddress: addrAt(905) } };
    const otherWallet = await POST(
      makeReq(enginePayload({ idempotency_key: `sess:905:0:${Date.now()}` })),
    );
    expect(otherWallet.status).toBe(200);
  });
});
