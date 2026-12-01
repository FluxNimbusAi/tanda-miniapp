// C-13 (t_5bad92b7) golden: the "Open in World App" fallback button mounts
// ONLY outside World App. The vendored predicate is MiniKit.isInWorldApp()
// === Boolean(window.WorldApp), so flipping that global drives both arms.
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";

const LINK_CLASS = "mt-3 w-full rounded-xl px-4 py-2 text-sm font-semibold";

// C-17 (t_c16e6a05): the old golden only asserted className CONTAINS
// "min-h-[44px]" — false green: min-height is a no-op on a display:inline
// box, and the shipped WalletConnect call site rendered 175x35 while passing
// that "green" test. The box law is now structural: the component itself must
// carry a block-level display utility (inline-flex here) PLUS the 44px floor,
// regardless of the caller's className. Rendered-pixel proof lives in the CDP
// sweep (computed rect h>=44 on /home + /bills @360/390).
const BLOCK_DISPLAY = /(?:^|\s)(?:inline-flex|inline-block|flex|grid|block)(?:\s|$)/;

afterEach(() => {
  cleanup();
  delete (window as { WorldApp?: unknown }).WorldApp;
});

describe("OpenInWorldApp (C-13)", () => {
  it("outside WA: renders universal href with the 44px target", async () => {
    render(
      <OpenInWorldApp path="/create" testId="c13-probe" className={LINK_CLASS} />,
    );
    const a = await screen.findByTestId("c13-probe");
    expect(a).toHaveAttribute(
      "href",
      "https://world.org/mini-app?app_id=app_d3f03e8bce15b7c4580069bf4ea882c2&path=%2Fcreate",
    );
    const classes = ` ${a.className} `;
    expect(classes).toMatch(/(?:^|\s)min-h-\[44px\](?:\s|$)/);
    // min-height is only computed on a block-level box — display:inline fails silently
    expect(classes).toMatch(BLOCK_DISPLAY);
    expect(a.textContent).toContain("Open in World App");
  });

  it("C-17: floor is component-owned — empty caller className still yields box + min-h", async () => {
    render(<OpenInWorldApp path="/home" testId="c17-probe" className="" />);
    const a = await screen.findByTestId("c17-probe");
    const classes = ` ${a.className} `;
    expect(classes).toMatch(BLOCK_DISPLAY);
    expect(classes).toMatch(/(?:^|\s)min-h-\[44px\](?:\s|$)/);
  });

  it("inside WA (window.WorldApp set): renders nothing — no useless launch link", async () => {
    (window as { WorldApp?: unknown }).WorldApp = {};
    render(
      <OpenInWorldApp path="/create" testId="c13-probe" className={LINK_CLASS} />,
    );
    // one macrotask flush => the mount effect has run with WorldApp set
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByTestId("c13-probe")).toBeNull();
  });
});
