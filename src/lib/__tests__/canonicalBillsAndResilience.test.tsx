// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const ORIGINAL_CHAIN_ID = process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.resetModules();
  if (ORIGINAL_CHAIN_ID === undefined) {
    delete process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
  } else {
    process.env.NEXT_PUBLIC_TANDA_CHAIN_ID = ORIGINAL_CHAIN_ID;
  }
});

describe("canonical Chain-480 proof bill alias resolution", () => {
  it("resolves DF1/DF-1/D1/B/C only when NEXT_PUBLIC_TANDA_CHAIN_ID=480", async () => {
    delete process.env.NEXT_PUBLIC_TANDA_CHAIN_ID;
    vi.resetModules();
    const devMod = await import("../canonicalBills");
    expect(devMod.resolveCanonicalBillAlias("DF1")).toBeNull();
    expect(devMod.resolveCanonicalBillAlias("D1")).toBeNull();

    vi.stubEnv("NEXT_PUBLIC_TANDA_CHAIN_ID", "480");
    vi.resetModules();
    const prodMod = await import("../canonicalBills");
    expect(prodMod.resolveCanonicalBillAlias("DF1")).toBe(
      "0xc0901cFD785c31DCB7c4f93620f46EAd11910222",
    );
    expect(prodMod.resolveCanonicalBillAlias("df-1")).toBe(
      "0xc0901cFD785c31DCB7c4f93620f46EAd11910222",
    );
    expect(prodMod.resolveCanonicalBillAlias("d1")).toBe(
      "0xFC584eb1e11F32BD9794Ff5cAC67486d6E33E7FE",
    );
    expect(prodMod.resolveCanonicalBillAlias("0xnope")).toBeNull();
  });

  it("/bill/DF1 and /bills/DF1 mount canonical DF1 address on mainnet 480", async () => {
    vi.stubEnv("NEXT_PUBLIC_TANDA_CHAIN_ID", "480");
    vi.resetModules();
    vi.doMock("@/auth", () => ({ auth: vi.fn(async () => null) }));
    vi.doMock("@/components/TandaBill", () => ({
      TandaBill: ({ initialBill }: { initialBill?: string }) => (
        <div data-testid="alias-tandabill" data-bill={initialBill ?? ""} />
      ),
    }));
    vi.doMock("@/components/SettlementTimeline", () => ({
      SettlementTimeline: ({ bill }: { bill: string }) => (
        <div data-testid="alias-timeline" data-bill={bill} />
      ),
    }));
    vi.doMock("@/components/BillScreen", () => ({
      BillScreen: ({ billId }: { billId: string }) => (
        <div data-testid="alias-billscreen" data-bill={billId} />
      ),
    }));
    vi.doMock("@worldcoin/mini-apps-ui-kit-react", () => ({
      TopBar: ({ title }: { title: string }) => <div>{title}</div>,
      Marble: () => <img alt="" />,
      Tabs: ({ children }: { children?: React.ReactNode }) => <nav>{children}</nav>,
      TabItem: ({ label }: { label: string }) => <button type="button">{label}</button>,
    }));
    vi.doMock("next/navigation", () => ({
      usePathname: () => "/bill/DF1",
      useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
      useSearchParams: () => new URLSearchParams(),
    }));

    const { default: BillProfile } = await import("../../app/bill/[address]/page");
    const ui1 = await BillProfile({ params: Promise.resolve({ address: "DF1" }) });
    render(ui1 as never);
    expect(screen.getByTestId("alias-tandabill").getAttribute("data-bill")).toBe(
      "0xc0901cFD785c31DCB7c4f93620f46EAd11910222",
    );
    expect(screen.getByTestId("alias-timeline").getAttribute("data-bill")).toBe(
      "0xc0901cFD785c31DCB7c4f93620f46EAd11910222",
    );

    cleanup();
    const { default: BillDetailPage } = await import(
      "../../app/(protected)/bills/[id]/page"
    );
    const ui2 = await BillDetailPage({ params: Promise.resolve({ id: "d1" }) });
    render(ui2 as never);
    expect(screen.getByTestId("alias-billscreen").getAttribute("data-bill")).toBe(
      "0xFC584eb1e11F32BD9794Ff5cAC67486d6E33E7FE",
    );
  });
});
