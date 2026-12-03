// 1A CI FALSIFIER (guru master plan, P0 2026-12-03 class law): a "use client"
// module must NEVER import an async SERVER COMPONENT and render it as JSX —
// that exact mount (ModeGate -> HomeProofBar) pinned the production
// signed-out Home to the loading shell. Plain async lib helpers are legal
// client calls; the violation is JSX-rendering a server-only component across
// the boundary. Static, deterministic, zero deps — catches the class pre-merge.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import assert from "node:assert";
import { test } from "node:test";

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (e === "node_modules" || e === ".next" || e === "__tests__") continue;
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else if (/\.(tsx)$/.test(e)) out.push(p);
  }
  return out;
}

const files: string[] = walk("src");
const src = (f: string): string => readFileSync(f, "utf8").replace(/\r\n/g, "\n");

test("clientBoundary: no 'use client' file JSX-renders an async server component (P0 2026-12-03 class)", () => {
  // async server COMPONENT = non-client .tsx with PascalCase async export that returns JSX
  const serverComponents = new Map<string, Set<string>>();
  for (const f of files) {
    const s = src(f);
    if (/^\s*["']use client["']/.test(s)) continue;
    const names = [...s.matchAll(/export\s+(?:const|async function|function)\s+([A-Z]\w*)[^\n]*[\s\S]{0,400}?return\s*\(/g)]
      .map((m: RegExpMatchArray) => m[1])
      .filter((n: string) => new RegExp("export\\s+(const\\s+" + n + "\\s*=\\s*async|async\\s+(?:function\\s+)?" + n + ")").test(s));
    if (names.length) serverComponents.set(f.replace(/\\/g, "/"), new Set(names));
  }
  const violations: string[] = [];
  for (const f of files) {
    const s = src(f);
    if (!/^\s*["']use client["']/.test(s)) continue;
    for (const [sf, names] of serverComponents) {
      const sfRel = sf.replace(/^src\//, "").replace(/(\/index)?\.tsx$/, "");
      const imported = new RegExp("from\\s+[\"']@/" + sfRel.replace(/\//g, "\\/") + "[\"']").test(s)
        || new RegExp("from\\s+[\"']\\./" + sfRel.replace(/^components\//, "") + "[\"']").test(s);
      if (!imported) continue;
      for (const n of names) {
        if (new RegExp("<" + n + "[\\s/>]").test(s)) {
          violations.push(`${relative(".", f)} renders async server component <${n}> from ${sf}`);
        }
      }
    }
  }
  assert.deepStrictEqual(violations, [], "client-boundary violations (P0 loading-shell class):\n" + violations.join("\n"));
});
