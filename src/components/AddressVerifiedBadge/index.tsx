"use client";

// WAVE V1-B (owner directive 2026-12-14, card t_9d121046, slice 3-2):
// passive Chain-480 AddressBook human-standing badge. Reads
// addressVerifiedUntil(wallet) on the World ID AddressBook
// (0x57b930D551e677CC36e2fA036Ae2fe8FdaE0330D — live eth_getCode bytecode
// verified on-chain 2026-12-14) through the same-origin read-only
// /api/chain-read proxy, so the read survives World App WebView CSP limits.
//
// FAIL-OPEN LAW (owner directive): unverified wallet, reverted call, absent
// function, proxy outage, or ANY error renders nothing and NEVER blocks,
// gates checkout, or gates claims. Enrichment only. The selector is computed
// from the function signature via viem (never a hardcoded guess), and the
// underlying verification truth stays the portal-derived verify-proof lane —
// this badge is a passive on-chain read, never an attestation source.
import { useEffect, useState } from "react";
import { encodeFunctionData, isAddress } from "viem";

const ADDRESS_BOOK_480 =
  "0x57b930D551e677CC36e2fA036Ae2fe8FdaE0330D" as const;

const ADDRESS_BOOK_ABI = [
  {
    type: "function",
    name: "addressVerifiedUntil",
    stateMutability: "view",
    inputs: [{ name: "wallet", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

export function AddressVerifiedBadge({
  wallet,
  enabled = true,
}: {
  wallet: string | null | undefined;
  /** Defers the chain-read while the host surface is busy (e.g. the trust
   *  showcase's mount-time scan is in flight) so the passive badge never
   *  competes for the surface's fetch lane. */
  enabled?: boolean;
}) {
  const [verifiedUntil, setVerifiedUntil] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    setVerifiedUntil(null);
    if (!enabled || !wallet || !isAddress(wallet)) return;
    (async () => {
      try {
        const data = encodeFunctionData({
          abi: ADDRESS_BOOK_ABI,
          functionName: "addressVerifiedUntil",
          args: [wallet],
        });
        const res = await fetch("/api/chain-read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "eth_call",
            params: [{ to: ADDRESS_BOOK_480, data }, "latest"],
          }),
        });
        if (!res.ok) return; // fail-open: no badge, no noise
        const json = (await res.json()) as { result?: unknown; error?: unknown };
        if (json.error || typeof json.result !== "string") return; // fail-open
        const raw = BigInt(json.result);
        if (raw <= BigInt(0)) return; // never verified -> nothing rendered
        const seconds = Number(raw);
        if (!Number.isFinite(seconds) || seconds <= 0) return;
        if (live) setVerifiedUntil(seconds);
      } catch {
        // fail-open: any failure renders nothing
      }
    })();
    return () => {
      live = false;
    };
  }, [wallet, enabled]);

  if (verifiedUntil === null) return null;
  const label = new Date(verifiedUntil * 1000).toISOString().slice(0, 10);
  return (
    <span
      data-testid="address-verified-badge"
      className="inline-flex items-center gap-1 rounded-full border border-emerald-500/50 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300"
      title="World ID AddressBook human-standing verification (passive, non-blocking)"
    >
      World ID verified until {label}
    </span>
  );
}