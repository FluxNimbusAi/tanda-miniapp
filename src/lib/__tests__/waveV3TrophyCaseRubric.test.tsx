// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const BANNED_DASH_RE = /[\u2013\u2014]|\s-\s|--/;
const QUARANTINED_ADDR = "0x098B716B8Aaf21512996dC57EB0615e2383E2f96";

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
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const mockSendOps = vi.fn();
const mockTrack = vi.fn();
const mockReset = vi.fn();
const mockRetry = vi.fn();
const mockFetchReceipt = vi.fn();
const mockBillCreatedFromReceipt = vi.fn();
let mockSessionState: { status: string; data: { user: { walletAddress?: string } } | null } = {
  status: "authenticated",
  data: { user: { walletAddress: "0x1111111111111111111111111111111111111111" } },
};

vi.mock("next-auth/react", () => ({
  useSession: () => mockSessionState,
  SessionContext: React.createContext(null),
}));

vi.mock("@/components/TxLane", () => ({
  sendOps: (...args: unknown[]) => mockSendOps(...args),
}));

vi.mock("@/lib/useUserOpStatus", () => ({
  useUserOpStatus: () => ({
    snapshot: { stage: "idle", terminal: true, billAddress: null },
    track: mockTrack,
    retry: mockRetry,
    reset: mockReset,
  }),
}));

vi.mock("@/lib/chainBillCreated", () => ({
  fetchTransactionReceipt: (...args: unknown[]) => mockFetchReceipt(...args),
  billCreatedFromReceipt: (...args: unknown[]) => mockBillCreatedFromReceipt(...args),
}));

vi.mock("@/components/AddressVerifiedBadge", () => ({
  AddressVerifiedBadge: () => <span data-testid="mock-verified-badge" />,
}));

import * as router2a from "@/config/router2a";
import { V3HomeView } from "@/components/Home/V3HomeView";
import { V3SaveInstrument } from "@/components/ReserveDesk/V3SaveInstrument";
import { V3SplitComposer } from "@/components/CreateBillForm/V3SplitComposer";
import { V3TrustShieldPass } from "@/app/trust/[wallet]/V3TrustShieldPass";
import { V3LearnCatchAll } from "@/components/LearnHub/V3LearnCatchAll";
import { ProfileSessionProvider } from "@/app/(protected)/profile/ProfileSessionContext";
import ProfilePage from "@/app/(protected)/profile/page";

vi.mock("@/components/AuthButton", () => ({
  AuthButton: () => <button type="button">Sign in</button>,
}));
vi.mock("@/components/UserInfo", () => ({
  UserInfo: () => <div data-testid="mock-userinfo" />,
}));
vi.mock("@/components/OpenInWorldApp", () => ({
  OpenInWorldApp: () => <a data-testid="profile-open-in-wa" href="https://world.org">Open</a>,
}));
vi.mock("@/lib/morphoSaveWrite", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/morphoSaveWrite")>();
  return {
    ...actual,
    readSaveVaultPositions: vi.fn(async () => ({ ok: false })),
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Wave V3.2 Three-Pillar Color & Topology Elevation", () => {
  it("leads Home with Quick Launchpad before TandaHBS Showcase, shows @samaltman preset, and collapses Score-0 radar to 58,52 with zero Band B1", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/api/morpho-save")) {
          return new Response(
            JSON.stringify({
              vaults: [
                { assetSymbol: "USDC", openApy: 7.15 },
                { assetSymbol: "WLD", openApy: 1.42 },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            address: QUARANTINED_ADDR,
            quarantined: true,
            registryVeto: true,
            trustScore100: 0,
            band: { id: "B1", label: "Blocked" },
            trustScore: { score100: 0, ci90Halfwidth: 0 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    const { container } = render(
      <V3HomeView
        signedIn={false}
        username={null}
        walletAddress={null}
        initialScan={QUARANTINED_ADDR}
      />,
    );

    const instrumentsCard = screen.getByTestId("home-instruments-card");
    const crownCard = screen.getByTestId("home-tandahbs-crown");
    expect(instrumentsCard).toBeInTheDocument();
    expect(crownCard).toBeInTheDocument();
    expect(instrumentsCard.compareDocumentPosition(crownCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId("home-crown-gauge")).toBeInTheDocument();
    expect(screen.getByTestId("home-launch-tandabill-new")).toHaveAttribute("href", "/create");
    expect(screen.getByTestId("home-launch-tandasave-save")).toHaveAttribute("href", "/save");
    expect(container.textContent ?? "").toContain("@samaltman");
    expect(container.textContent ?? "").not.toContain("Syncing");

    await waitFor(() => {
      expect(screen.getByTestId("home-crown-verdict").textContent).toMatch(/^(?:Restricted|Quarantined) 0\/100/);
    });
    expect(crownCard.textContent ?? "").not.toContain("Band B1");
    await waitFor(() => {
      expect(screen.getByTestId("home-launch-tandasave-save").textContent ?? "").toContain("7.15% USDC");
    });

    fireEvent.click(screen.getByTestId("home-inspect-signals-btn"));
    const poly = screen.getByTestId("sheet-radar-polygon");
    expect(poly.getAttribute("points")).toBe("58,52 58,52 58,52 58,52 58,52 58,52 58,52 58,52");
  });

  it("renders V3SaveInstrument with seeded rates, zero APY strings, zero disabled buttons, and execution sheet", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            vaults: [
              { assetSymbol: "USDC", openApy: 7.2 },
              { assetSymbol: "WLD", openApy: 1.5 },
            ],
            asOfUtc: "2026-12-19T16:00:00Z",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    const { container } = render(<V3SaveInstrument writesLive={false} />);
    expect(screen.getByTestId("save-rate-usdc")).toHaveTextContent("7.36%");
    expect(screen.getByTestId("save-mode-dot")).toHaveClass("bg-[#EAB308]");
    await waitFor(() => {
      expect(screen.getByTestId("save-rate-usdc")).toHaveTextContent("7.20%");
    });
    fireEvent.click(screen.getByRole("button", { name: "World WLD" }));
    await waitFor(() => {
      expect(screen.getByTestId("save-rate-wld")).toHaveTextContent("1.50%");
    });
    expect(screen.getByTestId("save-projection-slider")).toBeInTheDocument();
    expect(container.querySelectorAll("button[disabled]")).toHaveLength(0);
    expect(container.textContent ?? "").not.toMatch(/\bAPY\b/i);
    expect(container.textContent ?? "").not.toMatch(BANNED_DASH_RE);

    fireEvent.click(screen.getByTestId("save-deposit-btn"));
    expect(screen.getByTestId("save-execution-sheet")).toHaveAttribute("open");
  });

  it("switches V3LearnCatchAll across all 4 modes cleanly", () => {
    render(<V3LearnCatchAll practiceSlot={<div>Practice Table</div>} faqUrl="https://tandabill.world/trust/#support" />);
    expect(screen.getByText("Practice Table")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("learn-mode-pillars"));
    expect(screen.getByTestId("learn-pillars-card")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("learn-mode-tanda"));
    expect(screen.getByTestId("learn-tanda-card").textContent ?? "").toContain("33,000,000");
    fireEvent.click(screen.getByTestId("learn-mode-faq"));
    expect(screen.getByTestId("learn-faq-card")).toBeInTheDocument();
  });

  it("decouples LiveExplorer from /create, exports all 6 primitives, and keeps v3.0 files Law S0 clean", () => {
    const createSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(protected)/create/page.tsx"),
      "utf8",
    );
    expect(createSrc).not.toContain("<LiveExplorer");
    expect(createSrc).toContain('permanentRedirect("/proofs")');

    const proofsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(protected)/proofs/page.tsx"),
      "utf8",
    );
    expect(proofsSrc).toContain("https://tandabill.world/proofs/");
    expect(proofsSrc).not.toContain("OpenInWorldApp");

    const profileSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(protected)/profile/page.tsx"),
      "utf8",
    );
    expect(profileSrc).toContain("isAgentPersona");
    expect(profileSrc).toContain("profile-signals-sheet");

    const primSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/v3/V3Primitives.tsx"),
      "utf8",
    );
    for (const fn of ["AppTabShell", "InstrumentCard", "SegmentedControl", "MetricDisplay", "PrimaryButton", "DetailSheet"]) {
      expect(primSrc).toContain(`export function ${fn}`);
    }

    for (const rel of [
      "src/styles/v3-tokens.css",
      "src/components/v3/V3Primitives.tsx",
      "src/components/Home/V3HomeView.tsx",
      "src/components/ReserveDesk/V3SaveInstrument.tsx",
      "src/components/CreateBillForm/V3SplitComposer.tsx",
      "src/components/try/TryDinnerTableHero.tsx",
      "src/app/trust/[wallet]/V3TrustShieldPass.tsx",
    ]) {
      const txt = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(txt).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it("auto-opens Open Table GuestTableInviteCard inside DetailSheet on /create?openTable=1&seats=3", async () => {
    window.history.replaceState({}, "", "/create?openTable=1&seats=3");
    mockSessionState = {
      status: "authenticated",
      data: { user: { walletAddress: "0x1111111111111111111111111111111111111111" } },
    };
    render(<V3SplitComposer />);
    await waitFor(() => {
      const dlg = screen.getByTestId("create-share-sheet");
      expect(dlg).toHaveAttribute("open");
    });
    expect(screen.getByTestId("guest-table-invite-card")).toBeInTheDocument();
    window.history.replaceState({}, "", "/");
  });

  it("computes Itemized + Tip via snapSettleMath preserving WLD token and blocks Score-0 veto seats", async () => {
    window.history.replaceState({}, "", "/create");
    vi.spyOn(router2a, "tokensForChain").mockReturnValue([router2a.USDC_480, router2a.WLD_480]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            address: QUARANTINED_ADDR,
            quarantined: true,
            registryVeto: true,
            trustScore100: 0,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );
    render(<V3SplitComposer />);
    fireEvent.click(screen.getByTestId("create-token-wld"));
    fireEvent.click(screen.getByTestId("create-style-itemized"));
    expect(screen.getByTestId("create-itemized-seat-shares").textContent ?? "").toContain("WLD");
    fireEvent.click(screen.getByTestId("create-itemized-apply-btn"));
    expect((screen.getByTestId("create-amount") as HTMLInputElement).value).not.toBe("");
    expect(screen.getByTestId("create-token-toggle")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("create-payee"), { target: { value: QUARANTINED_ADDR } });
    fireEvent.click(screen.getByTestId("create-add-seat-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("create-veto-warning")).toBeInTheDocument();
    });
    expect(screen.getByTestId("create-submit")).toBeDisabled();
  });

  it("routes MiniKit userOpHash to lifecycle.track and EIP-1193 txHash to receipt decoder", async () => {
    window.history.replaceState({}, "", "/create?openTable=1&seats=2&amount=10.00");
    mockSendOps.mockReset();
    mockTrack.mockReset();
    mockFetchReceipt.mockReset();
    mockBillCreatedFromReceipt.mockReset();

    mockSendOps.mockResolvedValueOnce({ ok: true, lane: "minikit", hash: "0xuserop123" });
    render(<V3SplitComposer />);
    await waitFor(() => expect(screen.getByTestId("create-submit")).not.toBeDisabled());
    fireEvent.click(screen.getByTestId("create-submit"));
    await waitFor(() => {
      expect(mockTrack).toHaveBeenCalledWith("0xuserop123");
    });

    cleanup();
    mockSendOps.mockResolvedValueOnce({ ok: true, lane: "eip1193", hash: "0xtxhash456" });
    mockFetchReceipt.mockResolvedValueOnce({ status: "0x1", logs: [] });
    mockBillCreatedFromReceipt.mockReturnValueOnce({
      status: "success",
      bill_address: "0x2222222222222222222222222222222222222222",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
    render(<V3SplitComposer />);
    await waitFor(() => expect(screen.getByTestId("create-submit")).not.toBeDisabled());
    fireEvent.click(screen.getByTestId("create-submit"));
    await waitFor(() => {
      expect(mockFetchReceipt).toHaveBeenCalled();
    });
    window.history.replaceState({}, "", "/");
  });

  it("renders V3TrustShieldPass as 2-card human pass, agent embed boxes, and Score-0 veto lock", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).toLowerCase().includes("0x098b")) {
          return new Response(
            JSON.stringify({
              address: QUARANTINED_ADDR,
              quarantined: true,
              registryVeto: true,
              trustScore100: 0,
              band: { id: "B1", label: "Blocked" },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
            trustScore100: 64,
            verified: false,
            trustScore: { score100: 64, ci90Halfwidth: 4.3 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    const human = render(<V3TrustShieldPass wallet="vitalik.eth" isAgentPersona={false} />);
    await waitFor(() => expect(screen.getByTestId("trust-pass-standing-row")).toHaveTextContent("Standing 64"));
    expect(screen.getByTestId("trust-start-split-cta")).toBeInTheDocument();
    expect(screen.queryByTestId("trust-agent-embed-box")).not.toBeInTheDocument();
    expect(human.container.textContent ?? "").not.toContain("Band B1");
    cleanup();

    render(<V3TrustShieldPass wallet="vitalik.eth" isAgentPersona={true} />);
    await waitFor(() => expect(screen.getByTestId("trust-agent-embed-box")).toBeInTheDocument());
    expect(screen.getByTestId("trust-copy-md-btn")).toBeInTheDocument();
    expect(screen.getByTestId("trust-copy-html-btn")).toBeInTheDocument();
    cleanup();

    const veto = render(<V3TrustShieldPass wallet={QUARANTINED_ADDR} isAgentPersona={false} />);
    await waitFor(() => expect(screen.getByTestId("trust-pass-standing-row")).toHaveTextContent("Restricted 0/100"));
    expect(screen.queryByTestId("trust-start-split-cta")).not.toBeInTheDocument();
    expect(veto.container.textContent ?? "").not.toContain("Band B1");
    fireEvent.click(screen.getByTestId("trust-inspect-signals-btn"));
    expect(screen.getByTestId("sheet-radar-polygon").getAttribute("points")).toBe(
      "58,52 58,52 58,52 58,52 58,52 58,52 58,52 58,52",
    );
  });

  it("syncs connected /profile session score via requester self-lookup with no duplicate 0x line and borderless orange badge callout", async () => {
    const SELF_ADDR = "0xF76b2c6eA85C30ef3562b471A1E33C8d57786D5F";
    mockSessionState = { status: "unauthenticated", data: null };
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        calls.push(u);
        if (u.includes("/api/hbs-standing")) {
          return new Response(
            JSON.stringify({
              address: SELF_ADDR,
              trustScore100: 72,
              band: { id: "B1", label: "Starter" },
              trustScore: { score100: 72, ci90Halfwidth: 5.3 },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (u.includes("/api/morpho-save")) {
          return new Response(
            JSON.stringify({
              vaults: [
                { assetSymbol: "USDC", openApy: 7.36 },
                { assetSymbol: "WLD", openApy: 1.42 },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ bills: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    render(
      <ProfileSessionProvider walletAddress={SELF_ADDR} username={null}>
        <ProfilePage />
      </ProfileSessionProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("profile-passport-card")).toHaveTextContent("72");
      expect(screen.getByTestId("profile-passport-card")).toHaveTextContent("Floor 66.7");
    });
    expect(
      calls.some(
        (u) =>
          u.includes(`/api/hbs-standing?address=${SELF_ADDR}`) &&
          u.includes(`requester=${SELF_ADDR}`),
      ),
    ).toBe(true);
    const card = screen.getByTestId("profile-passport-card");
    const badgeImg = screen.getByTestId("profile-pass-badge-img");
    expect(badgeImg).toHaveAttribute("src", `/api/badge/${SELF_ADDR}`);
    const headingsAboveBadge = Array.from(card.querySelectorAll("h2, p")).filter((el) =>
      Boolean(el.compareDocumentPosition(badgeImg) & Node.DOCUMENT_POSITION_FOLLOWING),
    );
    expect(
      headingsAboveBadge.some((el) => /0xF76b(?:\.{3}|\u2026)6D5F/i.test(el.textContent ?? "")),
    ).toBe(false);

    const badgeRouteSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/api/badge/[wallet]/route.ts"),
      "utf8",
    );
    expect(badgeRouteSrc).toContain(
      `<rect x="290" y="16" width="76" height="56" rx="10" fill="\${calloutFill}" fill-opacity="\${calloutOpacity}"/>`,
    );
    expect(badgeRouteSrc).not.toContain("#38BDF8");
    expect(
      fs.readFileSync(path.resolve(process.cwd(), "src/components/TandaShieldCrest/index.tsx"), "utf8"),
    ).not.toContain("#38BDF8");
  });
});
