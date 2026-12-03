// PHASE 2A bundle law (GURU_MASTER_DIRECTIVE_20261203 §3.1, PR #263 flags 1):
// the client deposit bundle is the locked leg-shape the router tests mirror.
// These pins are the ONLY enforcement that exists outside a real World App
// session (world-miniapp law): leg ORDER, leg TARGETS, the conditional leg 1,
// the SC2 clear leg as FINAL leg, and the client-side mirrors of SC1/SC2/SC3.
import { describe, expect, it } from 'vitest';
import {
  decodeFunctionData,
  encodeFunctionData,
  getAddress,
  toFunctionSelector,
  type Abi,
} from 'viem';

import RouterABI from '@/abi/TandaRouter.json';
import Permit2ABI from '@/abi/IPermit2.json';
import {
  buildDepositBundle,
  erc20ApproveLeg,
  permit2ApproveLeg,
  refundExpiredLeg,
  routedActionLeg,
  routerCreateBillLeg,
  shouldIncludeTokenApprove,
  assertTtl,
} from '@/lib/routerBundle';
import { MAX_TTL, PERMIT2 } from '@/config/router2a';

const ROUTER = getAddress('0x1111111111111111111111111111111111111111');
const BILL = getAddress('0x2222222222222222222222222222222222222222');
const USDC = getAddress('0x79A02482A880bCE3F13e09Da970dC34db4CD24d1');
const WLD = getAddress('0x2cFc85d8E48F8EAB294be644d9E25C3030863003');
const NOW = 1_780_000_000; // arbitrary whole-second chain clock
const routerAbi = RouterABI as unknown as Abi;
const p2Abi = Permit2ABI as unknown as Abi;

const sel = (d: string) => `0x${d.replace(/^0x/, '').slice(0, 8)}`;

describe('deposit bundle — locked leg shape (§3.1 + SC2 clear leg)', () => {
  const virgin = buildDepositBundle({
    router: ROUTER,
    bill: BILL,
    token: USDC,
    amount: BigInt(25000000),
    needsTokenApprove: true,
    nowSec: NOW,
  });
  const repeat = buildDepositBundle({
    router: ROUTER,
    bill: BILL,
    token: USDC,
    amount: BigInt(25000000),
    needsTokenApprove: false,
    nowSec: NOW,
  });

  it('virgin wallet = 4 legs (3-leg action bundle + clear); repeat = 3 legs (2-leg + clear)', () => {
    expect(virgin.legs.length).toBe(4);
    expect(repeat.legs.length).toBe(3);
    expect(virgin.tokenApproveIncluded).toBe(true);
    expect(repeat.tokenApproveIncluded).toBe(false);
  });

  it('leg order + targets: [token?] -> PERMIT2 -> router -> PERMIT2 (clear LAST)', () => {
    expect(virgin.legs.map((l) => l.to)).toEqual([USDC, PERMIT2, ROUTER, PERMIT2]);
    expect(repeat.legs.map((l) => l.to)).toEqual([PERMIT2, ROUTER, PERMIT2]);
  });

  it('leg 1 (conditional): ERC20 approve(PERMIT2, amount) targeting the TOKEN', () => {
    const dec = decodeFunctionData({
      abi: [
        {
          type: 'function',
          name: 'approve',
          stateMutability: 'nonpayable',
          inputs: [
            { name: 'spender', type: 'address' },
            { name: 'amount', type: 'uint256' },
          ],
          outputs: [{ type: 'bool' }],
        },
      ] as Abi,
      data: virgin.legs[0].data,
    });
    expect(dec.functionName).toBe('approve');
    const [spender, amount] = dec.args as [string, bigint];
    expect(spender.toLowerCase()).toBe(PERMIT2.toLowerCase());
    expect(amount).toBe(BigInt(25000000));
    expect(sel(virgin.legs[0].data)).toBe('0x095ea7b3'); // canonical ERC-20 approve
  });

  it('leg 2 (arm): permit2.approve(token, ROUTER, uint160, uint48 exp) with exp = now + ttl', () => {
    const arm = virgin.legs[1];
    expect(sel(arm.data)).toBe(toFunctionSelector('approve(address,address,uint160,uint48)'));
    const dec = decodeFunctionData({ abi: p2Abi, data: arm.data });
    expect(dec.functionName).toBe('approve');
    const [token, spender, amount, expiration] = dec.args as [string, string, bigint, number];
    expect(token.toLowerCase()).toBe(USDC.toLowerCase());
    expect(spender.toLowerCase()).toBe(ROUTER.toLowerCase());
    expect(amount).toBe(BigInt(25000000));
    expect(Number(expiration)).toBe(NOW + 120); // DEFAULT_DEPOSIT_TTL
    expect(Number(expiration)).not.toBe(0); // SC1: an exp=0 arm reverts ZeroFuseRejected
  });

  it('leg 3 (action): router.fundFrom(bill, token, amount) — selector pinned from the build artifact', () => {
    const fund = virgin.legs[2];
    expect(fund.to).toBe(ROUTER);
    expect(sel(fund.data)).toBe('0x35308cc2'); // fundFrom(address,address,uint256) @ out/TandaRouter.sol
    const dec = decodeFunctionData({ abi: routerAbi, data: fund.data });
    expect(dec.functionName).toBe('fundFrom');
    expect(dec.args).toEqual([BILL, USDC, BigInt(25000000)]);
  });

  it('leg 4 (FINAL): SC2 lockdown clear leg — literal permit2.approve(token, router, 0, 0)', () => {
    const clear = virgin.legs[3];
    expect(clear.to).toBe(PERMIT2);
    const dec = decodeFunctionData({ abi: p2Abi, data: clear.data });
    expect(dec.functionName).toBe('approve');
    const [token, spender, amount, expiration] = dec.args as [string, string, bigint, number];
    expect(token.toLowerCase()).toBe(USDC.toLowerCase());
    expect(spender.toLowerCase()).toBe(ROUTER.toLowerCase());
    expect(amount).toBe(BigInt(0));
    expect(Number(expiration)).toBe(0);
    // the repeat bundle's LAST leg is byte-identical in shape
    const clearR = repeat.legs[repeat.legs.length - 1];
    expect(clearR.to).toBe(PERMIT2);
    expect(sel(clearR.data)).toBe(sel(clear.data));
  });

  it('cross-encoder: fundFrom leg byte-matches an independent hand-written-ABI encode', () => {
    // Same doctrine as moneySheet.golden: never re-use the SUT's wrapper —
    // a FRESH ABI fragment literal, same args in, same bytes out.
    const fund = virgin.legs[2];
    const independent = encodeFunctionData({
      abi: [
        {
          type: 'function',
          name: 'fundFrom',
          stateMutability: 'nonpayable',
          inputs: [
            { name: 'billClone', type: 'address' },
            { name: 'token', type: 'address' },
            { name: 'amount', type: 'uint256' },
          ],
          outputs: [],
        },
      ] as Abi,
      functionName: 'fundFrom',
      args: [BILL, USDC, BigInt(25000000)],
    });
    expect(fund.data).toBe(independent);
  });

  it('$WLD 18-dec deposits carry the WLD token through every leg (dual-token rail)', () => {
    const wld = buildDepositBundle({
      router: ROUTER,
      bill: BILL,
      token: WLD,
      amount: BigInt('1000000000000000000'), // 1.0 WLD
      needsTokenApprove: true,
      nowSec: NOW,
    });
    expect(wld.legs.map((l) => l.to)).toEqual([WLD, PERMIT2, ROUTER, PERMIT2]);
    const dec = decodeFunctionData({ abi: routerAbi, data: wld.legs[2].data });
    expect((dec.args as [string, string, bigint])[1].toLowerCase()).toBe(WLD.toLowerCase());
  });
});

describe('client-side SC1/SC2/SC3 mirrors — a bundle the router would revert is never built', () => {
  const base = {
    router: ROUTER,
    bill: BILL,
    token: USDC,
    amount: BigInt(25000000),
    nowSec: NOW,
  };
  const MAX_UINT160 = BigInt('1461501637330902918203684832716283019655932542975');

  it('ttl <= MAX_TTL enforced client-side (300 ok, 301 rejected, 0/negative/fractional rejected)', () => {
    expect(MAX_TTL).toBe(300);
    expect(() => buildDepositBundle({ ...base, ttlSeconds: 300 })).not.toThrow();
    expect(() => buildDepositBundle({ ...base, ttlSeconds: 301 })).toThrow(RangeError);
    expect(() => buildDepositBundle({ ...base, ttlSeconds: 0 })).toThrow(RangeError);
    expect(() => buildDepositBundle({ ...base, ttlSeconds: -5 })).toThrow(RangeError);
    expect(() => buildDepositBundle({ ...base, ttlSeconds: 1.5 })).toThrow(RangeError);
    expect(() => assertTtl(299)).not.toThrow();
  });
  it('arm expiration NEVER equals now+ttl beyond the 300 s window', () => {
    for (const ttl of [1, 60, 120, MAX_TTL]) {
      const b = buildDepositBundle({ ...base, ttlSeconds: ttl });
      expect(b.expiration).toBe(NOW + ttl);
      expect(ttl).toBeLessThanOrEqual(MAX_TTL);
    }
  });
  it('amount: 0 / negative rejected; uint160.max banned (SC2); >uint160.max rejected', () => {
    expect(() => buildDepositBundle({ ...base, amount: BigInt(0) })).toThrow(RangeError);
    expect(() => buildDepositBundle({ ...base, amount: BigInt(-1) })).toThrow(RangeError);
    expect(() => buildDepositBundle({ ...base, amount: MAX_UINT160 })).toThrow(RangeError);
    expect(() => buildDepositBundle({ ...base, amount: MAX_UINT160 + BigInt(1) })).toThrow(RangeError);
    expect(() => buildDepositBundle({ ...base, amount: MAX_UINT160 - BigInt(1) })).not.toThrow();
  });
  it('zero-address router/bill/token rejected outright (no 0x0000 placeholder lane)', () => {
    const zero = getAddress('0x0000000000000000000000000000000000000000');
    expect(() => buildDepositBundle({ ...base, router: zero })).toThrow(RangeError);
    expect(() => buildDepositBundle({ ...base, bill: zero })).toThrow(RangeError);
    expect(() => buildDepositBundle({ ...base, token: zero })).toThrow(RangeError);
  });
});

describe('lifecycle legs — every one targets the STATIC router', () => {
  it('confirm/execute/claim/refund round-trip with artifact-pinned selectors', () => {
    const pins: [string, string][] = [
      ['confirm', '0xd7ca01b5'],
      ['execute', '0x3b89bb86'],
      ['claim', '0xaad3ec96'],
      ['refund', '0x410085df'],
    ];
    for (const [fn, selector] of pins) {
      const leg = routedActionLeg(ROUTER, BILL, fn as never, BigInt(3));
      expect(leg.to, fn).toBe(ROUTER);
      expect(sel(leg.data), fn).toBe(selector);
      const dec = decodeFunctionData({ abi: routerAbi, data: leg.data });
      expect(dec.functionName).toBe(fn);
      expect(dec.args).toEqual([BILL, BigInt(3)]);
    }
  });
  it('refundExpired(address) — 0x7cb03519, single router leg', () => {
    const l = refundExpiredLeg(ROUTER, BILL);
    expect(l.to).toBe(ROUTER);
    expect(sel(l.data)).toBe('0x7cb03519');
    const dec = decodeFunctionData({ abi: routerAbi, data: l.data });
    expect(dec.functionName).toBe('refundExpired');
    expect(dec.args).toEqual([BILL]);
  });
  it('router createBill(token, seats) — 0x11d2dc64 (same signature as the factory legacy)', () => {
    const seats = [BILL, USDC];
    const leg = routerCreateBillLeg(ROUTER, WLD, seats);
    expect(leg.to).toBe(ROUTER);
    expect(sel(leg.data)).toBe('0x11d2dc64');
    const dec = decodeFunctionData({ abi: routerAbi, data: leg.data });
    expect(dec.functionName).toBe('createBill');
    expect(dec.args).toEqual([WLD, seats]);
    expect(() => routerCreateBillLeg(ROUTER, WLD, [])).toThrow(RangeError);
  });
});

describe('leg-1 pre-check decision (§3.1 conditional)', () => {
  it('include when allowance is unknown or short; skip only when it already covers', () => {
    expect(shouldIncludeTokenApprove(null, BigInt(10))).toBe(true);
    expect(shouldIncludeTokenApprove(BigInt(5), BigInt(10))).toBe(true);
    expect(shouldIncludeTokenApprove(BigInt(10), BigInt(10))).toBe(false);
    expect(shouldIncludeTokenApprove(BigInt(11), BigInt(10))).toBe(false);
  });
  it('standalone encoders match the bundle legs byte-for-byte', () => {
    const a = erc20ApproveLeg(USDC, PERMIT2, BigInt(7));
    const b = permit2ApproveLeg(USDC, ROUTER, BigInt(7), NOW + 60);
    expect(a.to).toBe(USDC);
    expect(b.to).toBe(PERMIT2);
    const bundle = buildDepositBundle({
      router: ROUTER, bill: BILL, token: USDC, amount: BigInt(7),
      needsTokenApprove: true, ttlSeconds: 60, nowSec: NOW,
    });
    expect(bundle.legs[0].data).toBe(a.data);
    expect(bundle.legs[1].data).toBe(b.data);
  });
});
