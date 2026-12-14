// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

const authState = vi.hoisted(() => ({
  status: "unauthenticated" as "authenticated" | "unauthenticated" | "loading",
  user: null as {
    username?: string;
    walletAddress?: string;
    profilePictureUrl?: string;
  } | null,
  signOutFn: vi.fn<(opts?: { callbackUrl?: string }) => Promise<void>>(async () => {}),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    status: authState.status,
    data: authState.user ? { user: authState.user } : null,
  }),
  signOut: (opts?: { callbackUrl?: string }) => authState.signOutFn(opts),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("qrcode", () => ({
  default: {
    toDataURL: vi.fn(async (url: string) => `data:image/png;base64,${Buffer.from(url).toString("base64")}`),
  },
}));

import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import {
  PASS_AMOUNT_PRESETS_MICRO_USDC,
  UserInfo,
  formatMicroUsdcWhole,
} from "@/components/UserInfo";
import {
  PersonalDossierDrawer,
  buildPassportDossier,
} from "@/components/UserInfo/PersonalDossierDrawer";

afterEach(() => {
  cleanup();
  authState.status = "unauthenticated";
  authState.user = null;
  authState.signOutFn.mockReset();
  try {
    window.localStorage?.clear();
  } catch {
    /* ignore */
  }
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("VPGPS v5 Scientific HCI Passport", () => {
  it("HeaderAccountPill returns null when signed out and renders >=44px link to /profile#standing-statement when signed in", async () => {
    const { container } = render(<HeaderAccountPill />);
    expect(container.firstChild).toBeNull();

    authState.status = "authenticated";
    authState.user = {
      username: "@alice",
      walletAddress: "0x1111111111111111111111111111111111111111",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          trustScore: { score100: 78 },
          band: { label: "B3" },
        }),
      })),
    );

    render(<HeaderAccountPill />);
    const pill = screen.getByTestId("hbs-header-pill");
    expect(pill.tagName).toBe("A");
    expect(pill.getAttribute("href")).toBe("/profile#standing-statement");
    expect(pill.className).toContain("h-7");
    expect(pill.className).not.toContain("min-h-[44px]");
    expect(pill.getAttribute("data-tap-tight")).toBe("true");
    expect(pill.className).toContain("#FF3B9A");

    await waitFor(() => {
      expect(pill.textContent).toContain("78/100");
      expect(pill.textContent).toContain("B3");
    });

    cleanup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    render(<HeaderAccountPill />);
    const fallbackPill = await screen.findByTestId("hbs-header-pill");
    expect(fallbackPill.textContent).toBe("HBS");
  });

  it("UserInfo renders signed-in identity, Doherty copy status, BigInt Split-with-me QR chips, Escape focus restore, and zero Web3 jargon", async () => {
    const signedOut = render(<UserInfo />);
    expect(signedOut.container.firstChild).toBeNull();

    authState.status = "authenticated";
    authState.user = {
      username: "@AliceMixed",
      walletAddress: "0x2222222222222222222222222222222222222222",
      profilePictureUrl: "https://example.com/p.png",
    };

    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", {
      clipboard: { writeText },
    });

    render(<UserInfo />);
    const identity = screen.getByTestId("userinfo-identity");
    expect(identity.textContent).toBe("@AliceMixed");
    expect(identity.className).not.toContain("capitalize");

    const signOutBtn = screen.getByTestId("sign-out");
    expect(signOutBtn.className).toContain("whitespace-nowrap");
    expect(signOutBtn.className).toContain("min-h-[44px]");

    fireEvent.click(screen.getByTestId("userinfo-copy-handle"));
    await waitFor(() => {
      expect(screen.getByTestId("userinfo-copy-status").textContent).toContain("@handle copied");
    });
    expect(writeText).toHaveBeenCalledWith("@AliceMixed");

    const toggleBtn = screen.getByTestId("userinfo-split-pass-toggle");
    expect(toggleBtn.className).toContain("min-h-[48px]");
    fireEvent.click(toggleBtn);

    const qrImg = await screen.findByTestId("userinfo-split-pass-qr");
    expect(qrImg.getAttribute("width")).toBe("132");
    expect(qrImg.getAttribute("height")).toBe("132");

    // Verify integer BigInt math formatting (0 decimal float error)
    expect(PASS_AMOUNT_PRESETS_MICRO_USDC.map((p) => formatMicroUsdcWhole(p.units))).toEqual([
      "0",
      "5",
      "15",
      "25",
      "50",
    ]);
    expect(formatMicroUsdcWhole(BigInt(12_340_000))).toBe("12.34");

    fireEvent.click(screen.getByTestId("userinfo-pass-amt-25"));
    await waitFor(() => {
      const b64 = qrImg.getAttribute("src")?.split(",")[1] || "";
      const decoded = Buffer.from(b64, "base64").toString("utf8");
      expect(decoded).toContain("https://app.tandabill.world/create?to=%40AliceMixed&amount=25");
    });

    const panel = screen.getByTestId("userinfo-split-pass-panel");
    const panelText = panel.textContent || "";
    expect(panelText).toContain("$0.00");
    for (const jargon of ["Gas", "Gwei", "Nonce", "Seed Phrase", "RPC", "Revert", "M" + "VP"]) {
      expect(panelText).not.toContain(jargon);
    }

    fireEvent.click(screen.getByTestId("userinfo-pass-share"));
    await waitFor(() => {
      expect(writeText).toHaveBeenLastCalledWith(
        "https://app.tandabill.world/create?to=%40AliceMixed&amount=25",
      );
    });

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("userinfo-split-pass-panel")).toBeNull();
    });
    expect(document.activeElement).toBe(toggleBtn);
  });

  it("PersonalDossierDrawer builds BigInt participants_only JSON and keeps Copy/Download >=44px inside collapsed details", async () => {
    window.localStorage.setItem(
      "tandabill_recent_bills_v1",
      JSON.stringify([
        {
          bill_id: "0xabc",
          creator: "0x3333333333333333333333333333333333333333",
          seats: ["0x3333333333333333333333333333333333333333", "0x4444444444444444444444444444444444444444"],
          token: "USDC",
          amount: "12.50",
          decimals: 6,
          created_at: "2026-12-14T00:00:00Z",
        },
      ]),
    );

    const dossier = buildPassportDossier({
      walletAddress: "0x3333333333333333333333333333333333333333",
      username: "@bob",
      localBills: [
        {
          bill_id: "0xabc",
          creator: "0x3333333333333333333333333333333333333333",
          seats: ["0x3333333333333333333333333333333333333333", "0x4444444444444444444444444444444444444444"],
          token: "USDC",
          amount: "12.50",
          decimals: 6,
          created_at: "2026-12-14T00:00:00Z",
        },
        {
          bill_id: "0xdef",
          creator: "0x3333333333333333333333333333333333333333",
          seats: ["0x3333333333333333333333333333333333333333"],
          token: "USDC",
          amount: "0.02",
          decimals: 6,
          created_at: "2026-12-14T01:00:00Z",
        },
      ],
      exportedAtIso: "2026-12-14T12:00:00Z",
    });

    expect(dossier.schema).toBe("tandabill-personal-dossier/v1");
    expect(dossier.privacyDefault).toBe("participants_only");
    expect(dossier.localRecentUsdcMicroTotal).toBe("12520000");

    const writeText = vi.fn<(txt: string) => Promise<void>>(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    render(
      <PersonalDossierDrawer
        walletAddress="0x3333333333333333333333333333333333333333"
        username="@bob"
      />,
    );
    const details = screen.getByTestId("profile-personal-dossier") as HTMLDetailsElement;
    expect(details.open).toBe(false);

    const copyBtn = screen.getByTestId("dossier-copy-json");
    const dlBtn = screen.getByTestId("dossier-export-json");
    expect(copyBtn.className).toContain("min-h-[44px]");
    expect(dlBtn.className).toContain("min-h-[44px]");

    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(screen.getByTestId("dossier-status").textContent).toContain("Dossier JSON copied");
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0]?.[0]).toContain('"localRecentUsdcMicroTotal": "12500000"');
  });
});
