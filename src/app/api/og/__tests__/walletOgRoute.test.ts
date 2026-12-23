import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET as getOgRoute } from "../route";

describe("GET /api/og?wallet= Bureau Card PNG", () => {
  it("renders valid 1200x630 PNG for human and agent personas without Satori 500", async () => {
    const urls = [
      "https://app.tandabill.world/api/og?wallet=vitalik.eth",
      "https://app.tandabill.world/api/og?wallet=0x31509269cfd3c227f5a7b2640bc03bd1da44084f&persona=agent",
    ];
    for (const url of urls) {
      const res = await getOgRoute(new NextRequest(url));
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type") ?? "").toContain("image/png");
      const buf = Buffer.from(await res.arrayBuffer());
      expect(buf.byteLength).toBeGreaterThan(1000);
      expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(buf.readUInt32BE(16)).toBe(1200);
      expect(buf.readUInt32BE(20)).toBe(630);
    }
  });
});
