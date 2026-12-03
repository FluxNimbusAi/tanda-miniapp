// @vitest-environment jsdom
// M6B-WORLD-NATIVE-POLISH follow-up (t_12cb3ff8 — owed goldens, Closes #237).
// RECEIPT TRIPLE — Route: /create circle-invite lane (InviteCirclePicker is the
// carrier, mounted from CreateBillForm) · Viewport: jsdom 1024×768 · Element
// identity: [data-testid="invite-circle-picker"] + [data-testid="invite-picker-open"]
// + [data-testid="invite-chat-send"] + [data-testid="top-toast"].
// Laws pinned (the two owed m6b laws):
//  (1) NO_DEAD_BUTTONS: the picker renders ONLY when the ONE capability probe
//      (lib/capability) === 'worldapp'. Plain and eip1193 windows see ZERO
//      tappable surface, and everything degrades with ZERO console errors when
//      MiniKit is undefined.
//  (2) CANCEL-NEVER-WRITES: a native-sheet cancel (error_code 'user_rejected')
//      produces NO state write — no onAdd call, no toast, no chat-send lane —
//      and the generation guard fences a rapid double-tap: only the NEWEST
//      sheet's answer may ever write.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { InviteCirclePicker } from "@/components/InviteCirclePicker";
import { pickInviteCircle, sendCircleInvites } from "@/lib/worldInvite";
import { MiniKit } from "@worldcoin/minikit-js";
import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const shareContactsSpy = vi.hoisted(() => vi.fn());
const chatSpy = vi.hoisted(() => vi.fn());
const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    shareContacts: shareContactsSpy,
    chat: chatSpy,
    sendHapticFeedback: hapticSpy,
  },
}));

const WALTERS = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const ADA = "0x1111111111111111111111111111111111111111";

type Deferred = {
  promise: Promise<unknown>;
  resolve: (v: unknown) => void;
};
function deferred(): Deferred {
  let resolveFn: (v: unknown) => void = () => {};
  const promise = new Promise<unknown>((res) => {
    resolveFn = res;
  });
  return { promise, resolve: resolveFn };
}
const pickedPayload = (username: string, walletAddress: string) => ({
  executedWith: "minikit",
  data: {
    status: "success",
    contacts: [{ username, walletAddress, profilePictureUrl: "" }],
    timestamp: "t",
  },
});
const CANCELLED = {
  executedWith: "minikit",
  data: { status: "error", error_code: "user_rejected" },
};

let errSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;

function asWorldApp() {
  Object.defineProperty(window, "WorldApp", { value: {}, configurable: true });
}

beforeEach(() => {
  shareContactsSpy.mockReset();
  chatSpy.mockReset();
  hapticSpy.mockReset();
  hapticSpy.mockResolvedValue({ via: "minikit" });
  errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, "WorldApp");
  Reflect.deleteProperty(window, "MiniKit");
  Reflect.deleteProperty(window, "ethereum");
  errSpy.mockRestore();
  warnSpy.mockRestore();
});

describe("m6b law 1 — InviteCirclePicker renders ONLY in World App (NO_DEAD_BUTTONS)", () => {
  it("plain browser window: renders nothing a user could tap into a void, zero console noise", () => {
    const onAdd = vi.fn();
    const { container } = render(<InviteCirclePicker onAdd={onAdd} />);
    expect(container.innerHTML).toBe("");
    expect(screen.queryByTestId("invite-circle-picker")).toBeNull();
    expect(screen.queryByTestId("invite-picker-open")).toBeNull();
    expect(shareContactsSpy).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("eip1193-only window (extension present, no World App): still renders NOTHING", () => {
    Object.defineProperty(window, "ethereum", {
      value: { request: () => Promise.resolve(null) },
      configurable: true,
    });
    const { container } = render(<InviteCirclePicker onAdd={vi.fn()} />);
    expect(container.innerHTML).toBe("");
    expect(errSpy).not.toHaveBeenCalled();
  });

  it("worldapp via window.WorldApp: the 1-tap picker button exists", async () => {
    asWorldApp();
    render(<InviteCirclePicker onAdd={vi.fn()} />);
    expect(await screen.findByTestId("invite-picker-open")).toBeInTheDocument();
  });

  it("worldapp via MiniKit.isInstalled(): the button exists too (probe's second leg)", async () => {
    Object.defineProperty(window, "MiniKit", {
      value: { isInstalled: () => true },
      configurable: true,
    });
    render(<InviteCirclePicker onAdd={vi.fn()} />);
    expect(await screen.findByTestId("invite-picker-open")).toBeInTheDocument();
  });

  it("plain browser with MiniKit undefined: lib lane fails closed, ZERO SDK work, ZERO console errors", async () => {
    expect(await pickInviteCircle()).toEqual({ status: "failed", code: "no_worldapp" });
    expect(await sendCircleInvites(["walters"])).toEqual({
      status: "failed",
      code: "no_worldapp",
    });
    expect(shareContactsSpy).not.toHaveBeenCalled();
    expect(chatSpy).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("worldapp but SDK surface missing (shareContacts undefined): toast + no crash, no write", async () => {
    asWorldApp();
    // @ts-expect-error simulating an SDK build without the contact lane
    delete MiniKit.shareContacts;
    const onAdd = vi.fn();
    render(<InviteCirclePicker onAdd={onAdd} />);
    fireEvent.click(await screen.findByTestId("invite-picker-open"));
    expect(await screen.findByTestId("top-toast")).toHaveTextContent(
      "Couldn\u2019t open the World App friend picker",
    );
    expect(onAdd).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();
    Object.defineProperty(MiniKit, "shareContacts", {
      value: shareContactsSpy,
      configurable: true,
    });
  });
});

describe("m6b law 2 — cancel never writes; generation guard fences double-tap", () => {
  it("cancel (user_rejected) = ZERO state write: no onAdd, no toast, no chat lane", async () => {
    asWorldApp();
    shareContactsSpy.mockResolvedValue(CANCELLED);
    const onAdd = vi.fn();
    render(<InviteCirclePicker onAdd={onAdd} />);
    fireEvent.click(await screen.findByTestId("invite-picker-open"));
    await waitFor(() => expect(shareContactsSpy).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.queryByTestId("top-toast")).toBeNull();
    expect(screen.queryByTestId("invite-chat-send")).toBeNull();
    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("cancel is NOT failure: a real error_code still gets its honest toast", async () => {
    asWorldApp();
    shareContactsSpy.mockResolvedValue({
      executedWith: "minikit",
      data: { status: "error", error_code: "generic_error" },
    });
    const onAdd = vi.fn();
    render(<InviteCirclePicker onAdd={onAdd} />);
    fireEvent.click(await screen.findByTestId("invite-picker-open"));
    expect(await screen.findByTestId("top-toast")).toHaveTextContent(
      "Couldn\u2019t open the World App friend picker",
    );
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("rapid double-tap: only the NEWEST sheet answer writes; the stale answer is dropped", async () => {
    asWorldApp();
    const d1 = deferred();
    const d2 = deferred();
    shareContactsSpy.mockReturnValueOnce(d1.promise).mockReturnValueOnce(d2.promise);
    const onAdd = vi.fn(() => 1);
    render(<InviteCirclePicker onAdd={onAdd} />);
    const open = await screen.findByTestId("invite-picker-open");
    // Both taps land inside one act() — the pre-race window where the busy
    // re-render has not flushed yet. The generation guard is what fences this.
    await act(async () => {
      fireEvent.click(open);
      fireEvent.click(open);
    });
    expect(shareContactsSpy).toHaveBeenCalledTimes(2);

    // Newer sheet answers first with ADA.
    await act(async () => {
      d2.resolve(pickedPayload("ada", ADA));
    });
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    expect(onAdd).toHaveBeenLastCalledWith([
      { username: "ada", walletAddress: ADA },
    ]);

    // Stale first sheet answers AFTER it lost the surface — must write NOTHING.
    await act(async () => {
      d1.resolve(pickedPayload("walters", WALTERS));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).not.toHaveBeenCalledWith([
      { username: "walters", walletAddress: WALTERS },
    ]);
    expect(screen.getByTestId("invite-chat-send")).toBeInTheDocument();
    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("stale sheet CANCEL after a newer pick: cancel writes nothing, pick stands", async () => {
    asWorldApp();
    const d1 = deferred();
    const d2 = deferred();
    shareContactsSpy.mockReturnValueOnce(d1.promise).mockReturnValueOnce(d2.promise);
    const onAdd = vi.fn(() => 1);
    render(<InviteCirclePicker onAdd={onAdd} />);
    const open = await screen.findByTestId("invite-picker-open");
    await act(async () => {
      fireEvent.click(open);
      fireEvent.click(open);
    });
    await act(async () => {
      d2.resolve(pickedPayload("ada", ADA));
    });
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    await act(async () => {
      d1.resolve(CANCELLED);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("invite-chat-send")).toBeInTheDocument();
    expect(errSpy).not.toHaveBeenCalled();
  });
});

describe("m6b source law — the two guards live in the shipped code, not just in tests", () => {
  const norm = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8").replace(/\r\n/g, "\n");

  it("InviteCirclePicker gates render on the ONE probe === 'worldapp' and returns early on cancel", () => {
    const text = norm("src/components/InviteCirclePicker/index.tsx");
    expect(text).toMatch(/probeCapability\(\) === "worldapp"/);
    expect(text).toMatch(/if \(!inWA\) return null;/);
    expect(text).toMatch(/if \(outcome\.status === "cancelled"\) return;/);
    expect(text).toMatch(/if \(gen !== genRef\.current\) return;/);
  });

  it("worldInvite refuses all SDK work outside 'worldapp'", () => {
    const text = norm("src/lib/worldInvite.ts");
    expect(text).toMatch(/probeCapability\(\) !== "worldapp"/);
    expect(text).toMatch(/data\.error_code === "user_rejected"\) return \{ status: "cancelled" \}/);
  });
});
