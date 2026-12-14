import { getAddress, toFunctionSelector, type Address } from "viem";
import { PERMIT2 } from "@/config/router2a";
import { classifySendOpsError } from "@/lib/deadEnds";
import {
  readPreferredSessionWallet,
  rememberPreferredRdns,
  resolveBrowserProvider,
} from "@/lib/preferredWallet";
import {
  ensureTargetChain,
  TARGET_CHAIN,
  toHexChainId,
  type Eip1193Provider,
} from "@/lib/wallet";
import type { OpsResult, WriteOp } from "@/lib/world/hooks";

const HEX64 = /^0x[0-9a-fA-F]{64}$/;
const BALANCE_OF_SELECTOR = toFunctionSelector("balanceOf(address)");
const ERC20_APPROVE_SELECTOR = toFunctionSelector("approve(address,uint256)");
const FUND_FROM_SELECTOR = toFunctionSelector("fundFrom(address,address,uint256)");
const FUND_ESCROW_PERMIT2_SELECTOR = toFunctionSelector("fundEscrowFromPermit2(uint256)");
const PERMIT2_APPROVE_SELECTOR = toFunctionSelector(
  "approve(address,address,uint160,uint48)",
);
const PERMIT2_ALLOWANCE_SELECTOR = toFunctionSelector(
  "allowance(address,address,address)",
);

const DEFAULT_RECEIPT_POLLS = 30;
const DEFAULT_CALLS_POLLS = 20;
const DEFAULT_POLL_INTERVAL_MS = 1500;

export type BrowserSendOpts = {
  pollIntervalMs?: number;
  maxReceiptPolls?: number;
  maxCallsPolls?: number;
  expectedFrom?: Address | string | null;
};

export type BrowserTxStepDetail =
  | {
      active: true;
      step: number;
      total: number;
      phase: "batch" | "signing" | "confirming";
      walletName: string;
      label: string;
    }
  | { active: false };

function emitBrowserTxStep(detail: BrowserTxStepDetail): void {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
  try {
    window.dispatchEvent(new CustomEvent("tanda:browser-tx-step", { detail }));
  } catch {
    /* fail-soft telemetry event */
  }
}

function describeOpLeg(op: WriteOp): string {
  if (decodePermit2ZeroClearTarget(op)) return "Clear residual Permit2 slot";
  const data = op.data.toLowerCase();
  if (data.startsWith(ERC20_APPROVE_SELECTOR.toLowerCase())) {
    return "Approve exact token cap";
  }
  if (data.startsWith(PERMIT2_APPROVE_SELECTOR.toLowerCase())) {
    return "Arm time-boxed Permit2 window";
  }
  if (
    data.startsWith(FUND_FROM_SELECTOR.toLowerCase()) ||
    data.includes(FUND_ESCROW_PERMIT2_SELECTOR.slice(2).toLowerCase())
  ) {
    return "Deposit share into bill escrow";
  }
  return "Sign on-chain bill action";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorCodeOf(err: unknown): number | string | undefined {
  const e = err as { code?: unknown; data?: { code?: unknown } } | null;
  const raw = e?.code ?? e?.data?.code;
  if (typeof raw === "number" || typeof raw === "string") return raw;
  return undefined;
}

function errorMessageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null) {
    const e = err as { shortMessage?: unknown; message?: unknown };
    if (typeof e.shortMessage === "string" && e.shortMessage) return e.shortMessage;
    if (typeof e.message === "string" && e.message) return e.message;
  }
  return String(err ?? "");
}

function isUnsupportedRpcMethodError(err: unknown): boolean {
  const code = errorCodeOf(err);
  const msg = errorMessageOf(err);
  if (code === 4001) return false;
  if (code === -32601 || code === 4200) return true;
  return /method not found|does not exist|not supported|unsupported method|wallet_sendCalls|wallet_getCallsStatus/i.test(
    msg,
  );
}

function isContractRevertError(err: unknown): boolean {
  const code = errorCodeOf(err);
  const msg = errorMessageOf(err);
  const e = err as { data?: unknown } | null;
  const dataHex =
    typeof e?.data === "string"
      ? e.data
      : typeof (e?.data as { data?: unknown } | undefined)?.data === "string"
        ? String((e?.data as { data?: unknown }).data)
        : "";
  if (code === 3) return true;
  if (/^0x[0-9a-fA-F]{8,}$/.test(dataHex)) return true;
  return /execution reverted|reverted|AllowanceExpired|TRANSFER_FROM_FAILED|NotOwner|AlreadyConfirmed|WindowNotElapsed|NotFullyConfirmed|RefundNotAvailable|NotYetClaimable|PayoutAlreadyClaimed|ForeignRouter|NotVerifiedClone|DepositsPaused|RoutedFundingExpired|DuplicateSeat|EscrowEmpty|ZeroFuseRejected|ExactAmountMismatch|TtlTooLong|InfiniteApprovalBanned/i.test(
    msg,
  );
}

function wordAddress(wordHex: string): Address | null {
  if (!/^[0-9a-fA-F]{64}$/.test(wordHex)) return null;
  try {
    return getAddress(`0x${wordHex.slice(24)}`);
  } catch {
    return null;
  }
}

export function extractRequiredTokenSpend(
  ops: WriteOp[],
): { token: Address; routerSpender?: Address; amount: bigint } | null {
  for (const op of ops) {
    const data = op.data.toLowerCase();
    if (data.startsWith(FUND_FROM_SELECTOR.toLowerCase()) && data.length >= 202) {
      const token = wordAddress(data.slice(74, 138));
      const amount = BigInt(`0x${data.slice(138, 202)}`);
      if (token && amount > BigInt(0)) {
        return { token, routerSpender: getAddress(op.to), amount };
      }
    }
  }
  for (const op of ops) {
    const data = op.data.toLowerCase();
    if (data.startsWith(PERMIT2_APPROVE_SELECTOR.toLowerCase()) && data.length >= 266) {
      const token = wordAddress(data.slice(10, 74));
      const spender = wordAddress(data.slice(74, 138));
      const amount = BigInt(`0x${data.slice(138, 202)}`);
      if (token && amount > BigInt(0)) {
        return { token, routerSpender: spender ?? undefined, amount };
      }
    }
  }
  return null;
}

function decodePermit2ZeroClearTarget(
  op: WriteOp,
): { token: Address; spender: Address } | null {
  if (op.to.toLowerCase() !== PERMIT2.toLowerCase()) return null;
  const data = op.data.toLowerCase();
  if (!data.startsWith(PERMIT2_APPROVE_SELECTOR.toLowerCase()) || data.length < 266) {
    return null;
  }
  const token = wordAddress(data.slice(10, 74));
  const spender = wordAddress(data.slice(74, 138));
  const amount = BigInt(`0x${data.slice(138, 202)}`);
  const expiration = BigInt(`0x${data.slice(202, 266)}`);
  if (!token || !spender || amount !== BigInt(0) || expiration !== BigInt(0)) {
    return null;
  }
  return { token, spender };
}

async function readPermit2AllowanceAmount(
  provider: Eip1193Provider,
  owner: Address,
  token: Address,
  spender: Address,
): Promise<bigint | null> {
  try {
    const calldata =
      PERMIT2_ALLOWANCE_SELECTOR +
      owner.slice(2).toLowerCase().padStart(64, "0") +
      token.slice(2).toLowerCase().padStart(64, "0") +
      spender.slice(2).toLowerCase().padStart(64, "0");
    const raw = await provider.request({
      method: "eth_call",
      params: [{ to: PERMIT2, data: calldata }, "latest"],
    });
    if (typeof raw !== "string" || !/^0x[0-9a-fA-F]{64,}$/.test(raw)) return null;
    return BigInt(`0x${raw.slice(2, 66)}`);
  } catch {
    return null;
  }
}

async function preflightOps(
  provider: Eip1193Provider,
  from: Address,
  ops: WriteOp[],
): Promise<OpsResult | null> {
  const spend = extractRequiredTokenSpend(ops);
  if (spend) {
    try {
      const balCalldata =
        BALANCE_OF_SELECTOR + from.slice(2).toLowerCase().padStart(64, "0");
      const rawBal = await provider.request({
        method: "eth_call",
        params: [{ to: spend.token, data: balCalldata }, "latest"],
      });
      if (typeof rawBal === "string" && /^0x[0-9a-fA-F]{64,}$/.test(rawBal)) {
        const balance = BigInt(`0x${rawBal.slice(2, 66)}`);
        if (balance < spend.amount) {
          return {
            ok: false,
            reason: "insufficient_balance",
            detail: "insufficient funds for deposit amount",
          };
        }
      }
    } catch {
      /* non-revert RPC read error: proceed cleanly without false blocks */
    }
  }

  if (ops.length === 1 || !spend) {
    for (const op of ops) {
      try {
        await provider.request({
          method: "eth_call",
          params: [{ from, to: op.to, data: op.data }, "latest"],
        });
      } catch (err) {
        if (isContractRevertError(err)) {
          return {
            ok: false,
            reason: "simulation_failed",
            detail: errorMessageOf(err).slice(0, 140),
          };
        }
      }
    }
  }
  return null;
}

async function waitForReceipt(
  provider: Eip1193Provider,
  txHash: string,
  maxPolls: number,
  intervalMs: number,
): Promise<{ status?: string } | null> {
  for (let i = 0; i < maxPolls; i++) {
    try {
      const rec = (await provider.request({
        method: "eth_getTransactionReceipt",
        params: [txHash],
      })) as { status?: string } | null;
      if (rec) return rec;
    } catch {
      /* continue until receipt poll budget expires */
    }
    await sleep(intervalMs);
  }
  return null;
}

type CallsReceipt = { status?: string; transactionHash?: string; to?: string };

function pickCanonicalBatchHash(
  receipts: CallsReceipt[] | undefined,
  ops: WriteOp[],
): string | undefined {
  if (!Array.isArray(receipts) || receipts.length === 0) return undefined;
  const preferredTargets = new Set(
    ops
      .filter(
        (o) =>
          o.data.toLowerCase().startsWith(FUND_FROM_SELECTOR.toLowerCase()) ||
          o.to.toLowerCase() !== PERMIT2.toLowerCase(),
      )
      .map((o) => o.to.toLowerCase()),
  );
  for (let i = receipts.length - 1; i >= 0; i--) {
    const r = receipts[i];
    if (
      typeof r?.transactionHash === "string" &&
      HEX64.test(r.transactionHash) &&
      typeof r.to === "string" &&
      preferredTargets.has(r.to.toLowerCase())
    ) {
      return r.transactionHash;
    }
  }
  for (let i = receipts.length - 1; i >= 0; i--) {
    const r = receipts[i];
    if (typeof r?.transactionHash === "string" && HEX64.test(r.transactionHash)) {
      return r.transactionHash;
    }
  }
  return undefined;
}

async function tryEip5792Batch(
  provider: Eip1193Provider,
  from: Address,
  chainId: number,
  ops: WriteOp[],
  maxPolls: number,
  intervalMs: number,
): Promise<{ supported: boolean; result?: OpsResult }> {
  const hexChainId = toHexChainId(chainId);
  try {
    const caps = (await provider.request({
      method: "wallet_getCapabilities",
      params: [from],
    })) as Record<string, { atomic?: { status?: string }; atomicBatch?: { supported?: boolean } }> | null;
    const chainCaps =
      caps?.[hexChainId] ?? caps?.[hexChainId.toLowerCase()];
    if (
      chainCaps &&
      chainCaps.atomic?.status === "unsupported" &&
      chainCaps.atomicBatch?.supported !== true
    ) {
      return { supported: false };
    }
  } catch {
    /* wallets without wallet_getCapabilities may still handle or reject wallet_sendCalls */
  }

  const calls = ops.map((o) => ({ to: o.to, data: o.data, value: "0x0" }));
  let sendRes: unknown;
  try {
    sendRes = await provider.request({
      method: "wallet_sendCalls",
      params: [
        {
          version: "2.0.0",
          chainId: hexChainId,
          from,
          atomicRequired: false,
          calls,
        },
      ],
    });
  } catch (err) {
    if (errorCodeOf(err) === -32602) {
      try {
        sendRes = await provider.request({
          method: "wallet_sendCalls",
          params: [
            {
              version: "1.0",
              chainId: hexChainId,
              from,
              calls,
            },
          ],
        });
      } catch (errV1) {
        if (isUnsupportedRpcMethodError(errV1)) return { supported: false };
        const c = classifySendOpsError(errV1);
        return { supported: true, result: { ok: false, reason: c.reason, detail: c.detail || c.code } };
      }
    } else if (isUnsupportedRpcMethodError(err)) {
      return { supported: false };
    } else {
      const c = classifySendOpsError(err);
      return { supported: true, result: { ok: false, reason: c.reason, detail: c.detail || c.code } };
    }
  }

  const batchId =
    typeof sendRes === "string"
      ? sendRes
      : (sendRes as { id?: unknown } | null)?.id;
  if (typeof batchId !== "string" || batchId.length === 0) {
    return {
      supported: true,
      result: { ok: false, reason: "not_ready", detail: "wallet_sendCalls returned no batch id" },
    };
  }

  for (let i = 0; i < maxPolls; i++) {
    let statusRes: unknown;
    try {
      statusRes = await provider.request({
        method: "wallet_getCallsStatus",
        params: [batchId],
      });
    } catch (err) {
      if (isUnsupportedRpcMethodError(err) && HEX64.test(batchId)) {
        return { supported: true, result: { ok: true, hash: batchId } };
      }
      await sleep(intervalMs);
      continue;
    }

    const body = statusRes as {
      status?: number | string;
      receipts?: CallsReceipt[];
    } | null;
    const rawStatus = body?.status;
    const isConfirmed =
      rawStatus === 200 ||
      String(rawStatus ?? "").toUpperCase() === "CONFIRMED";
    const isFailed =
      (typeof rawStatus === "number" && rawStatus >= 400) ||
      String(rawStatus ?? "").toUpperCase() === "FAILED";

    if (isFailed) {
      return {
        supported: true,
        result: { ok: false, reason: "failed", detail: "batch calls failed in wallet" },
      };
    }
    if (isConfirmed) {
      const receipts = body?.receipts;
      if (
        Array.isArray(receipts) &&
        receipts.some((r) => String(r?.status ?? "").toLowerCase() === "0x0")
      ) {
        return {
          supported: true,
          result: { ok: false, reason: "failed", detail: "batch transaction reverted on-chain" },
        };
      }
      const txHash =
        pickCanonicalBatchHash(receipts, ops) ??
        (HEX64.test(batchId) ? batchId : undefined);
      if (!txHash) {
        return {
          supported: true,
          result: { ok: false, reason: "not_ready", detail: "confirmed batch omitted txHash" },
        };
      }
      return { supported: true, result: { ok: true, hash: txHash } };
    }
    await sleep(intervalMs);
  }

  return HEX64.test(batchId)
    ? { supported: true, result: { ok: true, hash: batchId } }
    : {
        supported: true,
        result: { ok: false, reason: "failed", detail: "wallet_getCallsStatus timed out" },
      };
}

/**
 * Browser EIP-1193 / EIP-6963 / EIP-5792 write executor. Mirrors the World App
 * MiniKit sendOps contract so CreateBillForm and BillScreen behave identically
 * across World App smart accounts and external browser wallets.
 */
export async function sendBrowserOps(
  ops: WriteOp[],
  chainId = TARGET_CHAIN.id,
  opts: BrowserSendOpts = {},
): Promise<OpsResult> {
  if (!Array.isArray(ops) || ops.length === 0) {
    return { ok: false, reason: "failed", detail: "no transaction legs supplied" };
  }
  const pollIntervalMs = opts.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const maxReceiptPolls = opts.maxReceiptPolls ?? DEFAULT_RECEIPT_POLLS;
  const maxCallsPolls = opts.maxCallsPolls ?? DEFAULT_CALLS_POLLS;

  try {
    const expectedRaw =
      opts.expectedFrom !== undefined ? opts.expectedFrom : readPreferredSessionWallet();
    const chosen = await resolveBrowserProvider(undefined, expectedRaw);
    if (!chosen) {
      return { ok: false, reason: "not_ready", detail: "no browser wallet detected" };
    }
    rememberPreferredRdns(chosen.rdns, chosen.name);
    const provider = chosen.provider;

    let accounts = (await provider
      .request({ method: "eth_accounts" })
      .catch(() => [])) as string[];
    if (!Array.isArray(accounts) || accounts.length === 0) {
      accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
    }
    if (!Array.isArray(accounts) || accounts.length === 0) {
      return { ok: false, reason: "not_signed_in", detail: "wallet permission declined" };
    }

    let from: Address;
    if (expectedRaw && /^0x[0-9a-fA-F]{40}$/.test(expectedRaw)) {
      const matched = accounts.find(
        (a) => typeof a === "string" && a.toLowerCase() === expectedRaw.toLowerCase(),
      );
      if (!matched) {
        return {
          ok: false,
          reason: "not_signed_in",
          detail: "wallet_account_mismatch: active wallet differs from signed-in session",
        };
      }
      from = getAddress(matched);
    } else {
      from = getAddress(accounts[0]);
    }

    const currentHex = (await provider.request({ method: "eth_chainId" })) as string;
    const currentChain = parseInt(currentHex, 16);
    if (currentChain !== chainId) {
      const switchedChain =
        chainId === TARGET_CHAIN.id
          ? await ensureTargetChain(provider)
          : await (async () => {
              await provider.request({
                method: "wallet_switchEthereumChain",
                params: [{ chainId: toHexChainId(chainId) }],
              });
              const nextHex = (await provider.request({ method: "eth_chainId" })) as string;
              return parseInt(nextHex, 16);
            })();
      if (switchedChain !== chainId) {
        return {
          ok: false,
          reason: "wrong_network",
          detail: `wallet on chain ${switchedChain}, expected ${chainId}`,
        };
      }
    }

    const preflightFail = await preflightOps(provider, from, ops);
    if (preflightFail) return preflightFail;

    if (ops.length > 1) {
      emitBrowserTxStep({
        active: true,
        step: 1,
        total: ops.length,
        phase: "batch",
        walletName: chosen.name,
        label: `Sign ${ops.length}-step atomic batch`,
      });
      const batchAttempt = await tryEip5792Batch(
        provider,
        from,
        chainId,
        ops,
        maxCallsPolls,
        pollIntervalMs,
      );
      if (batchAttempt.supported && batchAttempt.result) {
        return batchAttempt.result;
      }
    }

    let primaryHash: string | undefined;
    let sawFundFrom = false;
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      if (i === ops.length - 1 && i >= 2) {
        const clearTarget = decodePermit2ZeroClearTarget(op);
        const prevIsFundFrom = ops[i - 1].data
          .toLowerCase()
          .startsWith(FUND_FROM_SELECTOR.toLowerCase());
        if (clearTarget && prevIsFundFrom) {
          const remaining = await readPermit2AllowanceAmount(
            provider,
            from,
            clearTarget.token,
            clearTarget.spender,
          );
          if (remaining === BigInt(0)) {
            continue;
          }
        }
      }

      const stepLabel = describeOpLeg(op);
      if (ops.length > 1) {
        emitBrowserTxStep({
          active: true,
          step: i + 1,
          total: ops.length,
          phase: "signing",
          walletName: chosen.name,
          label: stepLabel,
        });
      }

      const txHash = (await provider.request({
        method: "eth_sendTransaction",
        params: [{ from, to: op.to, data: op.data }],
      })) as string;

      if (typeof txHash !== "string" || !HEX64.test(txHash)) {
        return {
          ok: false,
          reason: "not_ready",
          detail: "wallet returned invalid transaction hash",
        };
      }

      const isFundFrom = op.data.toLowerCase().startsWith(FUND_FROM_SELECTOR.toLowerCase());
      if (isFundFrom) {
        primaryHash = txHash;
        sawFundFrom = true;
      } else if (!sawFundFrom) {
        primaryHash = txHash;
      }

      if (i < ops.length - 1) {
        if (ops.length > 1) {
          emitBrowserTxStep({
            active: true,
            step: i + 1,
            total: ops.length,
            phase: "confirming",
            walletName: chosen.name,
            label: stepLabel,
          });
        }
        const receipt = await waitForReceipt(
          provider,
          txHash,
          maxReceiptPolls,
          pollIntervalMs,
        );
        if (receipt && String(receipt.status ?? "").toLowerCase() === "0x0") {
          return {
            ok: false,
            reason: "failed",
            detail: `step ${i + 1} reverted on-chain`,
          };
        }
      }
    }

    if (!primaryHash) {
      return { ok: false, reason: "not_ready", detail: "no transaction hash returned" };
    }
    return { ok: true, hash: primaryHash, lane: "eip1193" as const };
  } catch (err) {
    const c = classifySendOpsError(err);
    return { ok: false, reason: c.reason, detail: c.detail || c.code };
  } finally {
    emitBrowserTxStep({ active: false });
  }
}
