// TRUST-W3 golden [t_9c0a71ee] (owner phone 2026-12-01): the logged-out
// stranger on /bills/[id] and /create sees money buttons as muted invitations.
// Never four glowing pink taps that fire a write path and scare the user with
// "transaction didn't go through" when no transaction ever existed.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const screen = readFileSync(resolve(process.cwd(), "src/components/BillScreen/index.tsx"), "utf8");

describe("logged-out stranger: affordance truth [t_9c0a71ee]", () => {
  it("all four money actions carry calm 'Sign in to ...' labels", () => {
    for (const l of ["Sign in to fund", "Sign in to confirm", "Sign in to execute", "Sign in to claim"]) {
      expect(screen).toContain(l);
    }
  });
  it("locking needs an EXPLICIT unauthenticated session (unknown stays optimistic)", () => {
    expect(screen).toMatch(/session\.status === 'unauthenticated' && !myWallet/);
    expect(screen).toMatch(/signedOut && !!a\.money/);
    expect(screen).toMatch(/disabled=\{pending !== null \|\| intent !== null \|\| locked \|\| degraded\}/);
    // UX-TRUST §5: closed receipts fold the entire action drawer away and
    // unavailable actions never render — disabled boxes are dead posture.
    expect(screen).toMatch(/\{!closed && \(/);
  });
  it("locked buttons drop data-cta so the neon-pink law [c10] cannot light them", () => {
    expect(screen).toMatch(/data-cta=\{locked \|\| degraded \? undefined : true\}/);
  });
  it("the locked hint names reality: nothing sent, nothing chargeable", () => {
    expect(screen).toMatch(/Nothing was sent, nothing can be charged\. Sign in inside World App to begin\./);
  });
});
