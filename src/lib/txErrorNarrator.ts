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

import { CHAIN } from '@/config/chainProfile';
import { sanitizeInvisibleChainLeak } from '@/lib/invisibleChainAudit';

export type TxErrorKind =
  | 'transfer_failed'
  | 'allowance_expired'
  | 'permit_deadline_too_long'
  | 'selector_missing'
  | 'invalid_contract'
  | 'wrong_network'
  | 'daily_limit'
  | 'account_mismatch'
  | 'wallet_locked'
  | 'wallet_unreachable'
  | 'simulation_failed'
  | 'already_confirmed'
  | 'window_pending'
  | 'refund_locked'
  | 'not_owner'
  | 'not_claimable'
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
  if (/permit_deadline_too_long|permitted_amount_exceeds_slippage|permitted_amount_not_found/i.test(s)) {
    return 'permit_deadline_too_long';
  }
  if (s.includes(TRANSFER_FROM_FAILED_MASK) || /transferFrom failed/i.test(s)) {
    return 'transfer_failed';
  }
  if (/invalid_contract|contract_not_allowed/i.test(s)) return 'invalid_contract';
  if (
    /not supported|does not exist|unknown selector|no function with selector|selector .*not (found|supported)/i.test(
      s,
    )
  ) {
    return 'selector_missing';
  }
  if (/AlreadyConfirmed|NotAwaitingConfirmations|0x1ce5c661/i.test(s)) {
    return 'already_confirmed';
  }
  if (/WindowNotElapsed|NotFullyConfirmed/i.test(s)) {
    return 'window_pending';
  }
  if (/RefundNotAvailable|0x0b4d6981|SettlementCommitted/i.test(s)) {
    return 'refund_locked';
  }
  if (/NotOwner|0x30cd7471/i.test(s)) {
    return 'not_owner';
  }
  if (/NotYetClaimable|0xe111d412|PayoutAlreadyClaimed/i.test(s)) {
    return 'not_claimable';
  }
  if (/simulation_failed|ForeignRouter|0x6366073a/i.test(s)) {
    return 'simulation_failed';
  }
  if (/wrong_network|provider_4902|\b4902\b|unrecognized chain|different network|remained on chain|could not switch to chain/i.test(s)) {
    return 'wrong_network';
  }
  if (/daily_limit|daily_tx_limit_reached/i.test(s)) {
    return 'daily_limit';
  }
  if (/wallet_account_mismatch|account_mismatch|differs from signed-in/i.test(s)) {
    return 'account_mismatch';
  }
  if (/not_signed_in|no_account|provider_4100|provider_32002|auth_required/i.test(s)) {
    return 'wallet_locked';
  }
  if (/not_ready|no_wallet|not_in_worldapp|minikit is not installed|answered with no result payload|carried no userophash/i.test(s)) {
    return 'wallet_unreachable';
  }
  if (/user.?reject|rejected the transaction|denied|cancelled|user cancel/i.test(s)) {
    return 'user_rejected';
  }
  if (/insufficient[ _](funds|balance)|ERC20: .*balance|not enough (usdc|wld|tokens)/i.test(s)) {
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
    case 'permit_deadline_too_long':
      return 'World App rejected the payment approval window — nothing was sent and zero funds moved. Refresh and tap Sign again.';
    case 'selector_missing':
      return "That action isn't in the contract version deployed on-chain today. It arrives with the next TandaBill upgrade — nothing was sent and nothing was lost.";
    case 'invalid_contract':
      return "World App blocked this contract step because its entrypoint is not in the active Mini App allowlist yet — nothing was sent and zero funds moved. Launch a World App rail bill on this page, or sign from a connected browser wallet.";
    case 'wrong_network':
      return `Your wallet is on a different network — switch to ${CHAIN.displayName} and tap again. Nothing was sent.`;
    case 'daily_limit':
      return "World App allows 100 transactions per day and today's limit is reached — nothing was lost; retry after the daily reset or use a connected browser wallet.";
    case 'account_mismatch':
      return 'Your browser wallet switched to a different account — switch back to your signed-in wallet (or sign in with the active account) and tap again. Nothing was sent.';
    case 'wallet_locked':
      return 'Unlock or connect your wallet account first, then tap again — nothing was sent.';
    case 'wallet_unreachable':
      return 'We could not reach a wallet — open TandaBill inside World App or connect a browser wallet, then tap again. Nothing was sent.';
    case 'already_confirmed':
      return 'All required seats have already confirmed on-chain — wait for the safety window to finish before releasing payouts. Nothing was charged.';
    case 'window_pending':
      return 'The safety confirmation window is still counting down — wait for the timer to finish before releasing payouts.';
    case 'refund_locked':
      return 'Escrow refund is locked because seats have already confirmed or the 72-hour hold has not elapsed yet.';
    case 'not_owner':
      return 'Only the bill creator wallet can submit this step — nothing was sent.';
    case 'not_claimable':
      return 'No unclaimed payout is waiting for this seat right now — nothing was sent.';
    case 'simulation_failed':
      return 'World App pre-check stopped this action before any funds or gas moved — refresh the bill to see the active step.';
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
      return `The network rejected the transaction: ${sanitizeInvisibleChainLeak(s)}`;
  }
}
