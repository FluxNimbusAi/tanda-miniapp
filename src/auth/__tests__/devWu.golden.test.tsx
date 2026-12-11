// t_1a600001 instrument golden: the dev-auth seam is pure and fail-closed.
import { afterEach, describe, expect, it } from "vitest";
import { maybeDevSession, DEV_WU_SESSION } from "@/auth/authorize";

const ORIG_NODE_ENV = process.env.NODE_ENV;
const ORIG_VERCEL_ENV = process.env.VERCEL_ENV;

afterEach(() => {
  (process.env as Record<string, string | undefined>).NODE_ENV = ORIG_NODE_ENV;
  if (ORIG_VERCEL_ENV === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = ORIG_VERCEL_ENV;
});

describe("dev-auth mock seam [t_1a600001]", () => {
  it("real session always passes through untouched", () => {
    const s = { user: { walletAddress: "0xabc", username: "d3", profilePictureUrl: "" } };
    expect(maybeDevSession(s as never, "1")).toBe(s);
    expect(maybeDevSession(s as never, undefined)).toBe(s);
  });
  it("anonymous + DEV_WU unset stays anonymous (prod behavior)", () => {
    expect(maybeDevSession(null, undefined)).toBe(null);
    expect(maybeDevSession(null, "0")).toBe(null);
  });
  it("anonymous + DEV_WU=1 yields the synthetic probe session in non-production", () => {
    const out = maybeDevSession(null, "1") as { user: typeof DEV_WU_SESSION };
    expect(out.user.username).toBe("devprobe");
    expect(out.user.walletAddress).toMatch(/^0x[0-9a-f]{40}$/);
  });
  it("API-6: refuses DEV_WU=1 whenever NODE_ENV=production or VERCEL_ENV=production", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    expect(maybeDevSession(null, "1")).toBeNull();

    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
    process.env.VERCEL_ENV = "production";
    expect(maybeDevSession(null, "1")).toBeNull();
  });
});
