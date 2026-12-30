// U4 defect fix (Gate-B A · Harley verdict 2026-12-13, lane of card t_ccafaf9a):
// owner-ratified benchmark handles resolve locally. The World usernames
// service holds no record for them (verified live 404 on 2026-12-13 for both
// "vitalik.eth" and "vitalik"), so a typed benchmark handle must not 400 at
// the route's normalizeHandle gate nor 404 at the service lookup.
// Single source of truth: lowercase handle -> lowercase address.
export const BENCHMARK_HANDLE_MAP: Readonly<Record<string, string>> = {
  "vitalik.eth": "0xd8da6bf26964af9d7eed9e03e53415d37aa96045",
};

/**
 * Fallback World Safe AA mappings used ONLY when the live World username
 * service returns 404 or is unreachable, so preset handles like @samaltman
 * stay reliable in offline/edge runs while upstream test mocks win first.
 */
export const FALLBACK_KNOWN_WORLD_HANDLES: Readonly<Record<string, string>> = {
  samaltman: "0x7ea61cafc89b90b70d99380153037ce21b8fb20c",
};

export function resolveBenchmarkHandle(
  raw: string,
): { lower: string; handle: string; token: string } | null {
  const handle = raw.trim().replace(/^@+/, "").toLowerCase();
  const lower = BENCHMARK_HANDLE_MAP[handle];
  if (!lower) return null;
  return { lower, handle, token: handle.endsWith(".eth") ? handle : `@${handle}` };
}

export function resolveFallbackWorldHandle(
  raw: string,
): { lower: string; handle: string; token: string } | null {
  const handle = raw.trim().replace(/^@+/, "").toLowerCase();
  const lower = FALLBACK_KNOWN_WORLD_HANDLES[handle];
  if (!lower) return null;
  return { lower, handle, token: handle.endsWith(".eth") ? handle : `@${handle}` };
}
