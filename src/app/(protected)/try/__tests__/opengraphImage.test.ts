import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import TryOpenGraphImage from "../opengraph-image";
import { GET as getTryOgRoute } from "@/app/api/og/try/route";

function extractHexes(text: string): string[] {
  return [...text.matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) => m[0].toUpperCase());
}

describe("/try OG Satori PNG & /api/og/try route", () => {
  it("renders 1200x630 Night Ledger PNG at HTTP 200 from both TryOpenGraphImage and GET /api/og/try", async () => {
    for (const res of [TryOpenGraphImage(), getTryOgRoute()]) {
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type") ?? "").toContain("image/png");
      const buf = Buffer.from(await res.arrayBuffer());
      expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(buf.readUInt32BE(16)).toBe(1200);
      expect(buf.readUInt32BE(20)).toBe(630);
    }
  });

  it("pins every hex in try/opengraph-image.tsx to canonical Night Ledger tokens in globals.css", () => {
    const ogSrc = readFileSync(
      path.join(process.cwd(), "src/app/(protected)/try/opengraph-image.tsx"),
      "utf8",
    );
    const cssSrc = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
    const cssHexes = new Set(extractHexes(cssSrc));
    const ogHexes = extractHexes(ogSrc);
    expect(ogHexes.length).toBeGreaterThan(0);
    for (const h of ogHexes) {
      expect(cssHexes.has(h)).toBe(true);
    }
  });
});
