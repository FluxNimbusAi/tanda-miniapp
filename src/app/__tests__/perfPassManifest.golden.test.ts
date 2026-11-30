// PERF-PASS golden (brief dayshift_PERF-PASS_20261128_1115): the manifest hop
// must be warm. Two halves of the finding, both pinned:
//   1) the metadata exposes /manifest.webmanifest,
//   2) the render path emits a preload link for the same URL, so the browser
//      opens the connection at navigation instead of post-parse discovery.
// Golden extends, never replaces (qualityWave1 goldens remain green).
// Layout is read as source text, not runtime import: layout.tsx pulls in
// next-auth → next/server, which the vitest ESM resolver cannot load.
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";

const LAYOUT_SRC = readFileSync(
  fileURLToPath(new URL("../layout.tsx", import.meta.url)),
  "utf8",
);

const MANIFEST_URL = "/manifest.webmanifest";

describe("perf-pass - manifest is not a cold-discovery hop", () => {
  it("metadata declares the PWA manifest URL", () => {
    // Single-source law: metadata must reference the constant, and the literal
    // exists exactly once (the constant definition). Both halves pinned.
    expect(LAYOUT_SRC).toContain("manifest: MANIFEST_URL");
    // Single-source law is about CODE lines: the literal must exist exactly once
    // (the constant definition); comment prose mentioning the URL is not a source.
    const codeLines = LAYOUT_SRC.split("\n").filter((l) => !l.trimStart().startsWith("//"));
    expect((codeLines.join("\n").match(/\/manifest\.webmanifest/g) ?? []).length).toBe(1);
  });

  it("render path emits a preload link for the manifest URL", () => {
    const src = LAYOUT_SRC;
    expect(src).toContain('rel="preload"');
    expect(src).toContain(MANIFEST_URL);
    // as="fetch" + crossOrigin is what makes the manifest fetch warm, not
    // merely hinted — a preload without the right `as` double-fetches.
    expect(src).toContain('as="fetch"');
    expect(src).toContain('crossOrigin="anonymous"');
  });
});

// BATON3-DESIGN-PASS (t_69447ae2): icons are regenerated from the owner shield
// JPEG (OneDrive/Documents/Tanda/Logos/TandaBill.jpg, LANCZOS to declared sizes).
// Golden extends, never replaces. Pinned so a stale SVG-era icon fails CI.
import { createHash } from "crypto";
function sha256(data: Buffer) { return createHash("sha256").update(data).digest("hex"); }

describe("baton3-design-pass - icons derive from the owner shield", () => {
  it("icon-192.png matches the regenerated shield bytes", () => {
    expect(sha256(readFileSync(fileURLToPath(new URL("../../../public/icon-192.png", import.meta.url))))).toBe(
      "b3d447694f11d6f3c93abd6e7451486ea1270b4d16b1aa7b9a281b7045849d40",
    );
  });
  it("icon-512.png matches the regenerated shield bytes", () => {
    expect(sha256(readFileSync(fileURLToPath(new URL("../../../public/icon-512.png", import.meta.url))))).toBe(
      "cf4ea3d820bb80ac82826304f0011e42b8081b5cd4664c56b236aadcb0ce9c14",
    );
  });
});
