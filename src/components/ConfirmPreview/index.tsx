"use client";

/**
 * VISUAL-B (t_d3455bc6) — Phantom-class preview-before-sign panel.
 * Any MiniKit signature in the product lane passes through the sendAction
 * gate in TandaBill; this panel is the ONE surface that summarizes what the
 * user is about to sign. Night Ledger tokens (design/design.css is the
 * single source): surface-2 background, 3px neon-blue left border (.preview
 * class), money figures tabular-nums, blue = signal, pink = the confirm
 * action, max one accent per role. Cancel is deliberately de-emphasized
 * (dim text) so the default path is reading, not clicking.
 */

const VERBS: Record<string, string> = {
  fundEscrow: "Lock your share into the bill escrow",
  addExpense: "Record an expense on the bill",
  addSeat: "Add claimed participant seat to the bill roster",
  approve: "Allow the bill contract to move exactly this amount",
  initiateSettlement: "Open a settlement round for this bill",
  confirmSettlement: "Confirm the current settlement payout vector",
  executeSettlement: "Release payouts to every seat",
  claimSettlement: "Pull your share out of settled bill payouts",
  refundSettlement: "Refund the escrow back to the payer",
  refundExpired: "Refund the expired bill escrow back to each payer",
  rotateSeatWallet: "Move your seat to a new wallet",
};

const ZERO_OUTFLOW_NOTE: Record<string, string> = {
  addSeat: "Wallet spend: 0.00 · Registers claimed participant seat on-chain",
  initiateSettlement: "Wallet spend: 0.00 · Opens settlement round on existing escrow",
  confirmSettlement: "Wallet spend: 0.00 · Confirms payout split on existing escrow",
  executeSettlement: "Wallet spend: 0.00 · Releases escrowed funds to seats",
  claimSettlement: "Wallet spend: 0.00 · Pulls settled payout into your wallet",
  refundSettlement: "Wallet spend: 0.00 · Returns escrowed funds to payer",
  refundExpired: "Wallet spend: 0.00 · 72h self-rescue back to funders (0 penalty)",
  rotateSeatWallet: "Wallet spend: 0.00 · Updates your seat wallet address only",
};

const INFLOW_NOTE: Record<string, string> = {
  claimSettlement: "Incoming payout to your wallet · Wallet spend: 0.00",
  refundSettlement: "Incoming escrow refund · Wallet spend: 0.00",
  refundExpired: "Incoming 72h self-rescue refund · Wallet spend: 0.00",
};

export type IntentSummary = {
  fn: string;
  amount?: string; // human decimal figure in the bill's own units
  target: string; // shortened address
  /** UX-TRUST §3.5 follow: the sheet never says USDC on a WLD bill. */
  token?: string;
};

import { HoldToConfirmButton } from "@/components/HoldToConfirmButton";
import { assessPositiveFrictionCeremony } from "@/lib/scientificSplitEngine";

export const ConfirmPreview = ({
  summary,
  onConfirm,
  onCancel,
}: {
  summary: IntentSummary;
  onConfirm: () => void;
  onCancel: () => void;
}) => {
  const friction = assessPositiveFrictionCeremony({
    fn: summary.fn,
    amount: summary.amount,
    token: summary.token ?? "USDC",
  });
  const verb = (VERBS[summary.fn] ?? `Run ${summary.fn} on the bill`).replace(
    / USDC /g,
    summary.token ?? "USDC",
  );
  const zeroOutflow =
    summary.amount === undefined ? ZERO_OUTFLOW_NOTE[summary.fn] : INFLOW_NOTE[summary.fn];
  return (
    <section
      aria-labelledby="confirm-preview-heading"
      data-testid="confirm-preview"
      className="grid gap-3 rounded-[14px] border-l-[3px] border-l-[#56CCF2] bg-[#171a25] p-4 text-[#e8eaf2]"
      style={{
        border: "1px solid rgba(255,255,255,.06)",
        borderLeft: "3px solid #56CCF2",
      }}
    >
      <p
        id="confirm-preview-heading"
        className="text-xs font-bold uppercase tracking-wider opacity-70"
      >
        Review before signing
      </p>
      <p className="text-base font-semibold">{verb}</p>
      {summary.amount !== undefined && (
        <p
          className="text-lg font-extrabold text-sky-500"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {summary.amount} {summary.token ?? "USDC"}
        </p>
      )}
      {zeroOutflow && (
        <p
          data-testid="confirm-zero-outflow"
          className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-1 text-xs font-medium text-emerald-300"
        >
          {zeroOutflow}
        </p>
      )}
      <p className="break-all text-xs opacity-70">
        {`contract ${summary.target.slice(0, 10)}…${summary.target.slice(-6)}`}
      </p>
      {friction.requiresHold && (
        <p data-testid="confirm-friction-note" className="text-xs font-semibold text-amber-200">
          {friction.ceremonySummary}
        </p>
      )}
      <div className="flex flex-wrap items-start gap-3 pt-1">
        <HoldToConfirmButton
          data-testid="confirm-sign"
          data-cta
          label="Confirm & sign"
          holdLabel="Hold 1.2s · Confirm & sign ($0.00 fee)"
          requiresHold={friction.requiresHold}
          holdDurationMs={friction.holdDurationMs}
          protocolFeeDisplay={friction.protocolFeeDisplay}
          idempotencyKey={`confirm:${summary.fn}:${summary.amount ?? "0"}:${summary.token ?? "USDC"}:${summary.target}`}
          onConfirm={onConfirm}
          className="rounded-[14px] bg-rose-500 px-5 py-2.5 text-sm font-bold text-[#0a0b10]"
        />
        <button
          type="button"
          data-testid="cancel-sign"
          onClick={onCancel}
          className="rounded-[14px] px-4 py-2.5 text-sm font-semibold text-[#a7adc0]"
        >
          Cancel
        </button>
      </div>
    </section>
  );
};
