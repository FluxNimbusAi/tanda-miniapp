// t_1a600001 instrument golden: the dev-auth seam is pure and fail-closed.
import { describe, expect, it } from "vitest";
import { maybeDevSession, DEV_WU_SESSION } from "@/auth/authorize";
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
  it("anonymous + DEV_WU=1 yields the synthetic probe session", () => {
    const out = maybeDevSession(null, "1") as { user: typeof DEV_WU_SESSION };
    expect(out.user.username).toBe("devprobe");
    expect(out.user.walletAddress).toMatch(/^0x[0-9a-f]{40}$/);
  });
});
