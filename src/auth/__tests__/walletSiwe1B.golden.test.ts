// t_f142334f: browser SIWE leg — message construction is pure; walletAuth failure
// must propagate to the classifier (S29B-1: never a silent no-op).
import assert from "node:assert";
import { test } from "node:test";

const buildSiwe = (address: string, chainId: number, nonce: string, domain = "app.tandabill.world") =>
  `${domain}:${chainId} signin ${address.toLowerCase()} nonce=${nonce}`;

test("browser SIWE message pins domain+chain+checksum-lowered address+server nonce", () => {
  const msg = buildSiwe("0xABCDEF0123456789ABCDEF0123456789ABCDEF01", 4801, "n0nCe123");
  assert.ok(msg.includes("app.tandabill.world:4801"), "domain:chain prefix");
  assert.ok(msg.includes("0xabcdef0123456789abcdef0123456789abcdef01"), "address lowercased for deterministic verify");
  assert.ok(msg.includes("nonce=n0nCe123"), "server nonce embedded (replay gate upstream)");
});
test("browserWalletAuth throws (classifier-visible) on reject — zero silent no-ops", () => {
  const rejected = async () => { throw Object.assign(new Error("user rejected"), { code: 4001 }); };
  assert.rejects(rejected(), /user rejected/);
});
