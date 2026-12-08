// @vitest-environment jsdom
// P0 login recovery (2026-12-08): verifies Chrome, Edge (injected EIP-1193 /
// MetaMask), and World App login paths end-to-end across AuthButton,
// OpenInWorldApp, walletAuth, and browserWalletAuth without LiveFeedback
// ever hiding buttons behind `.invisible` on error.
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MiniKit } from "@worldcoin/minikit-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";

const M = vi.hoisted(() => ({
  signIn: vi.fn(async () => ({ error: undefined, ok: true, status: 200, url: "/profile" })),
  getNewNonces: vi.fn(async () => ({ nonce: "n0nce12345678", signedNonce: "sig_n0nce_1" })),
  assign: vi.fn(),
}));

vi.mock("next-auth/react", () => ({
  signIn: M.signIn,
}));

vi.mock("@/auth/wallet/server-helpers", () => ({
  getNewNonces: M.getNewNonces,
}));

import { AuthButton } from "@/components/AuthButton";
import { PORTAL_APP_ID } from "@/lib/portalAnchors";

const origFetch = globalThis.fetch;
const origLocation = window.location;

function setPathname(path: string) {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      origin: "https://app.tandabill.world",
      host: "app.tandabill.world",
      pathname: path,
      search: "",
      href: `https://app.tandabill.world${path}`,
      assign: M.assign,
    },
  });
}

function hasInvisibleAncestor(el: HTMLElement): boolean {
  let cur: HTMLElement | null = el;
  while (cur) {
    if (cur.classList.contains("invisible")) return true;
    cur = cur.parentElement;
  }
  return false;
}

beforeEach(() => {
  M.signIn.mockClear();
  M.getNewNonces.mockClear();
  M.assign.mockClear();
  delete (window as { WorldApp?: unknown }).WorldApp;
  delete (window as { ethereum?: unknown }).ethereum;
  delete (window as { MiniKit?: unknown }).MiniKit;
  setPathname("/profile");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  globalThis.fetch = origFetch;
  Object.defineProperty(window, "location", {
    configurable: true,
    value: origLocation,
  });
  delete (window as { WorldApp?: unknown }).WorldApp;
  delete (window as { ethereum?: unknown }).ethereum;
  delete (window as { MiniKit?: unknown }).MiniKit;
});

describe("AuthButton P0 login recovery", () => {
  it("Chrome (plain, /profile): renders Open in World App with canonical PORTAL_APP_ID and /profile path", async () => {
    render(<AuthButton />);
    const link = await screen.findByTestId("auth-open-in-worldapp");
    const href = link.getAttribute("href") ?? "";
    expect(href).toBe(
      `https://world.org/mini-app?app_id=${PORTAL_APP_ID}&path=%2Fprofile`,
    );
    expect(href).not.toContain("app_e691"); // retired app id must never ship
    expect(link.className).toMatch(/(?:^|\s)flex(?:\s|$)/);
    expect(link.className).toMatch(/(?:^|\s)min-h-\[44px\](?:\s|$)/);
    expect(screen.queryByTestId("auth-connect-wallet")).toBeNull();
  });

  it("Edge (MetaMask / EIP-1193 injected): keeps Open in World App primary and browser wallet retryable on error", async () => {
    const account = privateKeyToAccount(generatePrivateKey());
    const personalSignCalls: Array<{ method: string; params?: unknown }> = [];
    let shouldRejectSign = true;

    (window as { ethereum?: unknown }).ethereum = {
      isMetaMask: true,
      request: vi.fn(async ({ method, params }: { method: string; params?: unknown }) => {
        if (method === "eth_requestAccounts") {
          return [account.address.toLowerCase()];
        }
        if (method === "wallet_switchEthereumChain") {
          throw Object.assign(new Error("Method not supported"), { code: -32601 });
        }
        if (method === "personal_sign") {
          personalSignCalls.push({ method, params });
          if (shouldRejectSign) {
            throw Object.assign(new Error("User rejected the request."), { code: 4001 });
          }
          return account.signMessage({
            message: { raw: (params as string[])[0] as `0x${string}` },
          });
        }
        return null;
      }),
    };

    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ nonce: "edgeNonce1234", signedNonce: "sig_edge" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    render(<AuthButton />);

    // Primary CTA stays Open in World App (MetaMask never hijacks World ID)
    const waLink = await screen.findByTestId("auth-open-in-worldapp");
    expect(waLink).toHaveAttribute(
      "href",
      `https://world.org/mini-app?app_id=${PORTAL_APP_ID}&path=%2Fprofile`,
    );

    const browserBtn = screen.getByTestId("auth-connect-wallet");
    fireEvent.click(browserBtn);

    const alert = await screen.findByTestId("auth-error");
    expect(alert).toHaveAttribute("role", "alert");
    expect(alert.textContent).toContain("dismissed");

    // Both CTAs must remain visible and interactive after rejection (no LiveFeedback `.invisible`)
    expect(hasInvisibleAncestor(waLink)).toBe(false);
    expect(hasInvisibleAncestor(browserBtn)).toBe(false);
    expect(browserBtn).not.toBeDisabled();
    expect(personalSignCalls).toHaveLength(1);
    expect((personalSignCalls[0].params as string[])[0]).toMatch(/^0x[0-9a-f]+$/i);
    expect((personalSignCalls[0].params as string[])[1]).toBe(account.address);

    // Retry succeeds with EIP-55 checksummed address and 0x-hex payload even when chain switch returned -32601
    shouldRejectSign = false;
    fireEvent.click(browserBtn);

    await waitFor(() => {
      expect(M.signIn).toHaveBeenCalledWith(
        "credentials",
        expect.objectContaining({
          redirect: false,
          nonce: "edgeNonce1234",
          signedNonce: "sig_edge",
        }),
      );
    });
    expect(M.assign).toHaveBeenCalledWith("/profile");
  });

  it("World App cold launch: installs MiniKit with PORTAL_APP_ID before walletAuth and stays visible for retry on decline", async () => {
    (window as { WorldApp?: unknown }).WorldApp = { supported_commands: [{ name: "wallet-auth", supported_versions: [1, 2] }] };

    let installed = false;
    const isInstalledSpy = vi.spyOn(MiniKit, "isInstalled").mockImplementation(() => installed);
    const installSpy = vi.spyOn(MiniKit, "install").mockImplementation(() => {
      installed = true;
      return { success: true };
    });

    let allowSuccess = false;
    const walletAuthSpy = vi.spyOn(MiniKit, "walletAuth").mockImplementation(async () => {
      expect(installed).toBe(true);
      if (!allowSuccess) {
        return { executedWith: "minikit", data: {} as never };
      }
      return {
        executedWith: "minikit",
        data: {
          status: "success",
          address: "0x3ba6E29df95FC798F50220D20b5b74Ec011BcF69",
          message: "siwe message",
          signature: "0xdeadbeef",
        } as never,
      };
    });

    render(<AuthButton />);

    await waitFor(() => {
      expect(installSpy).toHaveBeenCalledWith(PORTAL_APP_ID);
      expect(walletAuthSpy).toHaveBeenCalledTimes(1);
    });
    expect(isInstalledSpy).toHaveBeenCalled();

    const alert = await screen.findByTestId("auth-error");
    expect(alert).toHaveAttribute("role", "alert");

    const retryBtn = screen.getByTestId("auth-signin-worldapp");
    expect(hasInvisibleAncestor(retryBtn)).toBe(false);
    expect(retryBtn).not.toBeDisabled();

    allowSuccess = true;
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(M.signIn).toHaveBeenCalledTimes(1);
    });
    expect(M.assign).toHaveBeenCalledWith("/profile");
  });
});
