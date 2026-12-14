// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { NextRequest } from "next/server";

const nav = vi.hoisted(() => ({
  push: vi.fn(),
  signInAtIntent: vi.fn(async () => {}),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/try",
}));
vi.mock("@/lib/signInIntent", () => ({
  signInAtIntent: nav.signInAtIntent,
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: "authenticated",
    data: {
      user: {
        walletAddress: "0x1111111111111111111111111111111111111111",
        username: "tester",
      },
    },
  }),
}));

const txlane = vi.hoisted(() => ({
  sendOps: vi.fn(),
  createBillData: vi.fn(() => ({ to: "0x0", data: "0x0" })),
}));
vi.mock("@/components/TxLane", () => txlane);
vi.mock("@/lib/useUserOpStatus", () => ({
  useUserOpStatus: () => ({
    snapshot: { terminal: true, seq: 0, stage: "idle" },
    isTracking: false,
    track: vi.fn(),
    retry: vi.fn(),
    reset: vi.fn(),
  }),
}));

import { GET as getHbsStanding } from "@/app/api/hbs-standing/route";
import { HbsTrustCard } from "@/components/HbsTrustCard";
import { AdventureJourney } from "@/components/AdventureJourney";
import { CreateBillForm } from "@/components/CreateBillForm";

const OWNER = "0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F";
const FOUNDER = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";

beforeEach(() => {
  nav.push.mockReset();
  nav.signInAtIntent.mockReset();
  txlane.sendOps.mockReset();
  txlane.createBillData.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("World @username + 0x standing lookup", () => {
  it("/api/hbs-standing resolves @username forward, returns 404 on unknown handle, and reverse-resolves 0x", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown, init?: RequestInit) => {
        const s = String(url);
        if (s.endsWith("/api/v1/founder")) {
          return new Response(
            JSON.stringify({ username: "founder", address: FOUNDER }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (s.includes("usernames.worldcoin.org/api/v1/")) {
          if (s.endsWith("/query") && init?.method === "POST") {
            return new Response(
              JSON.stringify([{ username: "ownerpeer", address: OWNER }]),
              { status: 200, headers: { "content-type": "application/json" } },
            );
          }
          return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
        }
        return new Response(
          JSON.stringify([
            { jsonrpc: "2.0", id: 1, result: "0x10" },
            { jsonrpc: "2.0", id: 2, result: "0x" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    const reqHandle = {
      nextUrl: { searchParams: new URLSearchParams("address=@founder") },
    } as unknown as NextRequest;
    const resHandle = await getHbsStanding(reqHandle);
    expect(resHandle.status).toBe(200);
    const bodyHandle = (await resHandle.json()) as {
      address: string;
      worldUsername: string | null;
      worldHandle: string | null;
      founderExcluded: boolean;
    };
    expect(bodyHandle.address).toBe(FOUNDER);
    expect(bodyHandle.worldUsername).toBe("founder");
    expect(bodyHandle.worldHandle).toBe("@founder");
    expect(bodyHandle.founderExcluded).toBe(true);

    const reqMissing = {
      nextUrl: { searchParams: new URLSearchParams("address=@missing-handle-xyz") },
    } as unknown as NextRequest;
    const resMissing = await getHbsStanding(reqMissing);
    expect(resMissing.status).toBe(404);

    const reqAddr = {
      nextUrl: { searchParams: new URLSearchParams(`address=${OWNER}&verified=1`) },
    } as unknown as NextRequest;
    const resAddr = await getHbsStanding(reqAddr);
    expect(resAddr.status).toBe(200);
    const bodyAddr = (await resAddr.json()) as { worldUsername: string | null };
    expect(bodyAddr.worldUsername).toBe("ownerpeer");
  });

  it("HbsTrustCard profile lookup inspects any @username and resets back to own wallet", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const s = String(url);
        const isPeer = s.includes("address=peername") || s.includes("address=%40peername");
        return new Response(
          JSON.stringify({
            address: isPeer ? FOUNDER : OWNER.toLowerCase(),
            worldUsername: isPeer ? "peername" : null,
            worldHandle: isPeer ? "@peername" : null,
            txCount480: isPeer ? 12 : 4,
            verified: !isPeer,
            founderExcluded: isPeer,
            metrics: {
              settledBills: isPeer ? 5 : 1,
              refundedSelfRescues: 0,
              openBills: 0,
              distinctCounterparties: isPeer ? 3 : 1,
            },
            band: {
              id: isPeer ? "B2" : "B1",
              label: isPeer ? "steady hands" : "first trust",
              effectiveCapUsdc: isPeer ? 250 : 50,
              nextBandId: isPeer ? "B3" : "B2",
              nextBandLabel: "proven pattern",
              progressPct: 40,
            },
            pillars: [
              {
                id: "reliability",
                label: "Settlement Reliability",
                tier: "Building",
                fillPct: 36,
                summary: "Verified settlements recorded.",
              },
            ],
            nextSteps: ["Complete clean closes."],
            governanceNote: "Proprietary calibration.",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    render(<HbsTrustCard variant="profile" verified walletAddress={OWNER} />);
    await waitFor(() =>
      expect(screen.getByTestId("hbs-wallet-subtitle").textContent).toContain("0x3150"),
    );

    fireEvent.change(screen.getByTestId("hbs-lookup-input"), {
      target: { value: "@peername" },
    });
    fireEvent.submit(screen.getByTestId("hbs-lookup-form"));

    await waitFor(() =>
      expect(screen.getByTestId("hbs-wallet-subtitle").textContent).toContain("@peername"),
    );
    expect(screen.getByTestId("hbs-lookup-reset")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("hbs-lookup-reset"));
    await waitFor(() =>
      expect(screen.getByTestId("hbs-wallet-subtitle").textContent).toContain("0x3150"),
    );
  });
});

describe("Choose Your Own Adventure onboarding & 0.01 USDC practice flow", () => {
  it("switches Quick vs Epic tracks, personas, simulator steps, launches /create?preset=micro, and builds Kaizen receipt", async () => {
    render(
      <AdventureJourney
        signedIn
        userHandle="tester"
        walletAddress={OWNER}
      />,
    );

    expect(screen.getByTestId("panel-quick")).toBeInTheDocument();
    expect(screen.getByTestId("adventure-sim-stage").textContent).toContain("1. Drafted by @username");

    fireEvent.click(screen.getByTestId("adventure-sim-next"));
    expect(screen.getByTestId("adventure-sim-stage").textContent).toContain("2. Exact 5-Min Approval Lock");

    fireEvent.click(screen.getByTestId("adventure-sim-rescue"));
    expect(screen.getByTestId("adventure-sim-stage").textContent).toContain("72h automatic refund");

    fireEvent.click(screen.getByTestId("persona-agent"));
    expect(screen.getByTestId("adventure-sim-stage").textContent).toContain("Bounded Mandate Preflight");

    fireEvent.click(screen.getByTestId("track-epic"));
    expect(screen.getByTestId("panel-epic")).toBeInTheDocument();
    expect(screen.getByTestId("epic-chapter-body").textContent).toContain("Permit2");
    fireEvent.click(screen.getByTestId("epic-next"));
    expect(screen.getByTestId("epic-chapter-body").textContent).toContain("one-tap claims");

    fireEvent.click(screen.getByTestId("kaizen-react-bot"));
    fireEvent.change(screen.getByTestId("kaizen-note-input"), {
      target: { value: "Great agent sandbox walkthrough <script>" },
    });
    expect(screen.getByTestId("kaizen-receipt-preview").textContent).toMatch(/KZ-\d{8}-BOT-/);
    expect(screen.queryByTestId("kaizen-submit-github")).toBeNull();

    fireEvent.click(screen.getByTestId("adventure-try-micro"));
    expect(nav.push).toHaveBeenCalledWith("/create?preset=micro&persona=agent");

    const text = screen.getByTestId("adventure-journey").textContent ?? "";
    expect(text).not.toMatch(/\$WLD|TBTS|streaks|loyalty perks/i);
  });

  it("CreateBillForm ?preset=micro pre-fills 0.02 USDC without calling sendOps", async () => {
    window.history.replaceState({}, "", "/create?preset=micro&persona=everyday");
    render(<CreateBillForm />);

    // U6-E (owner 12-14): $0.02 practice copy removed from the banner; the
    // 0.02 prefill behavior itself is unchanged.
    expect(await screen.findByTestId("create-practice-banner")).toHaveTextContent(
      "Practice Micro-Bill pre-filled",
    );
    expect(screen.getByTestId("create-practice-back-try")).toHaveAttribute("href", "/learn"); // U6-C: demo relocated /try -> /learn
    expect(screen.getByTestId("create-amount")).toHaveValue("0.02");
    expect(screen.getByTestId("create-note")).toHaveValue("First Handshake micro-split");

    await new Promise((r) => setTimeout(r, 30));
    expect(txlane.createBillData).not.toHaveBeenCalled();
    expect(txlane.sendOps).not.toHaveBeenCalled();
  });
});
