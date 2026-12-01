// S-29B-2 (D3) — serverless BillCreated decode for the bill-status lane.
// The :8096 indexer (BILL_INDEX_URL, loopback on the PC host) is ABSENT on
// serverless Vercel, so lane-1 always answered 'absent' and the lifecycle
// could never reach 'indexed' in prod — exactly the dead end the /create
// acceptance leg must not inherit. This rung reads the truth straight off
// the chain: one eth_getTransactionReceipt against WORLDCHAIN_RPC_URL, then
// decode the factory's BillCreated event topics.
//
// Anchors (live-verified 2026-11-29, run t_24d85b74 attempt 1):
//   factory        0x010872d47bd7bb001037577a15d090556bfd24c3 (DEPLOY_STATE)
//   BillCreated    indexed bill, creator, token + seatCount (src/abi/TandaBillFactory.json)
//   topic0         keccak256("BillCreated(address,address,address,uint256)")
//                  = 0xb6216d646e5d618b749776ebeba03f10245718ba2872d5b57ce0ebac8d3beae9
//                  (computed below with viem keccak256 — never hand-typed;
//                   pinned to the live value by __tests__/chainBillCreated.test.ts)
// Doctrine mirrors userOpStatus: unknowns degrade to 'pending' — budgets
// convert silence into named defects, decodes NEVER invent a success.
import { getAddress, keccak256, toBytes, type Address } from "viem";

export const BILLCREATED_SIG = "BillCreated(address,address,address,uint256)";
export const BILLCREATED_TOPIC0 = keccak256(toBytes(BILLCREATED_SIG));

/** The receipt fields we consume (eth_getTransactionReceipt shape, hex strings). */
export type ReceiptLike = {
  status?: string;
  to?: string | null;
  logs?: { address?: string; topics?: string[] }[];
} | null;

/** Decode a mined createBill receipt -> the bill clone address.
 *  Returns a bill-status vocabulary fragment (normalizeIndexProbe consumer):
 *    success + bill_address — factory-emitted BillCreated, indexed bill;
 *    no_event              — mined tx that provably minted no bill (wrong
 *                            target / reverted / absent event);
 *    pending               — receipt null (node lag right after 'mined'). */
export function billCreatedFromReceipt(
  receipt: ReceiptLike,
  factory: Address,
):
  | { status: "success"; bill_address: string }
  | { status: "no_event" }
  | { status: "pending" } {
  if (receipt === undefined || receipt === null) return { status: "pending" };
  if (String(receipt.to ?? "").toLowerCase() !== factory.toLowerCase())
    return { status: "no_event" };
  if (String(receipt.status ?? "").toLowerCase() !== "0x1")
    return { status: "no_event" };
  for (const log of receipt.logs ?? []) {
    if (String(log?.address ?? "").toLowerCase() !== factory.toLowerCase()) continue;
    const topics = log?.topics;
    if (
      !topics || topics[0]?.toLowerCase() !== BILLCREATED_TOPIC0.toLowerCase() ||
      typeof topics[1] !== "string" || !/^0x0{24}[0-9a-fA-F]{40}$/.test(topics[1])
    ) continue;
    return { status: "success", bill_address: getAddress("0x" + topics[1].slice(-40)) };
  }
  return { status: "no_event" };
}

/** eth_getTransactionReceipt over any JSON-RPC endpoint, hard-abort bounded. */
export async function fetchTransactionReceipt(
  rpcUrl: string,
  txHash: string,
  timeoutMs = 6000,
): Promise<ReceiptLike> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_getTransactionReceipt",
        params: [txHash],
      }),
      cache: "no-store",
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`rpc HTTP ${res.status}`);
    const j = (await res.json()) as { result?: ReceiptLike };
    return j?.result ?? null;
  } finally {
    clearTimeout(timer);
  }
}
