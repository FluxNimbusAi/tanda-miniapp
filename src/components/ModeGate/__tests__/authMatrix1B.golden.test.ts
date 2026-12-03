// t_f142334f: the signed-out browser lane MUST mount the auth matrix button
// (owner P0 2026-12-03: "logged-out Home still has zero Log in button").
import { readFileSync } from "node:fs";
import assert from "node:assert";
import { test } from "node:test";

const src = readFileSync("src/components/ModeGate/index.tsx", "utf8").replace(/\r\n/g, "\n");
const btn = readFileSync("src/components/AuthButton/index.tsx", "utf8").replace(/\r\n/g, "\n");

test("1B: ModeGate mounts AuthButton on the browser lane", () => {
  assert.ok(src.includes('import { AuthButton }'), "ModeGate imports the matrix button");
  assert.ok(src.includes("<AuthButton />"), "and renders it (hero lane, clear of World App top-right)");
});
test("1B: AuthButton covers all three capability legs, never a dead button", () => {
  assert.ok(/data-testid="auth-plain"/.test(btn) && /Open in World App/.test(btn.replace(/\s+/g, " ")), "plain -> Open in World App primary");
  assert.ok(/Sign in with World App/.test(btn) && /Connect wallet/i.test(btn), "worldapp + wallet labels");
  assert.ok(/auth-probing/.test(btn), "sync-guarded probe renders inert first, no wrong-button race");
});
