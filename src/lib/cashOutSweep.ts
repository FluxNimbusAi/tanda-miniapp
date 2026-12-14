import {
  encodeFunctionData,
  getAddress,
  toFunctionSelector,
  type Abi,
  type Address,
  type Hex,
} from 'viem';

import { DEPLOY_STATE_480 } from '@/config/deployState';
import { PERMIT2 } from '@/config/router2a';
import { billAbi, maskBits } from '@/lib/chainBill';
import {
  MULTICALL3_ADDRESS_480,
  PINNED_SAVE_VAULTS_480,
  USDC_480,
  WLD_480,
  WORLD_CHAIN_ID,
  ERC20_VAULT_TOKEN_ABI,
  buildMorphoRedeemOps,
  createWorldChain480Client,
  encodeMulticall3Aggregate3,
  executeMulticall3RawRead,
  executeTypedMulticallReads,
  isNonZeroAddress,
  readSaveVaultPositions,
  type DecodedMulticallItem,
  type Multicall3Call,
  type ReadClientLike,
  type SaveVaultPosition,
  type TypedMulticallRead,
} from '@/lib/morphoSaveWrite';
import { laneAction, laneRefundExpired } from '@/lib/routerWrite';
import { trimmedAmount } from '@/lib/tokenFormat';
import { sendOps, type OpsResult, type WriteOp } from '@/lib/world/hooks';

/** §9.1 Binding Ruling 2a: Sovereign exit (claims, 72h self-rescue, Morpho exit,
 *  Permit2 lockdown) is NEVER gated on HBS trust band, quota, or World ID. */
export const EXIT_TRUST_GATE_EXEMPT = true as const;

export const PERMIT2_LOCKDOWN_SELECTOR = toFunctionSelector(
  'lockdown((address,address)[])',
); // 0xcc53287f

export const LEGACY_ERC20_DISTINCTION_NOTE =
  'Permit2 lockdown revokes Permit2 AllowanceTransfer spenders only; legacy ERC-20 approvals (such as direct vault or Permit2 token caps) require separate ERC-20 approve(spender, 0) transactions.';

const PERMIT2_ABI = [
  {
    type: 'function',
    name: 'allowance',
    stateMutability: 'view',
    inputs: [
      { name: 'user', type: 'address' },
      { name: 'token', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [
      { name: 'amount', type: 'uint160' },
      { name: 'expiration', type: 'uint48' },
      { name: 'nonce', type: 'uint48' },
    ],
  },
  {
    type: 'function',
    name: 'lockdown',
    stateMutability: 'nonpayable',
    inputs: [
      {
        name: 'approvals',
        type: 'tuple[]',
        components: [
          { name: 'token', type: 'address' },
          { name: 'spender', type: 'address' },
        ],
      },
    ],
    outputs: [],
  },
] as const;

const BILL_RESCUE_VIEW_ABI = [
  {
    type: 'function',
    name: 'expiresAt',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint64' }],
  },
  {
    type: 'function',
    name: 'MAX_HOLD',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
] as const;

export type Permit2TokenSpenderPair = {
  token: Address;
  spender: Address;
};

export type ActivePermit2Grant = Permit2TokenSpenderPair & {
  amount: bigint;
  expiration: number;
  nonce: number;
};

export type LegacyErc20Approval = {
  token: Address;
  tokenSymbol: 'USDC' | 'WLD';
  spender: Address;
  spenderLabel: string;
  allowance: bigint;
};

export type SweepLegCategory =
  | 'morpho_redeem'
  | 'bill_claim'
  | 'bill_rescue'
  | 'permit2_lockdown'
  | 'legacy_erc20_revoke';

export type SweepLegStatus =
  | 'ready'
  | 'queued'
  | 'maturing'
  | 'clear'
  | 'error';

export type SweepLeg = {
  id: string;
  category: SweepLegCategory;
  title: string;
  status: SweepLegStatus;
  summary: string;
  op?: WriteOp;
  remainingSec?: number;
  billAddress?: Address;
};

export type CashOutSweepPlan = {
  wallet: Address;
  chainId: number;
  trustGateApplied: false;
  usedMulticall3Read: boolean;
  legs: SweepLeg[];
  directOps: WriteOp[];
  /** For Safe delegatecall or smart-account multicall callers ONLY; standard EOA
   *  and MiniKit wallets must submit directOps so msg.sender === wallet. */
  multicall3Aggregate3Op: WriteOp | null;
  morphoPositions: {
    usdc: SaveVaultPosition;
    wld: SaveVaultPosition;
  } | null;
  permit2Grants: ActivePermit2Grant[];
  legacyErc20Approvals: LegacyErc20Approval[];
  legacyDistinctionNote: string;
};

export {
  MULTICALL3_ADDRESS_480,
  encodeMulticall3Aggregate3,
  executeMulticall3RawRead,
};

/** Wrap WriteOp[] in Multicall3.aggregate3(allowFailure) — for Safe delegatecall callers. */
export function buildMulticall3Aggregate3Op(
  ops: readonly WriteOp[],
  allowFailure = true,
): WriteOp | null {
  if (ops.length === 0) return null;
  const calls: Multicall3Call[] = ops.map((op) => ({
    target: getAddress(op.to),
    allowFailure,
    callData: op.data as Hex,
  }));
  return {
    to: MULTICALL3_ADDRESS_480,
    data: encodeMulticall3Aggregate3(calls),
  };
}

export function buildPermit2LockdownOp(
  pairs: readonly Permit2TokenSpenderPair[],
): WriteOp {
  const seen = new Set<string>();
  const normalized: Array<{ token: Address; spender: Address }> = [];
  for (const p of pairs) {
    if (!isNonZeroAddress(p.token) || !isNonZeroAddress(p.spender)) {
      throw new RangeError('Permit2 lockdown pairs require valid non-zero addresses');
    }
    const token = getAddress(p.token);
    const spender = getAddress(p.spender);
    const key = `${token.toLowerCase()}:${spender.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push({ token, spender });
    }
  }
  if (normalized.length === 0) {
    throw new RangeError('At least one token/spender pair is required for Permit2 lockdown');
  }
  return {
    to: getAddress(PERMIT2),
    data: encodeFunctionData({
      abi: PERMIT2_ABI,
      functionName: 'lockdown',
      args: [normalized],
    }),
  };
}

export function buildLegacyErc20RevokeOp(
  token: Address,
  spender: Address,
): WriteOp {
  if (!isNonZeroAddress(token) || !isNonZeroAddress(spender)) {
    throw new RangeError('Legacy ERC-20 revoke requires valid non-zero addresses');
  }
  return {
    to: getAddress(token),
    data: encodeFunctionData({
      abi: ERC20_VAULT_TOKEN_ABI,
      functionName: 'approve',
      args: [getAddress(spender), BigInt(0)],
    }),
  };
}

export function formatMaturationCountdown(remainingSec: number): string {
  const sec = Math.max(0, Math.floor(remainingSec));
  if (sec === 0) return 'Ready now';
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hours > 0) return `${hours}h ${String(mins).padStart(2, '0')}m`;
  if (mins > 0) return `${mins}m ${String(remSec).padStart(2, '0')}s`;
  return `${remSec}s`;
}

function asBigInt(v: DecodedMulticallItem | undefined): bigint | null {
  if (!v || !v.success) return null;
  if (typeof v.value === 'bigint') return v.value;
  if (typeof v.value === 'number' && Number.isFinite(v.value)) {
    return BigInt(Math.trunc(v.value));
  }
  return null;
}

function asBool(v: DecodedMulticallItem | undefined): boolean | null {
  if (!v || !v.success) return null;
  return typeof v.value === 'boolean' ? v.value : null;
}

function asAddress(v: DecodedMulticallItem | undefined): Address | null {
  if (!v || !v.success || typeof v.value !== 'string') return null;
  return isNonZeroAddress(v.value) ? getAddress(v.value) : null;
}

const MAX_SEAT_SCAN = 16;
const MAX_SETTLEMENT_PROBE = 6;

export async function scanCashOutSweep(params: {
  wallet: string;
  billAddresses?: readonly string[];
  nowSec?: number;
  includeLegacyErc20Revoke?: boolean;
  includeMorphoOps?: boolean;
  client?: ReadClientLike;
  rpcUrl?: string;
}): Promise<CashOutSweepPlan> {
  if (!isNonZeroAddress(params.wallet)) {
    throw new RangeError('Valid wallet address required for Sovereign Cash Out & Sweep');
  }
  const wallet = getAddress(params.wallet);
  const walletLower = wallet.toLowerCase();
  const nowSec = Math.floor(params.nowSec ?? Date.now() / 1000);
  const includeMorphoOps = params.includeMorphoOps ?? true;
  const includeLegacyRevoke = params.includeLegacyErc20Revoke ?? false;
  const client = params.client ?? createWorldChain480Client(params.rpcUrl);

  const uniqueBills: Address[] = [];
  const seenBills = new Set<string>();
  for (const raw of params.billAddresses ?? []) {
    if (!isNonZeroAddress(raw)) continue;
    const addr = getAddress(raw);
    const lower = addr.toLowerCase();
    if (!seenBills.has(lower)) {
      seenBills.add(lower);
      uniqueBills.push(addr);
    }
  }

  const legs: SweepLeg[] = [];
  const directOps: WriteOp[] = [];
  let usedMulticall3Read = false;

  // 1) Morpho Re7 USDC & WLD vaults — liquid redeem + honest Queued(ETA)
  const morpho = await readSaveVaultPositions(wallet, { client });
  let morphoPositions: CashOutSweepPlan['morphoPositions'] = null;
  if (morpho.ok) {
    if (morpho.usedMulticall3) usedMulticall3Read = true;
    morphoPositions = { usdc: morpho.usdc, wld: morpho.wld };
    for (const pos of [morpho.usdc, morpho.wld]) {
      const unitSym = pos.symbol;
      const liquidLabel = trimmedAmount(pos.maxWithdrawAssets, pos.decimals);
      const queuedLabel = trimmedAmount(pos.queuedAssets, pos.decimals);

      if (pos.maxRedeemShares > BigInt(0)) {
        const built = buildMorphoRedeemOps({
          asset: pos.symbol,
          vault: pos.vault,
          shares: pos.maxRedeemShares,
          owner: wallet,
          receiver: wallet,
          maxRedeemShares: pos.maxRedeemShares,
        });
        const op = built.ops[0];
        if (includeMorphoOps) directOps.push(op);
        const queueNote =
          pos.queuedAssets > BigInt(0)
            ? ` · Queued in borrowers: ${queuedLabel} ${unitSym} (ETA variable)`
            : '';
        legs.push({
          id: `morpho-${unitSym.toLowerCase()}`,
          category: 'morpho_redeem',
          title: `Morpho Re7 ${unitSym} exit`,
          status: 'ready',
          summary: `Liquid: ${liquidLabel} ${unitSym} ready to redeem${queueNote}`,
          op,
        });
      } else if (pos.queuedAssets > BigInt(0)) {
        legs.push({
          id: `morpho-${unitSym.toLowerCase()}`,
          category: 'morpho_redeem',
          title: `Morpho Re7 ${unitSym} exit`,
          status: 'queued',
          summary: `Liquid: 0 ${unitSym} · Queued (ETA variable): ${queuedLabel} ${unitSym} utilized by borrowers`,
        });
      } else {
        legs.push({
          id: `morpho-${unitSym.toLowerCase()}`,
          category: 'morpho_redeem',
          title: `Morpho Re7 ${unitSym} exit`,
          status: 'clear',
          summary: `No Re7 ${unitSym} vault shares deposited`,
        });
      }
    }
  } else {
    legs.push({
      id: 'morpho-read-error',
      category: 'morpho_redeem',
      title: 'Morpho Re7 vault exit scan',
      status: 'error',
      summary: morpho.error,
    });
  }

  // 2 & 3) Bill claims + >=72h expired self-rescue (ZERO trust gate on exit)
  if (uniqueBills.length > 0) {
    const coreReads: TypedMulticallRead[] = uniqueBills.flatMap((bill) => [
      { target: bill, abi: billAbi as unknown as Abi, functionName: 'owner' },
      { target: bill, abi: billAbi as unknown as Abi, functionName: 'router' },
      { target: bill, abi: billAbi as unknown as Abi, functionName: 'token' },
      { target: bill, abi: billAbi as unknown as Abi, functionName: 'escrowBalance' },
      { target: bill, abi: billAbi as unknown as Abi, functionName: 'activeSeatCount' },
      { target: bill, abi: billAbi as unknown as Abi, functionName: 'settlementInitiated' },
      { target: bill, abi: BILL_RESCUE_VIEW_ABI as unknown as Abi, functionName: 'expiresAt' },
      { target: bill, abi: BILL_RESCUE_VIEW_ABI as unknown as Abi, functionName: 'MAX_HOLD' },
    ]);
    const coreRes = await executeTypedMulticallReads(client, coreReads);
    if (coreRes.usedMulticall3) usedMulticall3Read = true;

    const detailReads: TypedMulticallRead[] = [];
    const detailSlices: Array<{
      bill: Address;
      owner: Address | null;
      billRouter: Address | null;
      tokenAddr: Address | null;
      escrowBalance: bigint;
      initiated: boolean;
      expiresAt: number;
      maxHold: number;
      seatCount: number;
      seatStart: number;
      settlementStart: number;
    }> = [];

    for (let idx = 0; idx < uniqueBills.length; idx++) {
      const base = idx * 8;
      const bill = uniqueBills[idx];
      const owner = asAddress(coreRes.items[base + 0]);
      const billRouter = asAddress(coreRes.items[base + 1]);
      const tokenAddr = asAddress(coreRes.items[base + 2]);
      const escrowBalance = asBigInt(coreRes.items[base + 3]) ?? BigInt(0);
      const seatCount = Math.min(
        Number(asBigInt(coreRes.items[base + 4]) ?? BigInt(0)),
        MAX_SEAT_SCAN,
      );
      const initiated = asBool(coreRes.items[base + 5]) ?? false;
      const expiresAt = Number(asBigInt(coreRes.items[base + 6]) ?? BigInt(0));
      const maxHold = Number(asBigInt(coreRes.items[base + 7]) ?? BigInt(0));

      const seatStart = detailReads.length;
      for (let s = 0; s < seatCount; s++) {
        detailReads.push({
          target: bill,
          abi: billAbi as unknown as Abi,
          functionName: 'seats',
          args: [BigInt(s)],
        });
      }
      const settlementStart = detailReads.length;
      for (let sid = 0; sid < MAX_SETTLEMENT_PROBE; sid++) {
        detailReads.push({
          target: bill,
          abi: billAbi as unknown as Abi,
          functionName: 'settlements',
          args: [BigInt(sid)],
        });
      }

      detailSlices.push({
        bill,
        owner,
        billRouter,
        tokenAddr,
        escrowBalance,
        initiated,
        expiresAt,
        maxHold,
        seatCount,
        seatStart,
        settlementStart,
      });
    }

    const detailRes =
      detailReads.length > 0
        ? await executeTypedMulticallReads(client, detailReads)
        : { usedMulticall3: false, items: [] as DecodedMulticallItem[] };
    if (detailRes.usedMulticall3) usedMulticall3Read = true;

    for (const b of detailSlices) {
      let viewerSeatIdx = -1;
      for (let s = 0; s < b.seatCount; s++) {
        const seatItem = detailRes.items[b.seatStart + s];
        if (!seatItem?.success || !Array.isArray(seatItem.value)) continue;
        const [seatWallet, , active] = seatItem.value as [Address, bigint, boolean];
        if (active && seatWallet?.toLowerCase() === walletLower) {
          viewerSeatIdx = s;
          break;
        }
      }

      let lastSettlementId = -1;
      let lastSettlement: {
        totalAmount: bigint;
        settledAt: number;
        initiatedAt: number;
        expectedMask: bigint;
        confirmedMask: bigint;
        claimedMask: bigint | null;
        fullyConfirmedAt: number;
        refunded: boolean;
      } | null = null;

      for (let sid = 0; sid < MAX_SETTLEMENT_PROBE; sid++) {
        const stItem = detailRes.items[b.settlementStart + sid];
        if (!stItem?.success || !Array.isArray(stItem.value)) break;
        const tup = stItem.value as readonly unknown[];
        lastSettlementId = sid;
        lastSettlement = {
          totalAmount: BigInt(tup[0] as bigint | number | string),
          settledAt: Number(tup[1] ?? 0),
          initiatedAt: Number(tup[2] ?? 0),
          expectedMask: BigInt((tup[3] as bigint | number | string) ?? 0),
          confirmedMask: BigInt((tup[4] as bigint | number | string) ?? 0),
          claimedMask:
            tup[5] !== undefined && tup[5] !== null
              ? BigInt(tup[5] as bigint | number | string)
              : null,
          fullyConfirmedAt: Number(tup[6] ?? 0),
          refunded: Boolean(tup[7]),
        };
      }

      const tokenSym =
        b.tokenAddr?.toLowerCase() === WLD_480.toLowerCase() ? 'WLD' : 'USDC';
      const tokenDec = tokenSym === 'WLD' ? 18 : 6;
      const shortBill = `${b.bill.slice(0, 8)}…${b.bill.slice(-4)}`;

      // Settled bill claim() leg
      if (lastSettlement && lastSettlement.settledAt > 0 && !lastSettlement.refunded) {
        if (viewerSeatIdx >= 0) {
          const bit = BigInt(1) << BigInt(viewerSeatIdx);
          const expectedOk =
            lastSettlement.expectedMask === BigInt(0) ||
            (lastSettlement.expectedMask & bit) !== BigInt(0);
          const alreadyClaimed =
            lastSettlement.claimedMask !== null &&
            (lastSettlement.claimedMask & bit) !== BigInt(0);
          if (expectedOk && !alreadyClaimed) {
            const act = laneAction(
              b.bill,
              'claimSettlement',
              BigInt(lastSettlementId),
              b.billRouter,
            );
            if (act.ops && act.ops.length > 0) {
              directOps.push(act.ops[0]);
              legs.push({
                id: `bill-claim-${b.bill.toLowerCase()}`,
                category: 'bill_claim',
                title: `Claim settled bill ${shortBill}`,
                status: 'ready',
                billAddress: b.bill,
                op: act.ops[0],
                summary: `Settled ${trimmedAmount(lastSettlement.totalAmount, tokenDec)} ${tokenSym} bill ready for seat #${viewerSeatIdx + 1} claim()`,
              });
            }
          }
        }
      }

      // >=72h expired self-rescue OR live <72h maturation countdown
      if (!b.initiated && b.escrowBalance > BigInt(0) && b.expiresAt > 0) {
        const remaining = b.expiresAt - nowSec;
        if (remaining <= 0) {
          const op = laneRefundExpired(b.bill, b.billRouter);
          directOps.push(op);
          legs.push({
            id: `bill-rescue-${b.bill.toLowerCase()}`,
            category: 'bill_rescue',
            title: `72h self-rescue ${shortBill}`,
            status: 'ready',
            billAddress: b.bill,
            op,
            summary: `Expired bill holds ${trimmedAmount(b.escrowBalance, tokenDec)} ${tokenSym} — unconditional refundExpired() ready`,
          });
        } else {
          legs.push({
            id: `bill-rescue-${b.bill.toLowerCase()}`,
            category: 'bill_rescue',
            title: `Self-rescue maturation ${shortBill}`,
            status: 'maturing',
            billAddress: b.bill,
            remainingSec: remaining,
            summary: `${trimmedAmount(b.escrowBalance, tokenDec)} ${tokenSym} in escrow · rescue opens in ${formatMaturationCountdown(remaining)}`,
          });
        }
      } else if (
        b.initiated &&
        lastSettlement &&
        lastSettlement.settledAt === 0 &&
        !lastSettlement.refunded &&
        lastSettlement.fullyConfirmedAt === 0 &&
        lastSettlement.initiatedAt > 0 &&
        b.maxHold > 0
      ) {
        const expectedBits = maskBits(lastSettlement.expectedMask);
        const confirmedBits = maskBits(lastSettlement.confirmedMask);
        const allConfirmed =
          expectedBits.length > 0 &&
          expectedBits.every((bitIdx) => confirmedBits.includes(bitIdx));
        if (!allConfirmed) {
          const deadline = lastSettlement.initiatedAt + b.maxHold;
          const remaining = deadline - nowSec;
          if (remaining <= 0 && b.owner?.toLowerCase() === walletLower) {
            const act = laneAction(
              b.bill,
              'refundSettlement',
              BigInt(lastSettlementId),
              b.billRouter,
            );
            if (act.ops && act.ops.length > 0) {
              directOps.push(act.ops[0]);
              legs.push({
                id: `bill-rescue-stalled-${b.bill.toLowerCase()}`,
                category: 'bill_rescue',
                title: `Refund stalled hold ${shortBill}`,
                status: 'ready',
                billAddress: b.bill,
                op: act.ops[0],
                summary: `MAX_HOLD elapsed with unconfirmed seats — refundSettlement() ready`,
              });
            }
          } else if (remaining > 0) {
            legs.push({
              id: `bill-rescue-stalled-${b.bill.toLowerCase()}`,
              category: 'bill_rescue',
              title: `Hold maturation ${shortBill}`,
              status: 'maturing',
              billAddress: b.bill,
              remainingSec: remaining,
              summary: `72h hold countdown: ${formatMaturationCountdown(remaining)} remaining before forced refund`,
            });
          }
        }
      }
    }
  }

  // 4) Permit2 AllowanceTransfer lockdown vs Legacy ERC-20 allowance separation
  const permit2Tokens: readonly Address[] = [USDC_480, WLD_480];
  const permit2Spenders: Address[] = Array.from(
    new Set([getAddress(DEPLOY_STATE_480.router), ...uniqueBills]),
  );
  const permit2PairsScanned: Permit2TokenSpenderPair[] = [];
  for (const token of permit2Tokens) {
    for (const spender of permit2Spenders) {
      permit2PairsScanned.push({ token, spender });
    }
  }

  const legacySpenders: Array<{
    spender: Address;
    label: string;
  }> = [
    { spender: PINNED_SAVE_VAULTS_480.USDC.id, label: 'Re7 USDC Vault' },
    { spender: PINNED_SAVE_VAULTS_480.WLD.id, label: 'Re7 WLD Vault' },
    { spender: getAddress(PERMIT2), label: 'Permit2 Singleton' },
  ];
  const legacyPairsScanned: Array<{
    token: Address;
    tokenSymbol: 'USDC' | 'WLD';
    spender: Address;
    spenderLabel: string;
  }> = [
    {
      token: USDC_480,
      tokenSymbol: 'USDC',
      spender: PINNED_SAVE_VAULTS_480.USDC.id,
      spenderLabel: 'Re7 USDC Vault',
    },
    {
      token: WLD_480,
      tokenSymbol: 'WLD',
      spender: PINNED_SAVE_VAULTS_480.WLD.id,
      spenderLabel: 'Re7 WLD Vault',
    },
    ...permit2Tokens.map((t, idx) => ({
      token: t,
      tokenSymbol: (idx === 0 ? 'USDC' : 'WLD') as 'USDC' | 'WLD',
      spender: legacySpenders[2].spender,
      spenderLabel: legacySpenders[2].label,
    })),
  ];

  const allowanceReads: TypedMulticallRead[] = [
    ...permit2PairsScanned.map((p) => ({
      target: getAddress(PERMIT2),
      abi: PERMIT2_ABI as unknown as Abi,
      functionName: 'allowance',
      args: [wallet, p.token, p.spender],
    })),
    ...legacyPairsScanned.map((p) => ({
      target: p.token,
      abi: ERC20_VAULT_TOKEN_ABI as unknown as Abi,
      functionName: 'allowance',
      args: [wallet, p.spender],
    })),
  ];

  const allowanceRes = await executeTypedMulticallReads(client, allowanceReads);
  if (allowanceRes.usedMulticall3) usedMulticall3Read = true;

  const permit2Grants: ActivePermit2Grant[] = [];
  for (let i = 0; i < permit2PairsScanned.length; i++) {
    const item = allowanceRes.items[i];
    if (!item?.success || !Array.isArray(item.value)) continue;
    const [amountRaw, expirationRaw, nonceRaw] = item.value as [
      bigint | number,
      number | bigint,
      number | bigint,
    ];
    const amount = BigInt(amountRaw ?? 0);
    const expiration = Number(expirationRaw ?? 0);
    const nonce = Number(nonceRaw ?? 0);
    if (amount > BigInt(0) || expiration > 0) {
      permit2Grants.push({
        token: permit2PairsScanned[i].token,
        spender: permit2PairsScanned[i].spender,
        amount,
        expiration,
        nonce,
      });
    }
  }

  if (permit2Grants.length > 0) {
    const lockOp = buildPermit2LockdownOp(
      permit2Grants.map((g) => ({ token: g.token, spender: g.spender })),
    );
    directOps.push(lockOp);
    legs.push({
      id: 'permit2-lockdown',
      category: 'permit2_lockdown',
      title: `Permit2.lockdown (${permit2Grants.length} active grant${permit2Grants.length === 1 ? '' : 's'})`,
      status: 'ready',
      op: lockOp,
      summary: `Revokes ${permit2Grants.length} active Permit2 AllowanceTransfer grant(s) via lockdown((token,spender)[]) — does not affect legacy ERC-20 allowances.`,
    });
  } else {
    legs.push({
      id: 'permit2-lockdown',
      category: 'permit2_lockdown',
      title: 'Permit2 AllowanceTransfer grants',
      status: 'clear',
      summary: 'Zero active Permit2 AllowanceTransfer grants found on scanned spenders.',
    });
  }

  const legacyErc20Approvals: LegacyErc20Approval[] = [];
  const p2Len = permit2PairsScanned.length;
  for (let i = 0; i < legacyPairsScanned.length; i++) {
    const allowance = asBigInt(allowanceRes.items[p2Len + i]);
    if (allowance !== null && allowance > BigInt(0)) {
      const pair = legacyPairsScanned[i];
      legacyErc20Approvals.push({
        token: pair.token,
        tokenSymbol: pair.tokenSymbol,
        spender: pair.spender,
        spenderLabel: pair.spenderLabel,
        allowance,
      });
      if (includeLegacyRevoke) {
        const revOp = buildLegacyErc20RevokeOp(pair.token, pair.spender);
        directOps.push(revOp);
        legs.push({
          id: `legacy-erc20-${pair.tokenSymbol.toLowerCase()}-${pair.spender.toLowerCase()}`,
          category: 'legacy_erc20_revoke',
          title: `Legacy ERC-20 reset (${pair.tokenSymbol} → ${pair.spenderLabel})`,
          status: 'ready',
          op: revOp,
          summary: `Sets ERC-20 allowance to 0 for ${pair.spenderLabel} (separate from Permit2 lockdown).`,
        });
      }
    }
  }

  return {
    wallet,
    chainId: WORLD_CHAIN_ID,
    trustGateApplied: false,
    usedMulticall3Read,
    legs,
    directOps,
    multicall3Aggregate3Op: buildMulticall3Aggregate3Op(directOps, true),
    morphoPositions,
    permit2Grants,
    legacyErc20Approvals,
    legacyDistinctionNote: LEGACY_ERC20_DISTINCTION_NOTE,
  };
}

export type CashOutExecutionResult = {
  ok: boolean;
  mode: 'batch' | 'sequential_fallback' | 'noop';
  results: OpsResult[];
};

export async function executeCashOutSweep(
  plan: CashOutSweepPlan,
  opts?: {
    send?: (ops: WriteOp[], chainId?: number) => Promise<OpsResult>;
    sequentialFallback?: boolean;
  },
): Promise<CashOutExecutionResult> {
  if (plan.directOps.length === 0) {
    return { ok: true, mode: 'noop', results: [] };
  }
  const sendFn = opts?.send ?? sendOps;
  const allowFallback = opts?.sequentialFallback ?? true;

  // Direct WriteOp[] preserves msg.sender === wallet for Morpho redeem,
  // bill claims, self-rescue, and Permit2.lockdown.
  const batchRes = await sendFn(plan.directOps, plan.chainId);
  if (batchRes.ok) {
    return { ok: true, mode: 'batch', results: [batchRes] };
  }
  if (
    !allowFallback ||
    plan.directOps.length <= 1 ||
    batchRes.reason === 'user_reject'
  ) {
    return { ok: false, mode: 'batch', results: [batchRes] };
  }

  const results: OpsResult[] = [];
  for (const op of plan.directOps) {
    const r = await sendFn([op], plan.chainId);
    results.push(r);
    if (!r.ok && r.reason === 'user_reject') break;
  }
  return {
    ok: results.every((r) => r.ok),
    mode: 'sequential_fallback',
    results,
  };
}
