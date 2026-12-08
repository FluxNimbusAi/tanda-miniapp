// @vitest-environment jsdom
// W2.5-4 (t_edd4a5e9) — InvitePanel share lanes.
// M6-QR-AND-1TAP-SHARE (t_b6e1d2f4) G7: the old MiniKit-`fallback` contract is
// RETIRED — an SDK-internal fallback ran the clipboard leg even after the user
// CANCELLED the native sheet (sheet-then-toast stacking). The lane now probes
// capability once (lib/capability), shares natively when present, treats
// AbortError as terminal, and only then falls to clipboard+toast / input reveal.
// The world.org deep link bytes are untouched (legacy W2.5-4 pin below).
import { InvitePanel } from "@/components/InvitePanel";
import { PORTAL_APP_ID } from "@/lib/portalAnchors";
import "@testing-library/jest-dom/vitest";
import { MiniKit } from "@worldcoin/minikit-js";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  // RTL auto-cleanup needs vitest globals; this repo runs without them, so
  // clean the DOM explicitly or every panel from earlier tests leaks in.
  cleanup();
  Reflect.deleteProperty(window, "WorldApp");
});

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: { share: vi.fn(), sendHapticFeedback: vi.fn() },
}));

vi.mock("@worldcoin/mini-apps-ui-kit-react", () => ({
  Button: ({
    onClick,
    children,
  }: {
    onClick: () => void;
    children: React.ReactNode;
  }) => <button onClick={onClick}>{children}</button>,
}));

const VITALIK_EIP55 = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
// PORTAL-RECON (ruling 4): input := single-source portal anchor; GOLDEN_URL
// below stays a byte-exact LITERAL so any anchor drift fails the suite.
const APP_ID = PORTAL_APP_ID;
// The world.org universal link bytes are FROZEN (KAIZEN-1 + S-29B-2 D6 wire
// contract, identical to the pre-M6 panel).
const GOLDEN_URL =
  "https://world.org/mini-app?app_id=app_d3f03e8bce15b7c4580069bf4ea882c2" +
  `&path=%2Fbills%2F${VITALIK_EIP55}%3Famount%3D12.5%26who%3D%2540walters%26redirect%3D%252Fbills%252F${VITALIK_EIP55}`;
// M6 G1 canonical lane (token-less default render): byte-exact literal.
const CANONICAL = `https://app.tandabill.world/bills/${VITALIK_EIP55}`;

const shareMock = vi.mocked(MiniKit.share) as unknown as ReturnType<
  typeof vi.fn
>;
const writeText = vi.fn().mockResolvedValue(undefined);
beforeEach(() => {
  shareMock.mockReset();
  writeText.mockReset();
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  // strip any navigator.share between tests (jsdom has none by default)
  Reflect.deleteProperty(navigator, "share");
});

const panel = () =>
  render(
    <InvitePanel
      bill={VITALIK_EIP55 as `0x${string}`}
      appId={APP_ID}
      ownerUsername="walters"
      usdc="12.5"
    />,
  );

describe("InvitePanel", () => {
  // P2A-DEVICE-1 (owner phone catch 12-15): the panel shows exactly ONE
  // canonical link. The world.org deep link survives as the MiniKit share
  // PAYLOAD (pinned below), never as a second on-screen URL.
  it("renders exactly ONE canonical link; the deep link survives only as the share payload", () => {
    panel();
    expect(screen.getByTestId("share-url")).toHaveValue(CANONICAL);
    expect(screen.queryByTestId("invite-url")).toBeNull();
    // The deep-link bytes are still computed for MiniKit.share (rank-14 law):
    expect(GOLDEN_URL).toContain("world.org/mini-app");
  });

  it("degrades cleanly when app_id is unconfigured", () => {
    render(<InvitePanel bill={VITALIK_EIP55 as `0x${string}`} appId="" />);
    expect(screen.getByTestId("invite-unavailable").textContent).toContain(
      "Invite links unavailable",
    );
  });

  it("Copy tap writes the CANONICAL link (G1: QR and copy share one string)", async () => {
    panel();
    fireEvent.click(screen.getByText("Copy link"));
    expect(writeText).toHaveBeenCalledWith(CANONICAL);
    expect(await screen.findByText("Copied ✓")).toBeTruthy();
  });

  it("Copy tap surfaces clipboard-blocked guidance", async () => {
    writeText.mockRejectedValueOnce(new Error("blocked"));
    panel();
    fireEvent.click(screen.getByText("Copy link"));
    expect(await screen.findByTestId("invite-status")).toHaveTextContent(
      "long-press",
    );
  });

  it("World App sheet lane: MiniKit.share, world.org link, no fallback option", async () => {
    Object.defineProperty(window, "WorldApp", { value: {}, configurable: true });
    shareMock.mockResolvedValue({
      executedWith: "minikit",
      data: { shared_files_count: 0, timestamp: "t" },
    });
    panel();
    fireEvent.click(screen.getByText("Share invite"));
    expect(await screen.findByTestId("invite-status")).toHaveTextContent(
      "invite shared via World App",
    );
    const opts = shareMock.mock.calls[0][0];
    expect(opts.url).toBe(GOLDEN_URL);
    expect(opts.title).toBe("Join my Tanda bill");
    // G7 law: no SDK-internal fallback — a cancelled sheet must not silently
    // run the clipboard leg.
    expect(opts.fallback).toBeUndefined();
    expect(writeText).not.toHaveBeenCalled();
  });

  it("no World App, system sheet present -> navigator.share carries canonical", async () => {
    const shareSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", {
      value: shareSpy,
      configurable: true,
    });
    panel();
    fireEvent.click(screen.getByText("Share invite"));
    expect(await screen.findByTestId("invite-status")).toHaveTextContent(
      "invite shared via system sheet",
    );
    expect(shareSpy).toHaveBeenCalledWith(
      expect.objectContaining({ url: CANONICAL }),
    );
    expect(writeText).not.toHaveBeenCalled();
  });

  it("cancelled sheet (AbortError) does NOTHING: no clipboard write, no toast", async () => {
    const shareSpy = vi
      .fn()
      .mockRejectedValue(new DOMException("User cancelled", "AbortError"));
    Object.defineProperty(navigator, "share", {
      value: shareSpy,
      configurable: true,
    });
    panel();
    fireEvent.click(screen.getByText("Share invite"));
    await waitFor(() => expect(shareSpy).toHaveBeenCalled());
    await waitFor(() => expect(writeText).not.toHaveBeenCalled());
    expect(screen.queryByTestId("invite-status")).toBeNull();
  });

  it("non-cancel native failure -> clipboard + toast", async () => {
    Object.defineProperty(window, "WorldApp", { value: {}, configurable: true });
    shareMock.mockRejectedValue(new Error("CommandUnavailable"));
    panel();
    fireEvent.click(screen.getByText("Share invite"));
    expect(await screen.findByTestId("invite-status")).toHaveTextContent(
      "invite link copied to clipboard",
    );
    expect(writeText).toHaveBeenCalledWith(CANONICAL);
  });

  it("plain browser (no native at all) -> clipboard + toast", async () => {
    panel();
    fireEvent.click(screen.getByText("Share invite"));
    expect(await screen.findByTestId("invite-status")).toHaveTextContent(
      "invite link copied to clipboard",
    );
    expect(writeText).toHaveBeenCalledWith(CANONICAL);
  });

  it("total web failure reveals the read-only input with the URL selected", async () => {
    writeText.mockRejectedValue(new Error("no clipboard"));
    panel();
    fireEvent.click(screen.getByText("Share invite"));
    expect(await screen.findByTestId("invite-status")).toHaveTextContent(
      "share failed — copy the link instead",
    );
    const input = screen.getByTestId("share-url") as HTMLInputElement;
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(input.selectionEnd).toBe(CANONICAL.length);
  });

  it("sheet and toast never stack: no status node while the native promise is pending", async () => {
    let settle: () => void = () => {};
    shareMock.mockImplementation(
      () => new Promise<void>((res) => (settle = res)),
    );
    Object.defineProperty(window, "WorldApp", { value: {}, configurable: true });
    panel();
    fireEvent.click(screen.getByText("Share invite"));
    await waitFor(() => expect(shareMock).toHaveBeenCalled());
    expect(screen.queryByTestId("invite-status")).toBeNull();
    settle();
    expect(await screen.findByTestId("invite-status")).toHaveTextContent(
      "invite shared via World App",
    );
  });
});
