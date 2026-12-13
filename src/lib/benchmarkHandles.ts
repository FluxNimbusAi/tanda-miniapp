// U4 defect fix (Gate-B A · Harley verdict 2026-12-13, lane of card t_ccafaf9a):
// owner-ratified benchmark handles resolve locally. The World usernames
// service holds no record for them (verified live 404 on 2026-12-13 for both
// "vitalik.eth" and "vitalik"), so a typed benchmark handle must not 400 at
// the route's normalizeHandle gate nor 404 at the service lookup.
// Single source of truth: lowercase handle -> lowercase address.
export const BENCHMARK_HANDLE_MAP: Readonly<Record<string, string>> = {
  "vitalik.eth": "0xd8da6bf26964af9d7eed9e03e53415d37a096045",
};

export function resolveBenchmarkHandle(
  raw: string,
): { lower: string; handle: string; token: string } | null {
  const handle = raw.trim().replace(/^@+/, "").toLowerCase();
  const lower = BENCHMARK_HANDLE_MAP[handle];
  if (!lower) return null;
  return { lower, handle, token: `@${handle}` };
}
