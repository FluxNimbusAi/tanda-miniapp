// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CreateBillForm } from "@/components/CreateBillForm";

const BANNED_DASH_RE = /[\u2013\u2014]/;

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: { isInstalled: () => false },
}));

vi.mock("@/lib/world/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/world/hooks")>();
  return {
    ...actual,
    useMiniKitReady: () => ({ ready: false, inWorldApp: false }),
    sendOps: vi.fn(async () => ({ ok: false, reason: "not_ready", detail: "test" })),
  };
});

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: null, status: "unauthenticated" }),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

describe("Wave Pass 49 Micro-Polish", () => {
  it("sets loading=eager and fetchPriority=low on LiveStanding 380x88 portable badge preview", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/trust/[wallet]/LiveStanding.tsx"),
      "utf8",
    );
    const match = src.match(/data-testid="standing-portable-badge-img"[\s\S]{0,120}|<img[\s\S]{0,360}standing-portable-badge-img/);
    expect(match).not.toBeNull();
    const block = match?.[0] ?? "";
    expect(block).toContain('loading="eager"');
    expect(block).toContain('fetchPriority="low"');
    expect(block).not.toContain('loading="lazy"');
  });

  it("renders Variable Reserve Rate subtitle on /save with zero APY copy and zero Unicode dashes", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/ReserveDesk/V3SaveInstrument.tsx"),
      "utf8",
    );
    expect(src).toContain('data-testid="save-variable-rate-subtitle"');
    expect(src).toContain("Earn non-custodial Chain 480 Morpho yield and Pool 3 Active Stewardship");
    expect(src).not.toMatch(/\bAPY\b/i);
    expect(src).not.toMatch(BANNED_DASH_RE);
  });

  it("renders Includes Itemized + 20% Pool hint below the /create Open Table toggle", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ bills: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    render(<CreateBillForm />);
    const hint = screen.getByTestId("create-open-table-hint");
    expect(hint.textContent ?? "").toContain(
      "Includes Itemized + 20% Pool split calculator in Open Table mode.",
    );
    expect(hint.textContent ?? "").not.toMatch(BANNED_DASH_RE);
    vi.unstubAllGlobals();
  });
});
