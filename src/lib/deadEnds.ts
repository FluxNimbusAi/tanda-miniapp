import { CHAIN } from "@/config/chainProfile";

// S29B-4 (t_64696f38) ZERO DEAD-END STATES — pure, isomorphic, zero React.
// Every terminal failure of MiniKit.sendTransaction (and of the raw EIP-1193
// provider on the browser-fallback lane) maps to ONE honest line the UI can
// print: what happened, where the money is, and the exact next action.
// Doctrine: a user cancel is a DECISION, not an app failure — collapsing it
// into "could not reach your wallet" (the old shape) made a working app read
// as broken and trapped the user on a dead-end screen (audit rank 11).
//
// Code vocabulary read from the installed SDK, never from memory:
// node_modules/@worldcoin/minikit-js@2.0.3 build/chunk-AH3WTRZY.js
// (SendTransactionErrorCodes2 enum + `throw new SendTransactionError(code)`)
// and build/types-B3FhypWE.d.ts (SendTransactionV2Result.userOpHash).

export type OpsFailReason =
  | "user_reject"
  | "insufficient_balance"
  | "wrong_network"
  | "daily_limit"
  | "contract_not_allowed"
  | "simulation_failed"
  | "not_ready"
  | "not_signed_in"
  | "failed";

export type DeadEndCopy = { headline: string; nextAction: string };

/** The 13 codes MiniKit 2.0.3 can surface for send-transaction errors. */
export const SEND_TRANSACTION_CODES: ReadonlySet<string> = new Set([
  "invalid_operation",
  "user_rejected",
  "input_error",
  "simulation_failed",
  "transaction_failed",
  "generic_error",
  "disallowed_operation",
  "validation_error",
  "invalid_contract",
  "malicious_operation",
  "daily_tx_limit_reached",
  "permitted_amount_exceeds_slippage",
  "permitted_amount_not_found",
]);

/** Map one SDK error code onto the UI reason taxonomy (golden-pinned). */
export function reasonFromCode(code: string): OpsFailReason {
  switch (code) {
    case "user_rejected":
      return "user_reject";
    case "daily_tx_limit_reached":
      return "daily_limit";
    case "invalid_contract":
      return "contract_not_allowed";
    case "simulation_failed":
    case "permitted_amount_exceeds_slippage":
    case "permitted_amount_not_found":
      return "simulation_failed";
    default:
      return "failed";
  }
}

/**
 * Plain-English copy, honest money state, always a next action. No panic
 * register (repo resilience-trio law), and 'beta/demo/trial' untouched.
 */
export const DEAD_END_COPY: Record<OpsFailReason, DeadEndCopy> = {
  user_reject: {
    headline: "You cancelled in World App — nothing was sent.",
    nextAction: "Take your time; tap the same action again whenever you're ready.",
  },
  insufficient_balance: {
    headline: "Not enough USDC in the connected wallet.",
    nextAction:
      `Add USDC on ${CHAIN.displayName} to this wallet, then tap again — nothing was sent.`,
  },
  wrong_network: {
    headline: "Your wallet is on a different network.",
    nextAction:
      `Switch it to ${CHAIN.shortLabel} and retry — nothing was sent.`,
  },
  daily_limit: {
    headline: "World App allows 100 transactions per day — today's are used up.",
    nextAction: "Nothing was lost. The bill waits for you until the daily reset.",
  },
  contract_not_allowed: {
    headline: "World App blocked this contract — it isn't allowlisted for the app yet.",
    nextAction:
      "Nothing was sent. If a deploy just landed, give the portal allowlist a moment to sync, then retry.",
  },
  simulation_failed: {
    headline: "World simulated this transaction and it would fail.",
    nextAction:
      "Nothing was charged. Refresh the bill and check the amount and the seats, then try again.",
  },
  not_ready: {
    headline: "We could not reach your wallet.",
    nextAction:
      "Open TandaBill inside the World App, or connect a browser wallet, then tap again. Your invite link still works.",
  },
  not_signed_in: {
    headline: "Sign in to split — nothing was sent.",
    nextAction:
      "Connect your World App wallet, then tap the same action again. Nothing was sent, nothing can be charged.",
  },
  failed: {
    headline: "The transaction didn't go through.",
    nextAction: "Nothing was confirmed. Check the bill state below, then try once more.",
  },
};

export type ClassifiedOpsError = DeadEndCopy & {
  reason: OpsFailReason;
  /** SDK error code, provider code string, or '' when unclassified. */
  code: string;
  /** First 140 chars of the raw message — console/debug only, never the UI. */
  detail: string;
};

/**
 * Turn ANY throw from a write path into { reason, headline, nextAction }.
 * Recognises three families:
 *  1. MiniKit SendTransactionError (name + code from the 13-code enum)
 *  2. EIP-1193 provider errors (4001 reject, 4902 unknown chain) and
 *     provider messages for insufficient funds / wrong network
 *  3. MiniKit-absent / fallback-required shapes (outside World App entirely)
 */
export function classifySendOpsError(err: unknown): ClassifiedOpsError {
  const e = err as {
    name?: string;
    code?: string | number;
    message?: string;
  } | null;
  const msg = String(e?.message ?? err ?? "");
  let reason: OpsFailReason = "failed";
  let code = "";

  const rawCode = e?.code;
  const codeStr = rawCode === undefined || rawCode === null ? "" : String(rawCode);
  if (e?.name === "SendTransactionError" || SEND_TRANSACTION_CODES.has(codeStr)) {
    code = codeStr;
    reason = reasonFromCode(codeStr);
  } else if (codeStr === "4001" || /\b4001\b/.test(msg)) {
    code = "provider_4001";
    reason = "user_reject";
  } else if (codeStr === "4902" || /unrecognized chain|chain id|wrong network|switch network/i.test(msg)) {
    code = "provider_4902";
    reason = "wrong_network";
  } else if (e?.name === "FallbackRequiredError" || e?.name === "CommandUnavailableError" || /minikit is not|not installed|no bridge|command ?unavailable/i.test(msg)) {
    code = "not_in_worldapp";
    reason = "not_ready";
  } else if (codeStr === "4100" || codeStr === "32002" || codeStr === "-32002" ||
    /\b4100\b|not authenticated|authentication required|connector is not initialized|user is not authorized/i.test(msg)) {
    code =
      codeStr === "32002" || codeStr === "-32002"
        ? "provider_32002"
        : codeStr === "4100"
          ? "provider_4100"
          : "auth_required";
    reason = "not_signed_in";
  } else if (/insufficient (funds|balance)|balance is too low|gas.*(insufficient|low)/i.test(msg)) {
    code = "insufficient";
    reason = "insufficient_balance";
  } else {
    code = codeStr;
    reason = "failed";
  }

  return {
    reason,
    code,
    detail: msg.slice(0, 140),
    ...DEAD_END_COPY[reason],
  };
}

/** One-line status string for the UI: headline + next action. */
export function deadEndLine(reason: OpsFailReason, label?: string): string {
  const c = DEAD_END_COPY[reason];
  return `${label ? label + ": " : ""}${c.headline} ${c.nextAction}`;
}
