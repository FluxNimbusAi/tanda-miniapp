import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../route";

describe("GET /api/og/welcome — personalized 1200x630 Night Ledger invite card", () => {
  it("renders 1200x630 PNG across doors, handles, and all 4 locales", async () => {
    const cases = [
      "https://app.tandabill.world/api/og/welcome?door=both&who=%40sofia&lang=es",
      "https://app.tandabill.world/api/og/welcome?door=tandabill&who=alice&lang=en",
      "https://app.tandabill.world/api/og/welcome?door=trust&who=bruno&lang=pt",
      "https://app.tandabill.world/api/og/welcome?door=both&who=putri&lang=id",
      // Long inviter fallback should degrade cleanly without failing QR encoding
      "https://app.tandabill.world/api/og/welcome?door=tandabill&who=superlonghandle_1234567890abcdef&lang=xx",
    ];

    for (const url of cases) {
      const req = new NextRequest(url);
      const res = await GET(req);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type") ?? "").toContain("image/png");
      const buf = Buffer.from(await res.arrayBuffer());
      expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(buf.readUInt32BE(16)).toBe(1200);
      expect(buf.readUInt32BE(20)).toBe(630);
    }
  });
});
