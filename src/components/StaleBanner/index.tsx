// PHASE 1C (thread 52402): the fail-closed freshness surface. Consumes the
// trust envelope ({chainId, blockNumber, indexedAt}) a payload carries and
// says, honestly, that the live chain plane is degraded — money actions are
// disabled while this banner is up. Presentational + dependency-pure (no
// hooks, no fetch) so it renderToString-goldens like NudgeCountdown.
const TEXT: Record<'stale' | 'degraded', string> = {
  stale: 'Live data is stale — showing the last verified chain read. Refresh before you act.',
  degraded: 'Chain plane unavailable — this bill state could not be verified right now. Nothing is safe to sign.',
};

export const StaleBanner = ({
  kind,
  indexedAt,
}: {
  kind: 'stale' | 'degraded';
  indexedAt?: string | null;
}) => (
  <p
    role="status"
    data-testid="stale-banner"
    data-kind={kind}
    className="rounded-xl border border-amber-600/60 bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-300"
  >
    {TEXT[kind]}
    {kind === 'stale' && indexedAt
      ? ` (as of ${indexedAt.slice(11, 16)} UTC)`
      : ''}
  </p>
);
