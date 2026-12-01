// S29B-3-FIX acceptance — LIVE 4801 rehearsal (eth_simulateV1, zero money,
// zero broadcast). Proves the two P0 encoding verdicts against the REAL
// deployed factory + implementation:
//
//   1. FIXED createBill(IERC20=USDC, seats=[payee])  -> fresh clone's token()
//      reads back 0x6614…eA88 (USDC). A bill minted by the shipped encoder is
//      FUNDABLE.
//   2. PRE-FIX broken shape createBill(payee, [payee]) -> the SAME readback
//      lands token == payee EOA — the exact unfundable-bill defect the audit
//      filed, demonstrated on live state.
//   3. Ground truth re-pin: eth_getCode(impl) keccak == DEPLOY_STATE
//      (0x3683cfe0… = source 0e3966dc9, pre-#182 => registerSeat stays
//      impl-surface gated in the UI).
//
// Method: eth_simulateV1 runs callLists against latest state WITHOUT
// persisting. Call 1 (createBill) returns the clone address; call 2 reads
// token() at that address inside the same block. The clone address is
// deterministic per base state, so capture-then-chain is exact.
//
// Run: node proofs/s29b3_rehearsal.mjs   (output -> proofs/s29b3_rehearsal_20261129.json)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPublicClient, http, keccak256, slice, getAddress,
  encodeFunctionData, decodeFunctionResult, toFunctionSelector,
} from 'viem';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RPC = process.env.TANDA_RPC_URL ?? 'https://worldchain-sepolia.g.alchemy.com/public';
const client = createPublicClient({ chain: undefined, transport: http(RPC) });

const FACTORY = '0x010872d47bd7bb001037577a15d090556bfd24c3';
const IMPL = '0xd0cc3595679a36b64c860568217b623605980e6a';
const USDC = '0x66145f38cBAC35Ca6F1Dfb4914dF98F1614aeA88';
const PAYEE = '0x98D2d3B41D0E6B0b4e1E3e2F0aB7dFA7a9DB86bc'; // rehearsal counterparty
const SENDER = '0x1111111111111111111111111111111111111111'; // simulated payer EOA
const LIVE_IMPL_KECCAK =
  '0x3683cfe0de28d6e06e53f74b6879789a81a6286a0ea1d69b1997880999eba0d8';

const repoAbi = (n) =>
  JSON.parse(readFileSync(path.join(HERE, '..', 'src', 'abi', n), 'utf8'));
const FactoryABI = repoAbi('TandaBillFactory.json');
const BillABI = repoAbi('TandaBillV2.json');

const enc = (abi, fn, args) =>
  encodeFunctionData({ abi, functionName: fn, args });
const TOKEN_CALL = toFunctionSelector('token()');

async function simulate(calls) {
  const res = await client.request({
    method: 'eth_simulateV1',
    params: [
      [{
        calls: calls.map((c) => ({
          from: SENDER, to: c.to, data: c.data, value: '0x0',
          gasLimit: '0x2dc6c0', // 3M — clone deploy + staticcall fit with slack
        })),
      }],
      'latest',
    ],
  });
  const block = Array.isArray(res) ? res[0] : undefined;
  if (!block) throw new Error('simulate: empty response');
  return (block.calls ?? []).map((c) => ({
    gasUsed: c.gasUsed,
    status: c.status,
    returnData: c.returnData,
    ...(c.status === '0x1' ? {} : { revert: c.returnData }),
  }));
}

async function main() {
  const out = {
    ran_at: new Date().toISOString(),
    rpc: RPC, chain_id: await client.getChainId(),
    verdicts: {}, notes: [],
  };

  // 1. ground truth: live impl runtime keccak
  const code = await client.getCode({ address: getAddress(IMPL) });
  const k = keccak256(code);
  out.impl = {
    address: IMPL, code_bytes: (code.length - 2) / 2,
    runtime_keccak: k, keccak_matches_pin: k === LIVE_IMPL_KECCAK,
    pre_182_register_seat_lag: true, // src/abi carries registerSeat; live dispatch does NOT
  };
  if (k !== LIVE_IMPL_KECCAK) throw new Error(`impl keccak drift: ${k}`);

  const createFixed = enc(FactoryABI, 'createBill', [getAddress(USDC), [getAddress(PAYEE)]]);
  const createBroken = enc(FactoryABI, 'createBill', [getAddress(PAYEE), [getAddress(PAYEE)]]);

  // capture clone address from the simulated return, then chain token()
  async function tokenOfClone(createCalldata) {
    const [c1] = await simulate([{ to: FACTORY, data: createCalldata }]);
    if (c1.status !== '0x1') throw new Error('createBill reverted: ' + JSON.stringify(c1));
    const clone = getAddress(slice(c1.returnData, 12, 32));
    const [c2] = await simulate([
      { to: FACTORY, data: createCalldata },
      { to: clone, data: TOKEN_CALL },
    ]);
    const t = c2.status === '0x1' ? getAddress(slice(c2.returnData, 12, 32)) : null;
    // isBill() proof for the same clone inside one block
    const [c3] = await simulate([
      { to: FACTORY, data: createCalldata },
      { to: FACTORY, data: enc(FactoryABI, 'isBill', [clone]) },
    ]);
    return {
      clone, token: t, gas_used_create: c1.gasUsed,
      is_bill: c3.status === '0x1' ? BigInt(c3.returnData) !== 0n : null,
      token_gas: c2.gasUsed,
    };
  }

  out.verdicts.fixed_encoder = await tokenOfClone(createFixed);
  out.verdicts.fixed_token_is_usdc =
    out.verdicts.fixed_encoder.token?.toLowerCase() === USDC.toLowerCase();

  out.verdicts.broken_encoder = await tokenOfClone(createBroken);
  out.verdicts.broken_token_is_payee =
    out.verdicts.broken_encoder.token?.toLowerCase() === PAYEE.toLowerCase();

  // 3. selector census against LIVE bytecode dispatch: live impl must know
  //    the Tab-3 sigs and must NOT know registerSeat.
  const codeHex = code.toLowerCase();
  const selectors = {
    'addExpense(uint256)': toFunctionSelector('addExpense(uint256)'),
    'initiateSettlement()': toFunctionSelector('initiateSettlement()'),
    'confirmSettlement(uint256)': toFunctionSelector('confirmSettlement(uint256)'),
    'executeSettlement(uint256)': toFunctionSelector('executeSettlement(uint256)'),
    'claimSettlement(uint256)': toFunctionSelector('claimSettlement(uint256)'),
    'refundSettlement(uint256)': toFunctionSelector('refundSettlement(uint256)'),
    'fundEscrowFromPermit2(uint256)': toFunctionSelector('fundEscrowFromPermit2(uint256)'),
    'registerSeat(bytes32,address,bytes)': toFunctionSelector('registerSeat(bytes32,address,bytes)'),
    'claimPayout()': toFunctionSelector('claimPayout()'),
  };
  out.selector_census = Object.fromEntries(
    Object.entries(selectors).map(([sig, sel]) => [sig, codeHex.includes(sel.slice(2))]),
  );

  out.success =
    out.verdicts.fixed_token_is_usdc &&
    out.verdicts.broken_token_is_payee &&
    out.impl.keccak_matches_pin &&
    out.selector_census['claimSettlement(uint256)'] === true &&
    out.selector_census['registerSeat(bytes32,address,bytes)'] === false;

  const dest = path.join(HERE, 's29b3_rehearsal_20261129.json');
  writeFileSync(dest, JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify(out, null, 2));
  console.log('\nWROTE', dest, 'SUCCESS=', out.success);
  process.exit(out.success ? 0 : 3);
}

main().catch((e) => {
  console.error('REHEARSAL FAILED:', e.shortMessage ?? e.message ?? String(e));
  process.exit(2);
});
