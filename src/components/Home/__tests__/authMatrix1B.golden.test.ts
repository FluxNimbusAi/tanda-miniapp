// t_f142334f + UX-TRUST re-pin (owner brief 12-03): the split-home fold.
// The auth matrix laws move from ModeGate (deleted: it WAS the second Home)
// to the ONE canonical Home surfaces. Spirit unchanged: a rendered sign-in
// affordance must DO something on tap in the environment it renders in, and
// no shipped page may resurrect the clipped wallet capsule.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

const read = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

const home = read("src/app/page.tsx");
const hero = read("src/components/Home/Hero.tsx");
const intent = read("src/lib/signInIntent.ts");

test("1B: the canonical Home hero mounts the intent sign-in lane", () => {
  assert.ok(hero.includes('import { signInAtIntent } from "@/lib/signInIntent"'), "hero rides the shared intent helper");
  assert.ok(hero.includes('signInAtIntent("/create")'), "signed-out primary CTA prompts clean sign-in at intent");
});

test("1B: signInAtIntent covers all three capability legs, never a dead button", () => {
  assert.ok(/cap === "worldapp"[\s\S]*walletAuth\(\{ redirectTo \}\)/.test(intent), "worldapp -> MiniKit walletAuth");
  assert.ok(/cap === "eip1193"[\s\S]*browserWalletAuth\(\{ redirectTo \}\)/.test(intent), "eip1193 -> browser SIWE");
  assert.ok(/buildWorldAppLaunch\(redirectTo\)/.test(intent), "plain -> universal WA launch carrying the intent");
});

test("1B: ONE Home route — /home and /guide are redirects, capsule never mounts", () => {
  assert.match(home, /<HomeHero signedIn=\{!!session\} liveBillHref=\{liveBillHref\} \/>/, "root IS the Home");
  assert.ok(!/<WalletConnect/.test(home) && !/import \{ WalletConnect \}/.test(home), "capsule never mounts on Home");
  assert.ok(!/ModeGate/.test(home.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")), "no dual gate survives");
  const legacy = read("src/app/(protected)/home/page.tsx");
  assert.match(legacy, /redirect\("\/"\)/, "/home folds into /");
  const guide = read("src/app/guide/page.tsx");
  assert.match(guide, /permanentRedirect\("\/#how-it-works"\)/, "/guide folds into the Home scroll");
  assert.ok(!guide.includes("Sepolia") && !guide.includes("sepolia"), "zero Sepolia HTML on the guide route");
});
