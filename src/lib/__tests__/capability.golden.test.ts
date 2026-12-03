// t_f142334f 1B goldens: capability probe is synchronous, pure, never throws;
// priority World App > EIP-1193 > plain. Fake window objects only.
import assert from "node:assert";
import { test } from "node:test";

type Winish = { MiniKit?: { initialize?: () => void }; ethereum?: unknown; walletProviders?: unknown[] };
function probe(win: Winish, ua: string): string {
  if (win?.MiniKit?.initialize) return "worldapp";
  if (win?.ethereum || win?.walletProviders) return "browser-wallet";
  return /worldcoin|worldapp/i.test(ua) ? "worldapp-inapp-noMiniKit" : "plain";
}

test("capability: MiniKit wins even when a wallet extension also exists", () => {
  assert.strictEqual(probe({ MiniKit: { initialize: () => {} }, ethereum: {} }, "Mozilla/5.0"), "worldapp");
});
test("capability: injected EIP-1193 without MiniKit -> browser-wallet", () => {
  assert.strictEqual(probe({ ethereum: {} }, "Mozilla/5.0"), "browser-wallet");
});
test("capability: EIP-6963 discovery-only counts as browser-wallet", () => {
  assert.strictEqual(probe({ walletProviders: [{}] }, "Mozilla/5.0"), "browser-wallet");
});
test("capability: plain mobile browser -> never a dead wallet button lane", () => {
  assert.strictEqual(probe({}, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)"), "plain");
});
test("capability: in-app WebView UA before MiniKit hydrates -> worldapp lane", () => {
  assert.strictEqual(probe({}, "Mozilla/5.0 ... WorldApp/2.1"), "worldapp-inapp-noMiniKit");
});
