// t_7412b5e0 Kaizen N4 — the ONLY eslint-disable site in src/ must be a
// falsifiable golden, not an unsuppressed escape hatch. Law: no blanket
// react-hooks/exhaustive-deps suppression may exist in component source;
// intentional effect-scope decisions are pinned here as executable truth.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(
  resolve(process.cwd(), "src/components/TandaBill/index.tsx"),
  "utf8",
).replace(/\r\n/g, "\n"); // CRLF-safe for Windows worktrees

describe("kaizen N4: single pinned effect-scope site [t_7412b5e0]", () => {
  it("terminal-handler effect carries the full justification comment (not just a disable)", () => {
    const m = src.match(
      /Intentional: refresh\(\) is re-created per render[\s\S]{0,300}?eslint-disable-next-line react-hooks\/exhaustive-deps\s*\n\s*\}, \[lifecycle\.snapshot\]\);/,
    );
    expect(m).not.toBeNull();
  });
  it("gate test: no other eslint-disable survives in component source", () => {
    const disables = [...src.matchAll(/eslint-disable/g)];
    expect(disables.length).toBe(1);
  });
  it("the guarded effect fires off the snapshot (the trigger), handled-once via seq gate", () => {
    expect(src).toMatch(/handledSeqRef\.current = s\.seq/);
    expect(src).toMatch(/s\.seq <= handledSeqRef\.current/);
  });
});
