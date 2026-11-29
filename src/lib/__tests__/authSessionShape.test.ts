import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// S-29-B rank-1 regression guard (audit 45bd6c4b…, 2026-11-29):
// 366 green vitest tests missed a 1-line auth defect because NextAuth's
// jwt/session callbacks are never exercised by isolated mocks. The session
// callback read token.address while the jwt callback writes token.walletAddress
// -> session.user.walletAddress was undefined for EVERY user, hiding verify,
// confirm, owner console and claim surfaces in production.
// This guard pins the callback's token-key contract at source level — the
// cheapest thing that could possibly catch this class without a live browser.
describe('NextAuth session callback token contract', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'src', 'auth', 'index.ts'), 'utf8');

  it('writes and reads the SAME token key for the wallet address', () => {
    const jwtWrites = /token\.walletAddress\s*=/u.test(src);
    const sessionReads = /session\.user\.walletAddress\s*=\s*token\.walletAddress\b/u.test(src);
    const readsTheDeadKey = /token\.address\b/u.test(src);
    expect(jwtWrites).toBe(true);
    expect(sessionReads).toBe(true);
    expect(readsTheDeadKey).toBe(false);
  });

  it('keeps userId, username and profilePictureUrl key-symmetric', () => {
    for (const key of ['userId', 'username', 'profilePictureUrl'] as const) {
      expect(src).toContain(`token.${key}`);
      expect(src).toContain(`= token.${key}`);
    }
  });
});
