// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/create",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ status: "unauthenticated", data: null }),
  SessionContext: React.createContext(null),
}));

vi.mock("@/components/TxLane", () => ({
  sendOps: vi.fn(async () => ({ ok: false, reason: "cancelled", detail: "test" })),
}));

vi.mock("@/lib/useUserOpStatus", () => ({
  useUserOpStatus: () => ({
    snapshot: { stage: "idle", terminal: true, billAddress: null },
    track: vi.fn(),
    retry: vi.fn(),
    reset: vi.fn(),
  }),
}));

import { V3SplitComposer } from "@/components/CreateBillForm/V3SplitComposer";
import { classifyRegime } from "@/lib/server/tandahbsV2Engine";

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

afterEach(() => {
  cleanup();
});

describe("HBS_Pass3.12 0m3n and TufAi UX catches", () => {
  it("server renders the cold /create table mode toggle as real links so pre-hydration taps are never inert", () => {
    const html = renderToString(<V3SplitComposer />);
    expect(html).toContain('data-prehydration="true"');
    expect(html).toMatch(/href="\/create\?openTable=1&amp;seats=3"[^>]*data-testid="create-open-table-toggle"/);
    expect(html).not.toMatch(/<button[^>]*data-testid="create-open-table-toggle"/);
  });

  it("server renders the Open Table panel with the Connect to Publish badge when opened from ?openTable=1", () => {
    const html = renderToString(
      <V3SplitComposer initialTableMode="opentable" initialOpenTableSeats={4} />,
    );
    expect(html).toContain('data-testid="create-open-table-connect-badge"');
    expect(html).toContain("Connect to Publish");
    expect(html).toContain("Preview Share QR");
    expect(html).toMatch(/aria-current="true"[^>]*>4 seats</);
    const page = read("src/app/(protected)/create/page.tsx");
    expect(page).toContain('sp.openTable === "1"');
    expect(page).toContain('initialTableMode={openTable ? "opentable" : "usernames"}');
  });

  it("hydrated cold visitors can toggle Open Table and preview the Share QR card badged Connect to Publish", () => {
    render(<V3SplitComposer />);
    const toggle = screen.getByTestId("create-open-table-toggle");
    expect(toggle.tagName).toBe("BUTTON");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("create-open-table-connect-badge")).toHaveTextContent("Connect to Publish");
    fireEvent.click(screen.getByTestId("create-open-table-share-btn"));
    expect(screen.getByTestId("create-share-sheet")).toBeInTheDocument();
  });

  it("recolors Zima Blue on /bills/[id] and the split detail to TandaBill #EC4899", () => {
    for (const rel of [
      "src/components/BillScreen/index.tsx",
      "src/components/BillScreen/PingUnfunded.tsx",
      "src/components/SettlementTimeline/index.tsx",
    ]) {
      const src = read(rel);
      expect(src, rel).not.toMatch(/#38BDF8|\bsky-\d{2,3}\b/i);
    }
  });

  it("leads the Home hero first paint with a plain human outcome promise", () => {
    const page = read("src/app/page.tsx");
    expect(page).toContain('subtitle="Split a bill. Everyone pays back. $0 fee."');
    expect(page).not.toContain("earn reserves");
  });

  it("uses vault reported rate, Sponsor Lease Delegation and defamation safe behavioral hold codes", () => {
    expect(read("src/app/(protected)/profile/page.tsx")).toContain("vault reported rate, non custodial");
    expect(read("src/components/ReserveDesk/index.tsx")).toContain("Vault reported rate, non custodial");
    expect(read("src/components/WorldCircleStudio/index.tsx")).toContain("Sponsor Lease Delegation");
    expect(read("src/components/WalletTrustShowcase/index.tsx")).toContain("Verify Sponsor Lease Delegation (x402)");
    expect(read("src/components/LearnHub/index.tsx")).not.toMatch(/\bscam\b/i);

    const base = {
      firstFunderConcentration: 0,
      sanctionsHit: false,
      exploitHit: false,
    } as unknown as Parameters<typeof classifyRegime>[0];
    expect(classifyRegime(base, true)).toBe("hold_velocity_review");
    expect(classifyRegime({ ...base, firstFunderConcentration: 0.9 }, false)).toBe(
      "hold_concentrated_funding_review",
    );
    expect(classifyRegime({ ...base, sanctionsHit: true }, false)).toBe("hold_registry_match_review");
    const engine = read("src/lib/server/tandahbsV2Engine.ts");
    expect(engine).not.toMatch(/sybil_star_cluster|compromised_aged_wallet|velocity_anomaly/);
  });
});
