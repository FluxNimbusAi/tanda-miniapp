// S29B-3-FIX (P0-4) — plain-English error narration for wallet/relayer failures.
// Doctrine: the user never sees a raw revert, and never sees NOTHING either.
// sendOps now carries the caught reason (the pre-fix version swallowed every
// throw into bare {ok:false}); this module is the ONE map from those strings
// to sentences, and raw strings it cannot explain are passed through verbatim
// so a named stage ('Stuck at relayer: …') never gets laundered into vagueness.
//
// ENGINE-103 A6: Permit2 masks its allowance pull failures as the PLAIN STRING
// "TRANSFER_FROM_FAILED" (no 4-byte selector, no custom error ABI), and V2
// L323-329 surfaces AllowanceExpired (selector 0xd81b2f2e) when the batch's
// leg-2 grant dies. Both mean one user sentence: the pull lane needs a fresh
// allowance — which is exactly what fundEscrowBatch now re-grants per send.

export type TxErrorKind =
  | 'transfer_failed'
  | 'allowance_expired'
  | 'selector_missing'
  | 'invalid_contract'
  | 'user_rejected'
  | 'stuck_relayer'
  | 'stuck_indexer'
  | 'insufficient_funds'
  | 'empty'
  | 'unknown';

/** Golden-pinned live selectors / masks this narrator must understand. */
export const TRANSFER_FROM_FAILED_MASK = 'TRANSFER_FROM_FAILED';
export const ALLOWANCE_EXPIRED_SELECTOR = '0xd81b2f2e';

/** Classify a raw error string into one narratable kind (pure, tested). */
export function classifyTxError(raw: string): TxErrorKind {
  const s = raw ?? '';
  // Stage-named lifecycle strings are already user-facing — pass them through.
  if (/^Stuck at relayer\b/.test(s)) return 'stuck_relayer';
  if (/^Stuck at indexer\b/.test(s)) return 'stuck_indexer';
  // Order matters: AllowanceExpired names the fix more precisely than the
  // generic transfer mask (a batch can carry both strings).
  if (
    s.includes(ALLOWANCE_EXPIRED_SELECTOR) ||
    /AllowanceExpired/i.test(s)
  ) {
    return 'allowance_expired';
  }
  if (s.includes(TRANSFER_FROM_FAILED_MASK) || /transferFrom failed/i.test(s)) {
    return 'transfer_failed';
  }
  if (/invalid_contract/i.test(s)) return 'invalid_contract';
  if (
    /not supported|does not exist|unknown selector|no function with selector|selector .*not (found|supported)/i.test(
      s,
    )
  ) {
    return 'selector_missing';
  }
  if (/user.?reject|rejected the transaction|denied|cancelled|user cancel/i.test(s)) {
    return 'user_rejected';
  }
  if (/insufficient (funds|balance)|ERC20: .*balance|not enough usdc/i.test(s)) {
    return 'insufficient_funds';
  }
  if (s.trim().length === 0) return 'empty';
  return 'unknown';
}

/** Human sentence for any wallet/relayer/indexer error string. */
export function narrateTxError(raw: string | undefined | null): string {
  const s = typeof raw === 'string' ? raw : '';
  switch (classifyTxError(s)) {
    case 'transfer_failed':
      return 'The bill could not pull your USDC — the payment allowance is missing or expired. Tap Fund again: the escrow batch grants a fresh allowance in the same signature.';
    case 'allowance_expired':
      return "The time-limited grant letting this bill move your USDC expired before the money leg ran. Send Fund again — the batch sets a new grant and pulls in one go.";
    case 'selector_missing':
      return "That action isn't in the contract version deployed on-chain today. It arrives with the next TandaBill upgrade — nothing was sent and nothing was lost.";
    case 'invalid_contract':
      return "World App only signs to TandaBill's registered contracts (factory + token). Update the World App or reopen this page inside it — nothing was sent.";
    case 'user_rejected':
      return 'You dismissed the sign sheet — nothing was sent.';
    case 'stuck_relayer':
    case 'stuck_indexer':
      // Already named by the golden-path lifecycle: honest passthrough.
      return s;
    case 'insufficient_funds':
      return 'Your wallet does not hold enough USDC for that amount.';
    case 'empty':
      return 'The wallet returned no error and no receipt — nothing was confirmed on-chain. Try again, then check the bill status.';
    case 'unknown':
    default:
      return `The network rejected the transaction: ${s.trim().slice(0, 140)}`;
  }
}
