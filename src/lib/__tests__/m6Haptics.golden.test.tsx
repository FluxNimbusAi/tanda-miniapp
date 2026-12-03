// @vitest-environment jsdom
// M6-MINIKIT-HAPTICS (t_e914a5c7) G5 close bar.
// RECEIPT TRIPLE — Route: /bills/[id] share flow (InvitePanel is the haptic
// moment carrier mounted there) · Viewport: jsdom 1024×768 · Element identity:
// [data-testid="share-url"] + [data-testid="invite-status"].
// Laws pinned: fireHaptic ONLY runs when the ONE capability probe
// (lib/capability) says 'worldapp'; a plain-browser window stub — NO MiniKit,
// NO WorldApp, NO ethereum — completes the full share flow with ZERO console
// errors, and the SDK payload shape is the vendored 2.0.3 signature (no
// invented flags).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { InvitePanel } from "@/components/InvitePanel";
import { fireHaptic } from "@/lib/haptics";
import { MiniKit } from "@worldcoin/minikit-js";
import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: { share: vi.fn(), sendHapticFeedback: hapticSpy },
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

afterEach(cleanup);

const BILL = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const writeText = vi.fn();
let errSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  hapticSpy.mockReset();
  hapticSpy.mockResolvedValue({ via: "minikit" });
  writeText.mockReset();
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(window, "WorldApp");
  Reflect.deleteProperty(window, "MiniKit");
  Reflect.deleteProperty(window, "ethereum");
  errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  errSpy.mockRestore();
  warnSpy.mockRestore();
});

describe("t_e914a5c7 G5 — capability gate", () => {
  it("plain window (no MiniKit/WorldApp/ethereum): fireHaptic is a silent no-op", async () => {
    await fireHaptic("success");
    await fireHaptic("selection");
    await fireHaptic("impact");
    expect(hapticSpy).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();
  });

  it("eip1193 window still NO haptics — only 'worldapp' opens the gate", async () => {
    Object.defineProperty(window, "ethereum", {
      value: { request: () => Promise.resolve(null) },
      configurable: true,
    });
    await fireHaptic("success");
    expect(hapticSpy).not.toHaveBeenCalled();
    Reflect.deleteProperty(window, "ethereum");
  });

  it("worldapp window: the pinned 2.0.3 SDK payload shapes fire", async () => {
    Object.defineProperty(window, "WorldApp", { value: {}, configurable: true });
    await fireHaptic("success");
    expect(hapticSpy).toHaveBeenLastCalledWith({
      hapticsType: "notification",
      style: "success",
    });
    await fireHaptic("selection");
    expect(hapticSpy).toHaveBeenLastCalledWith({
      hapticsType: "selection-changed",
    });
    await fireHaptic("impact");
    expect(hapticSpy).toHaveBeenLastCalledWith({
      hapticsType: "impact",
      style: "light",
    });
  });

  it("hostile SDK (throws) never escapes as an error", async () => {
    Object.defineProperty(window, "WorldApp", { value: {}, configurable: true });
    hapticSpy.mockRejectedValue(new Error("SendHapticFeedbackError"));
    await expect(fireHaptic("success")).resolves.toBeUndefined();
    expect(errSpy).not.toHaveBeenCalled();
  });

  it("plain-browser full share flow: completes, toast lands, ZERO console errors", async () => {
    render(<InvitePanel bill={BILL as `0x${string}`} ownerUsername="walters" />);
    fireEvent.click(screen.getByText("Copy link"));
    fireEvent.click(screen.getByText("Share invite"));
    expect(await screen.findByTestId("invite-status")).toHaveTextContent(
      "invite link copied to clipboard",
    );
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(hapticSpy).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("worldapp share success fires exactly one success haptic", async () => {
    Object.defineProperty(window, "WorldApp", { value: {}, configurable: true });
    (vi.mocked(MiniKit.share) as unknown as ReturnType<typeof vi.fn>)
      .mockResolvedValue({
        executedWith: "minikit",
        data: { shared_files_count: 0, timestamp: "t" },
      });
    render(<InvitePanel bill={BILL as `0x${string}`} ownerUsername="walters" />);
    fireEvent.click(screen.getByText("Share invite"));
    expect(await screen.findByTestId("invite-status")).toHaveTextContent(
      "invite shared via World App",
    );
    await waitFor(() => expect(hapticSpy).toHaveBeenCalledTimes(1));
    expect(hapticSpy).toHaveBeenCalledWith({
      hapticsType: "notification",
      style: "success",
    });
  });

  it("source law: haptics import the single capability probe, never re-detect", () => {
    // normalize-on-read (Windows CRLF trap)
    const text = readFileSync(
      resolve(process.cwd(), "src/lib/haptics.ts"),
      "utf8",
    ).replace(/\r\n/g, "\n");
    expect(text).toMatch(/probeCapability\(\) !== "worldapp"/);
  });
});
