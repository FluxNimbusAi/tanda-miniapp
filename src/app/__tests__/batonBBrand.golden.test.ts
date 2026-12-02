// BATON-B brand integration golden (chainB): served brand surfaces must match the
// receipts in proofs/batonB-brand.sha256 byte-for-byte. Sources: owner set
// 1795544634190.jpg (tight-crop, sha 85f1e4b8...) -> favicons/apple-touch;
// TandaBill.jpg (sha d9754bd9...) -> OG card + pwa tiles on dark #0a0e14 field.
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";

function sha256(data: Buffer) { return createHash("sha256").update(data).digest("hex"); }
const BRAND = (name: string) => fileURLToPath(new URL(`../../../public/brand/${name}`, import.meta.url));

describe("batonB - brand surfaces pinned to receipts", () => {
  it("apple-touch-icon matches receipt", () => {
    expect(sha256(readFileSync(BRAND("apple-touch-icon.png")))).toBe(
      "8213802e8eae805727ca49cd9320eef7d7502d9732fabc352e5770f67f6baf10",
    );
  });
  it("favicon-32 matches receipt", () => {
    expect(sha256(readFileSync(BRAND("favicon-32.png")))).toBe(
      "7697cde930869c80d9876524173c64297d737bde31df91b3bf889c2299674b1b",
    );
  });
  it("pwa tiles match receipts (dark field + cyan frame; re-pinned owner brand-craft 2026-12-02)", () => {
    expect(sha256(readFileSync(BRAND("pwa-192.png")))).toBe(
      "df32110ed251b28be2d33c18d16ddbbb90e046435a80301b1b97364a0d4d21bc",
    );
    expect(sha256(readFileSync(BRAND("pwa-512.png")))).toBe(
      "f09b2586874f241c30d34577d10730538ef5a42c0fa421dde9313eee88fe2739",
    );
  });
  it("OG card matches receipt", () => {
    expect(sha256(readFileSync(BRAND("og-cover.jpg")))).toBe(
      "bbc868722df2718a22eeaa594ffeff544f34006c4c691e87a5b46b7258e22dd8",
    );
  });
});
