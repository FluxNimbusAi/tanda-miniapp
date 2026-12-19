// @vitest-environment jsdom
// BATON-C-8 (t_860e8e63) TOPBAR-BAND GOLDEN. The contract:
//   1. PageLayout's header ships ZERO light literals (bg-white/text-black are
//      exiled from the band) and carries the always-dark trio:
//      bg-transparent + text-foreground + topbar-clearance (the C-Polish
//      sweep found .topbar-clearance shipped in CSS with zero DOM consumers —
//      this component is its single wiring point for all 6 Page.Header routes).
//   2. globals.css carries the unlayered `header` belt (vendor-sourced
//      <header> fallback; unlayered beats every Tailwind utility, C-5 law).
//   3. Rendered: header element classList proves the trio; computed style
//      proves no white background leaks through on a rendered Page.Header.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { Page } from "@/components/PageLayout";

const repo = process.cwd();
const layoutSrc = readFileSync(
  resolve(repo, "src/components/PageLayout/index.tsx"),
  "utf8",
);
const css = readFileSync(resolve(repo, "src/app/globals.css"), "utf8");

describe("BATON-C-8 dark TopBar band [t_860e8e63]", () => {
  it("PageLayout header has zero light literals", () => {
    // Isolate the Header component body so BillsDashboard's prose comment
    // ("bg-white/text-black exiled") can never false-positive the census.
    const start = layoutSrc.indexOf("const Header");
    const end = layoutSrc.indexOf("const Main");
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    // Census applies to CODE: strip block comments first so explanatory
    // prose naming the exiled literals can never false-positive it.
    const headerBody = layoutSrc
      .slice(start, end)
      .replace(/\/\*[\s\S]*?\*\//g, "");
    expect(headerBody).not.toMatch(/bg-white/);
    expect(headerBody).not.toMatch(/text-black/);
    expect(headerBody).toMatch(/bg-transparent/);
    expect(headerBody).toMatch(/text-foreground/);
    expect(headerBody).toMatch(/topbar-clearance/);
  });

  it("globals.css carries the unlayered header belt", () => {
    const rule = css.match(
      /^header\s*\{[^}]*background-color:\s*transparent;[^}]*color:\s*var\(--foreground\);[^}]*\}/m,
    );
    expect(rule).not.toBeNull();
    // Belt must be UNLAYERED: inside any `@layer`, Tailwind utilities can
    // out-rank it in the cascade (C-5 law). Brace-match every @layer block
    // and prove the rule index lands outside all of them.
    const ruleIdx = rule!.index!;
    let layerMatch: RegExpExecArray | null;
    const layerRe = /@layer\s+\w+\s*\{/g;
    while ((layerMatch = layerRe.exec(css)) !== null) {
      let depth = 1;
      let i = layerMatch.index + layerMatch[0].length;
      while (i < css.length && depth > 0) {
        if (css[i] === "{") depth++;
        else if (css[i] === "}") depth--;
        i++;
      }
      const layerEnd = i;
      if (ruleIdx > layerMatch.index && ruleIdx < layerEnd) {
        expect.fail("header belt rule is inside an @layer block");
      }
    }
  });

  it("rendered Page.Header carries the dark trio (no bg-white leak)", () => {
    const style = document.createElement("style");
    // @import 'tailwindcss' is unresolvable in jsdom; inject the token+belt
    // layer exactly as globals-dark.test.tsx does.
    style.textContent = css.replace(/@import[^;]+;/g, "");
    document.head.appendChild(style);

    const { container } = render(
      <Page>
        <Page.Header className="p-0">Home</Page.Header>
        <Page.Main>content</Page.Main>
      </Page>,
    );
    const header = container.querySelector("header");
    expect(header).not.toBeNull();
    // twMerge must keep the trio AND the consumer p-0 (padding collision
    // resolves to the caller, per the TopBar-squeeze doctrine).
    expect(header!.className).toContain("bg-transparent");
    expect(header!.className).toContain("text-foreground");
    expect(header!.className).toContain("topbar-clearance");
    expect(header!.className).toContain("p-0");
    expect(header!.className).not.toMatch(/\bbg-white\b/);
    // Computed-style proof: the belt resolves transparent for background.
    // (jsdom leaves `color: var(--foreground)` unresolved for non-custom
    // props — the CSSOM rule assertion above is the color authority.)
    const bg = getComputedStyle(header!).backgroundColor;
    expect(["", "transparent", "rgba(0, 0, 0, 0)"]).toContain(bg);
  });

  it("all 5 Page.Header consumers still mount through the fixed component (U5-P0: /bills is a redirect, not a shell page)", () => {
    for (const f of [
      "src/app/page.tsx",
      "src/app/(protected)/bills/[id]/page.tsx",
      "src/app/(protected)/create/page.tsx",
      // U6-A (owner 2026-12-14): /proofs is now a 308 redirect page — no Page.Header to audit.
      "src/app/bill/[address]/page.tsx",
    ]) {
      const src = readFileSync(resolve(repo, f), "utf8");
      expect(src.includes("Page.Header") || src.includes("<AppTabShell")).toBe(true);
      // The band fix is literal-level: consumers must NOT re-add light bg.
      const headerLines = src
        .split("\n")
        .filter((l) => l.includes("Page.Header") || l.includes("AppTabShell"))
        .join("\n");
      expect(headerLines).not.toMatch(/bg-white|text-black/);
    }
  });
});
