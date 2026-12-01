// C-13 (t_5bad92b7) golden: the "Open in World App" fallback button mounts
// ONLY outside World App. The vendored predicate is MiniKit.isInWorldApp()
// === Boolean(window.WorldApp), so flipping that global drives both arms.
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";

const LINK_CLASS = "min-h-[44px]";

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
    expect(a.className).toContain("min-h-[44px]");
    expect(a.textContent).toContain("Open in World App");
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
