const GENERIC_RPC_ERR =
  "World Chain RPC temporarily unavailable — retry in a moment";

export function sanitizeRpcError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const msg = raw.trim();
  if (!msg) return GENERIC_RPC_ERR;
  if (
    /https?:\/\/|alchemy|drpc|thirdweb|HTTP request failed|Request body:|Version:\s*viem|\n/i.test(
      msg,
    )
  ) {
    return GENERIC_RPC_ERR;
  }
  const clean = msg.replace(/\s+/g, " ");
  return clean.length > 160 ? `${clean.slice(0, 157)}...` : clean;
}
