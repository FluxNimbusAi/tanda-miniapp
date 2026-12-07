// @vitest-environment jsdom
// dp2 golden (#89): the visual-polish pass is DOM-only — behavior contract
// (fetch-boundary stubbing, honest degraded states) unchanged. Pins the four
// APP-4 legs: (1) named type-scale utilities replace magic literals, (2) stat
// chips summarize the list (sky money figure, tabular-nums), (3) empty CTA is
// Night-Ledger-tokenized (no bg-white/text-black, 44px target), (4) loading is
// a skeleton card rhythm, not bare text. Goldens extended, never replaced.
import "@testing-library/jest-dom/vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ADDR = "0x00000000000000000000000000000000000000aa";

const BILLS = [
  {
    bill_id: "0x01",
    status: "Active",
    amount_units: "10000000",
    counterparty_name: "alba",
  },
  {
    bill_id: "0x02",
    status: "Active",
    amount_units: "35500000",
    counterparty: "0x00000000000000000000000000000000000000bb",
  },
  {
    bill_id: "0x03",
    status: "AwaitingConfirmation",
    amount_units: "4000000",
    counterparty_name: "rin",
  },
  {
    bill_id: "0x04",
    status: "Claimable",
    amount_units: "5000000",
    counterparty_name: "kai",
  },
];

function mockBills(bills: unknown[]) {
  global.fetch = vi.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve({ bills }) }),
  ) as unknown as typeof fetch;
}

async function renderDashboard() {
  const { BillsDashboard } = await import("@/components/BillsDashboard");
  render(<BillsDashboard address={ADDR} />);
  return screen.findByTestId("bills-groups");
}

beforeEach(() => {
  cleanup();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (global as { fetch?: unknown }).fetch;
});

describe("dp2 stat chips (#89 leg 2)", () => {
  it("summarizes groups and money total above the list", async () => {
    mockBills(BILLS);
    await renderDashboard();
    const stats = screen.getByTestId("bills-stats");
    expect(stats).toBeInTheDocument();
    expect(screen.getByTestId("stat-chip-active")).toHaveTextContent(
      "Active 2",
    );
    expect(screen.getByTestId("stat-chip-claimable")).toHaveTextContent(
      "Claimable 1",
    );
    expect(screen.getByTestId("stat-chip-total")).toHaveTextContent(
      "Total 54.50 USDC",
    );
  });

  it("money chip carries the blue-signal law (sky-500 + tabular-nums)", async () => {
    mockBills(BILLS);
    await renderDashboard();
    const total = screen.getByTestId("stat-chip-total");
    expect(total.className).toContain("text-sky-500");
    expect(total.className).toContain("tabular-nums");
    expect(screen.getByTestId("stat-chip-active").className).toContain(
      "text-slate-400",
    );
  });
});

describe("dp2 skeleton loading (#89 leg 4)", () => {
  it("unresolved fetch renders status region + 3 card skeletons + chip row", async () => {
    global.fetch = vi.fn(
      () => new Promise(() => {}),
    ) as unknown as typeof fetch;
    const { BillsDashboard } = await import("@/components/BillsDashboard");
    render(<BillsDashboard address={ADDR} />);
    const region = screen.getByTestId("bills-loading");
    expect(region).toHaveAttribute("role", "status");
    // honest copy survives, just visually hidden behind the skeleton rhythm
    expect(region).toHaveTextContent("Loading your bills…");
    for (const i of [0, 1, 2]) {
      const card = screen.getByTestId(`bill-skeleton-${i}`);
      expect(card.className).toContain("animate-pulse");
      expect(card.className).toContain("bg-surface");
    }
    expect(screen.getByTestId("stat-skeleton-1")).toBeInTheDocument();
  });
});

describe("dp2 empty-state token law (#89 leg 3)", () => {
  it("empty CTA is action-pink on tokens, never raw white/black, 44px target", async () => {
    mockBills([]);
    const { BillsDashboard } = await import("@/components/BillsDashboard");
    render(<BillsDashboard address={ADDR} />);
    const cta = await screen.findByTestId("bills-empty-cta");
    expect(cta.className).toContain("bg-rose-500");
    expect(cta.className).toContain("min-h-[44px]");
    expect(cta.className).not.toContain("bg-white");
    expect(cta.className).not.toContain("text-black");
    expect(cta).toHaveAttribute("href", "/create");
  });

  it("fetch failure still degrades honestly inside the tokenized shell", async () => {
    global.fetch = vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    const { BillsDashboard } = await import("@/components/BillsDashboard");
    render(<BillsDashboard address={ADDR} />);
    const shell = await screen.findByTestId("bills-empty");
    expect(shell).toHaveTextContent("Live trail unreachable");
    expect(shell.className).toContain("bg-surface");
    expect(shell.className).not.toContain("bg-neutral-900");
  });
});

describe("dp2 type scale (#89 leg 1)", () => {
  it("rows, chips and group heads use named scale utilities, not magic literals", async () => {
    mockBills(BILLS);
    await renderDashboard();
    const row = screen.getByTestId("bill-row-0x01");
    const money = row.querySelector("p");
    expect(money?.className).toContain("text-title");
    expect(money?.className).toContain("text-sky-500");
    expect(money?.className).toContain("tabular-nums");
    expect(money).toHaveTextContent("10.00 USDC");
    const head = screen.getByTestId("bills-group-active").querySelector("h2");
    expect(head?.className).toContain("text-label");
    expect(head?.className).not.toMatch(/\[0\.\d+rem\]/);
    expect(row.className).toContain("bg-surface");
    expect(row.className).not.toContain("bg-neutral-900");
  });
});

describe("dp2 behavior preservation", () => {
  it("group rendering and stale note keep dp1 contracts", async () => {
    global.fetch = vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    const { BillsDashboard } = await import("@/components/BillsDashboard");
    render(<BillsDashboard address={ADDR} />);
    await waitFor(() =>
      expect(screen.getByTestId("bills-empty")).toBeInTheDocument(),
    );

    cleanup();
    mockBills(BILLS);
    render(<BillsDashboard address={ADDR} />);
    expect(await screen.findByTestId("bills-group-active")).toBeInTheDocument();
    expect(screen.getByTestId("bills-group-pending")).toBeInTheDocument();
    expect(screen.getByTestId("bills-group-claimable")).toBeInTheDocument();
    expect(screen.queryByTestId("bills-stale-note")).toBeNull();
  });
});

// C-13 (t_5bad92b7): WALLET GATE deeplink fallback on the empty state —
// outside World App the empty bills panel gains a universal launch link into
// /create (44px, named tokens); inside WA it never renders.
describe("C-13 empty-state WA deeplink", () => {
  afterEach(() => {
    delete (window as { WorldApp?: unknown }).WorldApp;
  });

  it("outside WA: bills-empty ships Open-in-WA universal href to /create", async () => {
    mockBills([]);
    const { BillsDashboard } = await import("@/components/BillsDashboard");
    render(<BillsDashboard address={ADDR} />);
    const wa = await screen.findByTestId("bills-empty-wa");
    expect(wa).toHaveAttribute(
      "href",
      "https://world.org/mini-app?app_id=app_e691f66620f3537878f639160a0e31f7&path=%2Fcreate",
    );
    expect(wa.className).toContain("min-h-[44px]");
    expect(wa.className).not.toContain("bg-white");
    expect(wa.className).not.toContain("text-black");
  });

  it("inside WA (window.WorldApp): no fallback link, primary CTA intact", async () => {
    (window as { WorldApp?: unknown }).WorldApp = {};
    mockBills([]);
    const { BillsDashboard } = await import("@/components/BillsDashboard");
    render(<BillsDashboard address={ADDR} />);
    await screen.findByTestId("bills-empty-cta"); // mount + effects flushed
    expect(screen.queryByTestId("bills-empty-wa")).toBeNull();
  });
});
