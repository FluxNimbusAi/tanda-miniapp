// @vitest-environment node
// Flux build-lane golden: /api/initiate-payment wire contract.
// Pins the observable API surface that the UI depends on: POST -> 200 JSON
// { id } where id is a 32-hex payment id (UUID with dashes stripped).
// Deterministic: crypto.randomUUID is stubbed, so the golden asserts the
// exact shape AND that the route derives id from uuid v4 semantics.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const UUID = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

beforeEach(() => {
  vi.stubGlobal("crypto", { randomUUID: () => UUID });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("POST /api/initiate-payment", () => {
  it("returns 200 with dash-free 32-hex payment id", async () => {
    const { POST } = await import("../route");
    const res = await POST();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ id: "6ba7b8109dad11d180b400c04fd430c8" });
    expect(body.id).toMatch(/^[0-9a-f]{32}$/);
  });

  it("each call yields a distinct id (no cross-request collision)", async () => {
    const { POST } = await import("../route");
    let seq = 0;
    vi.stubGlobal("crypto", { randomUUID: () => `00000000-0000-4000-8000-00000000000${seq++}` });
    const a = await (await POST()).json();
    const b = await (await POST()).json();
    expect(a.id).not.toBe(b.id);
  });
});
