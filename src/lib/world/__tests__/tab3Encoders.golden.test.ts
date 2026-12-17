// S29B-3-FIX (P0-1/P0-2/P1) — SELECTOR GOLDENS vs src/abi.
// The audit found Tab 3 encoding addExpense(string)/confirmSettlement()/
// executeSettlement()/claimPayout() — selectors that exist in NO contract
// version — and createBill(payee→token-slot). Every fix is pinned here at the
// byte level: names+arity must resolve against src/abi/TandaBillV2.json /
// TandaBillFactory.json, inner calldata must round-trip through an INDEPENDENT
// viem re-encode, slot order must be (token=USDC, seats=[payee]), and the
// zero-amount fund batch must THROW instead of shipping a no-op.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  decodeFunctionData,
  encodeFunctionData,
  toFunctionSelector,
  type Abi,
  type Address,
} from 'viem';
import BillABI from '@/abi/TandaBillV2.json';
import FactoryABI from '@/abi/TandaBillFactory.json';
import { DEPLOY_STATE } from '@/config/deployState';
import {
  LIVE_SIGS,
  billActionData,
  createBillData,
  fundEscrowBatch,
  type LiveFn,
} from '@/lib/world/hooks';

const BILL = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb01';
const PAYEE = '0x9999999999999999999999999999999999999999';
const ABI = BillABI as unknown as Abi;
const FAB = FactoryABI as unknown as Abi;

function abiSig(fn: LiveFn): string {
  const e = ABI.find((x) => x.type === 'function' && x.name === LIVE_SIGS[fn].split('(')[0]);
  if (!e || e.type !== 'function') throw new Error(`${fn}: absent from src/abi`);
  return `${e.name}(${e.inputs.map((i) => i.type).join(',')})`;
}

describe('LIVE_SIGS — every name resolves against src/abi', () => {
  it('sig strings match the ABI entries byte-for-byte (name+arity)', () => {
    const entries = Object.keys(LIVE_SIGS) as LiveFn[];
    expect(entries.sort()).toEqual([
      'addExpense',
      'claimSettlement',
      'confirmSettlement',
      'executeSettlement',
      'fundEscrowFromPermit2',
      'initiateSettlement',
      'refundSettlement',
    ]);
    for (const fn of entries) expect(abiSig(fn)).toBe(LIVE_SIGS[fn]);
  });
  it('claimPayout does not exist in any ABI version (audit naming trap)', () => {
    expect(ABI.find((e) => e.type === 'function' && e.name === 'claimPayout')).toBeUndefined();
    expect(LIVE_SIGS).not.toHaveProperty('claimPayout');
  });
});

describe('billActionData — callBill-wrapped, arg-correct', () => {
  it('uint256-arg fns: inner calldata round-trips byte-exact vs independent encode', () => {
    const cases: [LiveFn, bigint][] = [
      ['addExpense', BigInt(12_500_000)],
      ['confirmSettlement', BigInt(0)],
      ['executeSettlement', BigInt(0)],
      ['claimSettlement', BigInt(3)],
      ['refundSettlement', BigInt(0)],
    ];
    for (const [fn, arg] of cases) {
      const op = billActionData(BILL as Address, fn, arg);
      expect(op.to).toBe(DEPLOY_STATE.factory); // ONE allowlisted target
      const outer = decodeFunctionData({ abi: FAB, data: op.data as `0x${string}` });
      expect(outer.functionName).toBe('callBill');
      const [target, inner] = outer.args as [Address, `0x${string}`];
      expect(target.toLowerCase()).toBe(BILL.toLowerCase());
      expect(inner).toBe(
        encodeFunctionData({ abi: ABI, functionName: fn, args: [arg] }),
      );
    }
  });
  it('initiateSettlement takes NO arg on the live ABI', () => {
    const op = billActionData(BILL as Address, 'initiateSettlement');
    const outer = decodeFunctionData({ abi: FAB, data: op.data as `0x${string}` });
    const inner = (outer.args as [Address, `0x${string}`])[1];
    expect(inner).toBe(toFunctionSelector('initiateSettlement()'));
  });
  it('missing uint256 arg throws — never encodes a zero silently', () => {
    expect(() => billActionData(BILL as Address, 'confirmSettlement')).toThrow(RangeError);
    expect(() => billActionData(BILL as Address, 'addExpense')).toThrow(/requires a uint256/);
  });
});

describe('createBillData slot order — the P0-2 defect fence', () => {
  it('createBill(IERC20 token, address[] seats): token slot = USDC, seats = [payee]', () => {
    const op = createBillData(PAYEE as Address);
    expect(op.to).toBe(DEPLOY_STATE.factory);
    const dec = decodeFunctionData({ abi: FAB, data: op.data as `0x${string}` });
    expect(dec.functionName).toBe('createBill');
    const [token, seats] = dec.args as [Address, Address[]];
    // The defect shape: payee padded into the IERC20 slot → token === PAYEE.
    expect(token.toLowerCase()).not.toBe(PAYEE.toLowerCase());
    expect(token.toLowerCase()).toBe(DEPLOY_STATE.usdc.toLowerCase());
    expect(seats.map((s) => s.toLowerCase())).toEqual([PAYEE.toLowerCase()]);
  });
  it('extra seats ride the roster, token never moves', () => {
    const extra = '0x7777777777777777777777777777777777777777' as Address;
    const dec = decodeFunctionData({
      abi: FAB,
      data: createBillData(PAYEE as Address, [PAYEE as Address, extra]).data as `0x${string}`,
    });
    const [token, seats] = dec.args as [Address, Address[]];
    expect(token.toLowerCase()).toBe(DEPLOY_STATE.usdc.toLowerCase());
    expect(seats.length).toBe(2);
  });
});

describe('fundEscrowBatch — 3-leg Permit2 batch, no zero funds', () => {
  const AMT = BigInt(25_000_000);
  it('BigInt(0) and negatives THROW (pre-fix shipped fundEscrowBatch(bill, 0n))', () => {
    expect(() => fundEscrowBatch(BILL as Address, BigInt(0))).toThrow(RangeError);
    expect(() => fundEscrowBatch(BILL as Address, BigInt(-5))).toThrow(RangeError);
  });
  it('legs in doctrine order: ERC20.approve(permit2, exactAmt) → permit2.approve → callBill(fund…)', () => {
    const ops = fundEscrowBatch(BILL as Address, AMT);
    expect(ops.length).toBe(3);
    expect(ops[0].to.toLowerCase()).toBe(DEPLOY_STATE.usdc.toLowerCase());
    expect(ops[0].data.endsWith(AMT.toString(16).padStart(64, '0'))).toBe(true);
    expect(ops[0].data.toLowerCase()).not.toContain('ffffffffffffffffffffffffffffffffffffffff');
    expect(ops[1].to.toLowerCase()).toBe(DEPLOY_STATE.permit2.toLowerCase());
    expect(ops[2].to).toBe(DEPLOY_STATE.factory);
    const leg2 = decodeFunctionData({
      abi: [ABI.find((e) => e.type === 'function' && e.name === 'fundEscrowFromPermit2')!],
      data: (() => {
        const outer = decodeFunctionData({ abi: FAB, data: ops[2].data as `0x${string}` });
        return (outer.args as [Address, `0x${string}`])[1];
      })(),
    });
    expect(leg2.functionName).toBe('fundEscrowFromPermit2');
    expect((leg2.args as [bigint])[0]).toBe(AMT);
  });
  it('CSO-P1-03: rejects MAX_UINT160 sentinel and Permit2 expirations > nowSec + 300', () => {
    const MAX_U160 = BigInt('1461501637330902918203684832716283019655932542975');
    expect(() => fundEscrowBatch(BILL as Address, MAX_U160)).toThrow(RangeError);
    expect(() =>
      fundEscrowBatch(BILL as Address, AMT, { expiration: 1301, nowSec: 1000 }),
    ).toThrow(RangeError);
    expect(() =>
      fundEscrowBatch(BILL as Address, AMT, { expiration: 1300, nowSec: 1000 }),
    ).not.toThrow();
  });
});

describe('source census — the shipped shapes stay fixed', () => {
  const read = (...rel: string[]) =>
    readFileSync(path.join(process.cwd(), 'src', ...rel), 'utf8');
  const BILLSCREEN = read('components', 'BillScreen', 'index.tsx');
  const FORM = read('components', 'CreateBillForm', 'index.tsx');

  it('no BigInt(0) fund anywhere in the client lanes', () => {
    for (const src of [BILLSCREEN, FORM, read('components', 'TandaBill', 'index.tsx')]) {
      expect(src).not.toMatch(/fundEscrowBatch\([^)]*BigInt\(0\)/);
    }
  });
  it('Tab 3 encodes ONLY through billActionData / fundEscrowBatch (no hand-rolled inner())', () => {
    expect(BILLSCREEN).not.toMatch(/\binner\(/);
    expect(BILLSCREEN).toMatch(/\b(billActionData|laneAction)\(/);
    expect(BILLSCREEN).toMatch(/\b(fundEscrowBatch|laneDeposit)\(/);
    // dead audit selectors never return:
    for (const dead of ['claimPayout', 'addExpense(string)', 'fundEscrow(uint256)']) {
      expect(BILLSCREEN).not.toContain(dead);
      expect(FORM).not.toContain(dead);
    }
  });
  it('every Tab 3 sign goes preview → sendOps → track, and refreshes bill-status', () => {
    expect(BILLSCREEN).toMatch(/ConfirmPreview/);
    expect(BILLSCREEN).toMatch(/lifecycle\.track\(|\.track\(/);
    expect(BILLSCREEN).toMatch(/\/api\/bill-status\?bill=/);
    expect(FORM).toMatch(/\.track\(/);
  });
  it('createBillForm no longer links the raw payee address as the bill id fallback', () => {
    // Pre-fix: setCreated(r.hash ?? resolved.address) minted a FAKE bill link.
    expect(FORM).not.toMatch(/setCreated\(r\.hash \?\? resolved\.address\)/);
  });
});
