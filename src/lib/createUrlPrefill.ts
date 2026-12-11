import { CHAIN } from "@/config/chainProfile";
import { parseWeb3AddressInput } from "@/lib/web3Address";

export interface CreateUrlPrefill {
  to?: string;
  amount?: string;
  presetMicroPersona?: string;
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
  const to = parsedAddr.ok ? parsedAddr.address : isHandle ? rawTo : undefined;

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

  return {
    to,
    amount,
    presetMicroPersona,
    hasDraft: false,
  };
}
