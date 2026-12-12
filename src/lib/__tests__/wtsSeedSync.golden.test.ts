// KZ-004 Part 2 S1 golden pins — P2-C1 provenance law + C3 exact-confirm + P2-C6 honesty.
// Synthetic ledger-abbreviated fixtures ONLY; production addresses come from sync (P2-C1).
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CITED_EXPLOIT_SEEDS, buildSeedIndex, getWtsVetoIndex, lineSha256,
  parseSdnEntries, syncSeeds, warmWtsSeedIndex,
} from "@/lib/wtsSeedSync";
import { buildVetoIndex, vetoHit } from "@/lib/wtsRisk";

const SYN_A = "0x098b000000000000000000000000000000002f96"; // ledger-abbreviated synthetic
const SYN_B = "0xc8a6000000000000000000000000000000009963";
const BENIGN = "0xd8dA000000000000000000000000000000006045"; // benign-set shape (vitalik.eth)
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

describe("KZ-004 S1 seed-sync golden matrix", () => {
  it("receipt pin: CRLF→LF, LF-terminated (Part 1 line-6011 normalization form)", () => {
    expect(lineSha256("27307,row\r")).toBe(sha("27307,row\n"));
    expect(lineSha256("27307,row")).toBe(sha("27307,row\n"));
  });
  it("parse: per-line receipts, dedupe first-wins, no header skip", () => {
    const line1 = `1,"ENT A",-"Digital Currency Address - ETH ${SYN_A}; alt. - ETH ${SYN_B}"`;
    const csv = `${line1}\r\n2,"ENT B" ${SYN_A}\r\n3,"ENT C" ${BENIGN}\r\n`;
    const entries = parseSdnEntries(csv);
    expect(entries).toHaveLength(3); // SYN_A+SYN_B (line 1) + BENIGN (line 3); line-2 dup dropped
    expect(entries[0].address).toBe(SYN_A);
    expect(entries[0].label).toContain("line 1");
    expect(entries[0].lineSha256).toBe(lineSha256(line1)); // receipt = hash of source line
    expect(entries.some((e) => e.address === SYN_B)).toBe(true);
  });
  it("C2 manifest: every cited entry carries 40-hex addr + 64-hex receipt + https url", () => {
    for (const e of CITED_EXPLOIT_SEEDS) {
      expect(e.address).toMatch(/^0x[0-9a-fA-F]{40}$/);
      expect(e.lineSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(e.url).toMatch(/^https:\/\//);
      expect(e.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(CITED_EXPLOIT_SEEDS.some((e) => e.label.includes("Ronin"))).toBe(true);
    expect(CITED_EXPLOIT_SEEDS.some((e) => e.label.includes("Poly"))).toBe(true);
  });
  it("index: SDN∪manifest merge vetoes seeds; benign passes; bloom-only never vetoes (C3)", () => {
    const st = buildSeedIndex(parseSdnEntries(`1,"ENT" ${SYN_A}\r\n`));
    expect(vetoHit(st.index, SYN_A)).toBe(true); // SDN-sourced seed
    expect(vetoHit(st.index, CITED_EXPLOIT_SEEDS[0].address)).toBe(true); // manifest floor
    expect(vetoHit(st.index, BENIGN)).toBe(false); // benign zero-regression shape
    const idx1 = buildVetoIndex([SYN_A], 1); // m=1: every address bloom-collides
    expect(vetoHit(idx1, BENIGN)).toBe(false); // bloom FP alone never vetoes (C3)
    expect(vetoHit(idx1, SYN_A)).toBe(true);
  });
  it("P2-C6: fetch failure → stale manifest-floor fallback, no throw", async () => {
    const bad = (async () => { throw new Error("down"); }) as unknown as typeof fetch;
    const st = await syncSeeds(bad);
    expect(st.stale).toBe(true);
    expect(vetoHit(st.index, CITED_EXPLOIT_SEEDS[0].address)).toBe(true); // floor holds
    const good = (async () => new Response(`1,"ENT" ${SYN_A}\r\n`)) as unknown as typeof fetch;
    const st2 = await syncSeeds(good);
    expect(st2.stale).toBe(false);
    expect(vetoHit(st2.index, SYN_A)).toBe(true);
  });
  it("boot cache: manifest floor serves sync at import; warm swaps in live SDN (P2-C6)", async () => {
    expect(vetoHit(getWtsVetoIndex(), CITED_EXPLOIT_SEEDS[0].address)).toBe(true); // floor holds
    const good = (async () => new Response(`1,"ENT" ${SYN_A}\r\n`)) as unknown as typeof fetch;
    const st = await warmWtsSeedIndex(good);
    expect(st.stale).toBe(false);
    expect(vetoHit(getWtsVetoIndex(), SYN_A)).toBe(true); // refreshed index live
    expect(getWtsVetoIndex().exact.size).toBeGreaterThanOrEqual(3); // SDN entry + manifest floor
  });
});
