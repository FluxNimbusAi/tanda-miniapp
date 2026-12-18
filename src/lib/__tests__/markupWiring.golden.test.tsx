// @vitest-environment jsdom
// KZ MARKUP-WIRING golden (Harley cert card t_9d121336 FAIL legs): structural
// assertions for the #531 markup gaps: 64px header token wired into PageLayout,
// vendor layer shipping rules instead of an empty statement, badge SVG at 380x88
// on the shipped badge route, and the postcss vendor wrap emitting a non-empty
// layer on a fixture with non-font ui-kit rules.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import postcss from "postcss";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const stripRemoteUiKitFonts = require("../../../scripts/postcss-strip-ui-kit-fonts.cjs");
const repo = process.cwd();

describe("markup wiring golden (t_9d121336)", () => {
  it("PageLayout header carries the 64px min-height token", () => {
    const src = readFileSync(resolve(repo, "src/components/PageLayout/index.tsx"), "utf8");
    expect(src).toContain("min-h-[64px]");
  });

  it("globals.css vendor layer ships rule blocks, not an empty statement", () => {
    const css = readFileSync(resolve(repo, "src/app/globals.css"), "utf8");
    expect(/@layer vendor\s*\{[^}]/.test(css)).toBe(true);
  });

  it("badge route serves the 380x88 shield SVG", async () => {
    const { GET } = await import("@/app/api/badge/[wallet]/route");
    const req = new NextRequest("http://localhost/api/badge/0x0000000000000000000000000000000000000000");
    const res = await GET(req, {
      params: Promise.resolve({ wallet: "0x0000000000000000000000000000000000000000" }),
    });
    const body = await res.text();
    expect(body).toContain("380");
    expect(/viewBox="0 0 380 88"/.test(body)).toBe(true);
  });

  it("postcss vendor wrap emits a non-empty layer on non-font ui-kit rules", () => {
    const fixture = ".ui-kit-card { border: 1px solid #1F2636; }";
    const result = postcss([stripRemoteUiKitFonts]).process(fixture, {
      from: "node_modules/mini-apps-ui-kit-react/styles.css",
    });
    expect(/@layer vendor\s*\{[^}]/.test(result.css)).toBe(true);
  });
});