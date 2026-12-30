import { CHAIN } from "@/config/chainProfile";
import { clampOpenTableSeats, type OpenTableSeatCount } from "@/lib/openTableLink";
import { parseWeb3AddressInput } from "@/lib/web3Address";

export interface CreateUrlPrefill {
  to?: string;
  toAll?: string[];
  amount?: string;
  presetMicroPersona?: string;
  includeMe?: boolean;
  openTable?: boolean;
  openTableSeats?: OpenTableSeatCount;
  milestone?: string;
  milestoneTotal?: string;
  invited?: boolean;
  ref?: string;
  token?: "USDC" | "WLD";
  total?: string;
  seats?: OpenTableSeatCount;
  hasDraft: boolean;
}

/**
 * Parses URL query parameters for `/create` without triggering React suspense
 * boundaries (`useSearchParams`). Fail-closed validation ensures only well-formed
 * `@handle` or chain-valid `0x` / ERC-3770 / CAIP-10 / EIP-681 addresses and positive
 * up-to-6-decimal amounts prefill the draft fields; nothing ever auto-submits.
 */
export function parseCreateUrlPrefill(
  search: string,
  chainId = CHAIN.chainId,
): CreateUrlPrefill {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search);
  } catch {
    return { hasDraft: false };
  }

  if (params.get("draft")) {
    return { hasDraft: true };
  }

  const rawTo = (params.get("to") || "").trim();
  const parsedAddr = parseWeb3AddressInput(rawTo, chainId);
  const isHandle = /^@[a-z0-9_.-]{1,32}$/i.test(rawTo);
  const singleTo = parsedAddr.ok ? parsedAddr.address : isHandle ? rawTo : undefined;

  // U7A (owner 12-14): "Split with Vetted Group ->" deep-links ?to=w1,w2
  // so every comma item is a seat for the circle-based create draft. The
  // single-`to` shape keeps its documented meaning (first valid seat);
  // `toAll` only appears when 2+ seats parse.
  const toAll: string[] = [];
  for (const part of rawTo
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 8)) {
    const pa = parseWeb3AddressInput(part, chainId);
    const ih = /^@[a-z0-9_.-]{1,32}$/i.test(part);
    const v = pa.ok ? pa.address : ih ? part : undefined;
    if (v) toAll.push(v);
  }
  const to = toAll.length > 0 ? toAll[0] : singleTo;

  const rawAmt = (params.get("amount") || "").trim();
  const numericAmt = Number(rawAmt);
  const amount =
    /^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(rawAmt) &&
    Number.isFinite(numericAmt) &&
    numericAmt > 0
      ? rawAmt
      : undefined;

  const presetMicroPersona =
    params.get("preset") === "micro" ? params.get("persona") || "" : undefined;

  const rawMilestone = (params.get("milestone") || "").trim();
  const milestone = /^\d+of\d+$/.test(rawMilestone) ? rawMilestone : undefined;
  const rawTotal = (params.get("total") || "").trim();
  const numericTotal = Number(rawTotal);
  const milestoneTotal =
    milestone &&
    /^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(rawTotal) &&
    Number.isFinite(numericTotal) &&
    numericTotal > 0
      ? rawTotal
      : undefined;

  const invited = params.get('invited') === '1';
  const rawRef = (params.get('ref') || params.get('inviter') || '').trim().replace(/^@+/, '');
  const parsedRefAddr = parseWeb3AddressInput(rawRef, chainId);
  const ref = parsedRefAddr.ok ? parsedRefAddr.address : (/^[a-z0-9_.-]{1,42}$/i.test(rawRef) ? rawRef : undefined);
  const rawTok = (params.get('token') || '').trim().toUpperCase();
  const token = rawTok === 'WLD' ? 'WLD' : rawTok === 'USDC' ? 'USDC' : undefined;
  const standaloneTotal = /^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(rawTotal) && Number.isFinite(numericTotal) && numericTotal > 0 ? rawTotal : undefined;
  const standaloneSeats = params.get('seats') ? (clampOpenTableSeats(params.get('seats')) ?? undefined) : undefined;

  const openTable = params.get("openTable") === "1";
  const openTableSeats = openTable ? (clampOpenTableSeats(params.get("seats")) ?? 3) : undefined;

  return {
    to,
    toAll: toAll.length >= 2 ? toAll : undefined,
    amount,
    presetMicroPersona,
    includeMe: params.get("includeMe") === "0" ? false : undefined,
    ...(openTable ? { openTable: true, openTableSeats } : {}),
    ...(milestone ? { milestone } : {}),
    ...(milestoneTotal ? { milestoneTotal } : {}),
    ...(invited ? { invited: true } : {}),
    ...(ref ? { ref } : {}),
    ...(token ? { token } : {}),
    ...(standaloneTotal ? { total: standaloneTotal } : {}),
    ...(standaloneSeats ? { seats: standaloneSeats } : {}),
    hasDraft: false,
  };
}
