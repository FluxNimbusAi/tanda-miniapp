import { getAddress, isAddress, type Address } from "viem";

export type Web3AddressParseResult =
  | {
      ok: true;
      address: Address;
      format: "hex" | "erc3770" | "caip10" | "eip681";
    }
  | { ok: false; reason: "bad_checksum"; suggestedChecksum: Address }
  | { ok: false; reason: "wrong_chain" | "not_address" };

const WORLD_MAINNET_CHAIN_ID = 480;
const WORLD_480_PREFIXES = new Set(["wld", "wc", "world", "worldchain"]);
const WORLD_REHEARSAL_PREFIXES = new Set(["wcs", "wld", "wc", "world", "worldchain"]);

function validateHexAddress(
  hex: string,
):
  | { ok: true; address: Address }
  | { ok: false; reason: "bad_checksum"; suggestedChecksum: Address }
  | { ok: false; reason: "not_address" } {
  if (!/^0x[0-9a-fA-F]{40}$/.test(hex)) {
    return { ok: false, reason: "not_address" };
  }
  const body = hex.slice(2);
  if (body === body.toLowerCase() || body === body.toUpperCase()) {
    return { ok: true, address: getAddress("0x" + body.toLowerCase()) };
  }
  if (!isAddress(hex)) {
    return {
      ok: false,
      reason: "bad_checksum",
      suggestedChecksum: getAddress("0x" + body.toLowerCase()),
    };
  }
  return { ok: true, address: getAddress(hex) };
}

/**
 * Parses and validates EVM wallet inputs across raw hex, EIP-55 mixed-case
 * checksums, ERC-3770 chain-prefixed Safe addresses, CAIP-10 identifiers, and
 * EIP-681 payment/recipient QR URIs without throwing on malformed checksums.
 */
export function parseWeb3AddressInput(
  raw: string,
  activeChainId: number,
): Web3AddressParseResult {
  const s = (raw ?? "").trim();
  if (!s) return { ok: false, reason: "not_address" };

  if (/^0x[0-9a-fA-F]{40}$/.test(s)) {
    const res = validateHexAddress(s);
    return res.ok ? { ok: true, address: res.address, format: "hex" } : res;
  }

  const caip = s.match(/^eip155:(\d+):(0x[0-9a-fA-F]{40})$/i);
  if (caip) {
    if (Number(caip[1]) !== activeChainId) {
      return { ok: false, reason: "wrong_chain" };
    }
    const res = validateHexAddress(caip[2]);
    return res.ok ? { ok: true, address: res.address, format: "caip10" } : res;
  }

  if (/^ethereum:/i.test(s)) {
    const transfer = s.match(
      /^ethereum:(?:pay-)?0x[0-9a-fA-F]{40}(?:@(\d+))?\/transfer\?(.+)$/i,
    );
    if (transfer) {
      if (transfer[1] !== undefined && Number(transfer[1]) !== activeChainId) {
        return { ok: false, reason: "wrong_chain" };
      }
      const params = new URLSearchParams(transfer[2]);
      const recipient = (params.get("address") ?? "").trim();
      if (!recipient) return { ok: false, reason: "not_address" };
      const res = validateHexAddress(recipient);
      return res.ok ? { ok: true, address: res.address, format: "eip681" } : res;
    }

    const direct = s.match(
      /^ethereum:(?:pay-)?(0x[0-9a-fA-F]{40})(?:@(\d+))?(?:\?.*)?$/i,
    );
    if (direct) {
      if (direct[2] !== undefined && Number(direct[2]) !== activeChainId) {
        return { ok: false, reason: "wrong_chain" };
      }
      const res = validateHexAddress(direct[1]);
      return res.ok ? { ok: true, address: res.address, format: "eip681" } : res;
    }

    return { ok: false, reason: "not_address" };
  }

  const erc3770 = s.match(/^([a-z0-9-]+):(0x[0-9a-fA-F]{40})$/i);
  if (erc3770) {
    const prefix = erc3770[1].toLowerCase();
    const allowed =
      activeChainId === WORLD_MAINNET_CHAIN_ID
        ? WORLD_480_PREFIXES
        : WORLD_REHEARSAL_PREFIXES;
    if (!allowed.has(prefix)) {
      return { ok: false, reason: "wrong_chain" };
    }
    const res = validateHexAddress(erc3770[2]);
    return res.ok ? { ok: true, address: res.address, format: "erc3770" } : res;
  }

  return { ok: false, reason: "not_address" };
}
