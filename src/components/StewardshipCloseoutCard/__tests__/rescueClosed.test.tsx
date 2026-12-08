// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { StewardshipCloseoutCard } from "../index";

const BILL_5E = "0x5e041ca9da3eda63ef65b68aec037e0eaee7a07f";
const BILL_CD = "0xcdcf3689dcd5ec478967a757e48945f38ae2d733";
const BILL_40 = "0x409553ad09660a2b500be7bef563158e0d714f7f";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("StewardshipCloseoutCard rescue_closed omission (tanda#366)", () => {
  it("hides both refunded paid rescues (0xcdcf) and $0 rescue_closed expired drafts (0x4095)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const u = String(url);
        if (u.includes(BILL_5E)) {
          return Response.json({
            exists: true,
            state: "executable",
            executable: true,
            initiated: true,
            settled: false,
            refunded: false,
            rescue_closed: false,
            amount_units: "10000",
            committed_units: "10000",
            settled_units: "0",
            expires_at: 1800005000,
          });
        }
        if (u.includes(BILL_CD)) {
          return Response.json({
            exists: true,
            state: "refunded",
            executable: false,
            initiated: false,
            settled: false,
            refunded: true,
            rescue_closed: false,
            amount_units: "0",
            committed_units: "0",
            settled_units: "0",
            expires_at: 1799900000,
          });
        }
        if (u.includes(BILL_40)) {
          return Response.json({
            exists: true,
            state: "draft",
            executable: false,
            initiated: false,
            settled: false,
            refunded: false,
            rescue_closed: true,
            amount_units: "0",
            committed_units: "0",
            settled_units: "0",
            expires_at: 1799900000,
          });
        }
        return Response.json({ exists: false, missing: true });
      }) as unknown as typeof fetch,
    );

    render(<StewardshipCloseoutCard />);

    expect(
      await screen.findByTestId("stewardship-row-0x5e041ca9"),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("stewardship-row-0xcdcf3689")).toBeNull();
    expect(screen.queryByTestId("stewardship-row-0x409553ad")).toBeNull();
  });
});
