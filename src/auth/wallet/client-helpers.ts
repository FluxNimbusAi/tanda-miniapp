import crypto from 'crypto';

const PLACEHOLDER_HMAC_SECRETS = new Set([
  'some-secret',
  'changeme',
  'change-me',
  'replace-me',
]);

export function isPlaceholderHmacSecret(secret: string): boolean {
  return PLACEHOLDER_HMAC_SECRETS.has(secret.trim().toLowerCase());
}

/**
 * Generates an HMAC-SHA256 hash of the provided nonce using a secret key from the environment.
 * Enforces non-empty secret lazily at signing/verification time (never at module import),
 * and refuses known placeholder secrets when VERCEL_ENV === 'production'.
 * @param {Object} params - The parameters object.
 * @param {string} params.nonce - The nonce to be hashed.
 * @returns {string} The resulting HMAC hash in hexadecimal format.
 */
export const hashNonce = ({ nonce }: { nonce: string }) => {
  const secret = process.env.HMAC_SECRET_KEY;
  if (!secret || secret.trim().length === 0) {
    throw new Error('HMAC_SECRET_KEY is not configured');
  }
  if (
    (process.env.VERCEL_ENV === 'production' ||
      process.env.NODE_ENV === 'production') &&
    isPlaceholderHmacSecret(secret)
  ) {
    throw new Error('HMAC_SECRET_KEY placeholder rejected in production');
  }
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(nonce);
  return hmac.digest('hex');
};
