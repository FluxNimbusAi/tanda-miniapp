"use client";

// U5-P0 SAVE DESK (owner gm_20261213_nimbus_2252): turn /save into a working
// Live Chain-480 Reserve & Escrow Desk. Real USDC+WLD balances (viem readContract
// balanceOf — Direct-Truth posture, same RPC as WalletConnect), $10-$250 reserve
// chips, "Lock Reserve Into Protected Escrow ->" opens /create prefilled. 0% fee
// on principal. Roadmap (Phase 2-3) folds away. No yield/APY claims, 0 boosts.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createPublicClient, http, type Address } from "viem";
import { CHAIN } from "@/config/chainProfile";

const USDC = "0x79A02482A880bCE3F13e09Da970dC34db4CD24d1" as Address;
const WLD = "0x2cFc85d8E48F8EAB294be644d9E25C3030863003" as Address;
const client = createPublicClient({ transport: http(CHAIN.rpcUrl) });
const ERC20_BALANCE = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

const CHIPS = [10, 25, 50, 100, 250];

function fmt(raw: bigint | null, decimals: number): string {
  if (raw === null) return "—";
  const v = Number(raw) / 10 ** decimals;
  return v >= 1000 ? v.toLocaleString(undefined, { maximumFractionDigits: 0 }) : v.toFixed(2);
}

export function ReserveDesk({ address }: { address?: string | null }) {
  const router = useRouter();
  const [chip, setChip] = useState<number>(25);
  const [token, setToken] = useState<"USDC" | "WLD">("USDC");
  const [monthly, setMonthly] = useState<string>("");
  const [usdc, setUsdc] = useState<bigint | null>(null);
  const [wld, setWld] = useState<bigint | null>(null);

  const loadBalances = useCallback(async (addr: string) => {
    try {
      const [u, w] = await Promise.all([
        client.readContract({ address: USDC, abi: ERC20_BALANCE, functionName: "balanceOf", args: [addr as Address] }),
        client.readContract({ address: WLD, abi: ERC20_BALANCE, functionName: "balanceOf", args: [addr as Address] }),
      ]);
      setUsdc(u);
      setWld(w);
    } catch {
      // M5 posture: a failed read never blocks the desk — balances stay "—".
      setUsdc(null);
      setWld(null);
    }
  }, []);

  useEffect(() => {
    if (address) void loadBalances(address);
  }, [address, loadBalances]);

  return (
    <section
      data-testid="reserve-desk-section"
      className="mt-4 rounded-2xl border border-line bg-surface-2/60 p-4"
      aria-label="Reserve & Escrow Desk"
    >
      <div className="flex items-center gap-2">
        <span
          data-testid="desk-chain-badge"
          className="shrink-0 rounded-full border border-sky-500/50 px-2 py-0.5 text-[11px] font-medium text-sky-500"
        >
          {CHAIN.chipName}
        </span>
        <h2 className="text-sm font-bold text-foreground">Reserve &amp; Escrow Desk</h2>
      </div>

      {/* Live balances — real USDC + WLD, read-only */}
      <div data-testid="desk-balances" className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-slate-700/50 bg-background/60 p-3">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">USDC balance</p>
          <p data-testid="desk-usdc-balance" className="mt-1 text-base font-bold text-slate-100">{fmt(usdc, 6)}</p>
        </div>
        <div className="rounded-xl border border-slate-700/50 bg-background/60 p-3">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">WLD balance</p>
          <p data-testid="desk-wld-balance" className="mt-1 text-base font-bold text-slate-100">{fmt(wld, 18)}</p>
        </div>
      </div>
      {!address && (
        <p data-testid="desk-connect-hint" className="mt-2 text-[11px] opacity-70">
          Open in World App to load live USDC &amp; WLD balances.
        </p>
      )}

      {/* Token selector */}
      <div className="mt-4 flex gap-2" role="radiogroup" aria-label="Reserve token">
        {(["USDC","WLD"] as const).map((t) => (
          <button key={t} type="button" role="radio" aria-checked={token===t} data-testid={`desk-token-${t}`}
            onClick={() => setToken(t)}
            className={`min-h-[44px] rounded-full px-4 text-xs font-bold ${token===t?"border border-sky-500/60 bg-sky-500/15 text-sky-300":"border border-slate-600/60 bg-background text-slate-400"}`}>
            {t}
          </button>
        ))}
      </div>
      {/* Reserve chips $10-$250 */}
      <p className="mt-3 text-xs font-semibold text-slate-200">Choose a reserve amount</p>
      <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Reserve amount">
        {CHIPS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={chip === c}
            data-testid={`desk-chip-${c}`}
            onClick={() => setChip(c)}
            className={`min-h-[44px] rounded-full px-4 text-xs font-bold ${
              chip === c
                ? "border border-emerald-400/60 bg-emerald-400/15 text-emerald-300"
                : "border border-slate-600/60 bg-background text-slate-400"
            }`}
          >
            ${c}
          </button>
        ))}
      </div>

      {/* Lock Reserve Into Protected Escrow -> /create prefilled */}
      <button
        type="button"
        data-testid="desk-lock-escrow"
        onClick={() => router.push(`/create?amount=${chip}&token=${token}`)}
        className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-sky-500 px-4 text-sm font-bold text-white hover:bg-sky-400"
      >
        Lock Reserve Into Protected Escrow →
      </button>
      <p className="mt-2 text-[11px] opacity-70">
        0% fee on principal. Your reserve is held in protected escrow and settles in USDC or WLD.
        No yield, no APY, no paid boosts.
      </p>

      {/* Monthly Split-Buffer Calculator (logged-out friendly) */}
      <div data-testid="desk-split-buffer-calc" className="mt-4 rounded-xl border border-slate-700/50 bg-background/60 p-3">
        <p className="text-xs font-semibold text-slate-200">Monthly Split-Buffer Calculator</p>
        <p className="mt-1 text-[11px] opacity-70">Enter a monthly amount — we suggest a reserve buffer to lock into protected escrow.</p>
        <div className="mt-2 flex items-center gap-2">
          <input
            data-testid="desk-monthly-input"
            inputMode="decimal"
            value={monthly}
            onChange={(e) => setMonthly(e.target.value.replace(/[^0-9.]/g, ""))}
            placeholder="e.g. 300"
            aria-label="Monthly amount"
            className="min-h-[44px] w-28 rounded-lg border border-slate-600/60 bg-background px-3 text-sm text-foreground"
          />
          <span className="text-xs opacity-70">/ month</span>
        </div>
        {monthly && Number(monthly) > 0 && (
          <p data-testid="desk-buffer-suggestion" className="mt-2 text-xs text-slate-200">
            Suggested buffer: <strong>${Math.round(Number(monthly) * 0.5).toLocaleString("en-US")}</strong> in {token} — about half a month&apos;s spend held safely.
          </p>
        )}
        <button
          type="button"
          data-testid="desk-lock-buffer"
          disabled={!monthly || !(Number(monthly) > 0)}
          onClick={() => router.push(`/create?amount=${monthly ? Math.round(Number(monthly) * 0.5) : chip}&token=${token}`)}
          className={`mt-3 inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-4 text-sm font-bold ${monthly && Number(monthly) > 0 ? "bg-sky-500 text-white hover:bg-sky-400" : "cursor-not-allowed bg-neutral-800 text-neutral-500"}`}
        >
          Lock Into Protected Escrow →
        </button>
      </div>
      {/* Roadmap folds away — one <details> */}
      <details data-testid="desk-roadmap-details" className="mt-3">
        <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-xs font-semibold text-sky-400">
          Roadmap (Phase 2-3, planned)
        </summary>
        <div data-testid="desk-roadmap-panel" className="mt-2 space-y-2">
          <div className="rounded-xl border border-slate-700/50 bg-background/60 p-3">
            <p className="text-xs font-bold text-slate-100">Phase 2 — MultiSig Yield Routing</p>
            <p className="mt-1 text-[11px] opacity-70">Planned — not live. Zero paid yield boosts.</p>
          </div>
          <div className="rounded-xl border border-slate-700/50 bg-background/60 p-3">
            <p className="text-xs font-bold text-slate-100">Phase 3 — Community Distribution</p>
            <p className="mt-1 text-[11px] opacity-70">Planned — not live. $TANDA PoC credit, never a checkout fee.</p>
          </div>
        </div>
      </details>
    </section>
  );
}