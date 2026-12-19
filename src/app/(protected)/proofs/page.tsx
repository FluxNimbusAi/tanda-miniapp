import Link from "next/link";
import type { Metadata } from "next";
import {
  AppTabShell,
  InstrumentCard,
  V3CompanionPill,
} from "@/components/v3/V3Primitives";
import { loadSnapshot } from "@/lib/snapshot";
import { settlementRows } from "@/lib/snapshot-view";
import { newestFirst } from "@/lib/feedSelector";
import { isCanaryHba } from "@/lib/u6Prb";
import { ROUTE_TITLES } from "@/lib/routeTitleMatrix";
import { CONFIG } from "@/lib/config";

export const metadata: Metadata = {
  title: ROUTE_TITLES.proofs,
  description:
    "Latest settled World Chain (480) escrow receipts on TandaBill.",
  openGraph: {
    title: ROUTE_TITLES.proofs,
    description:
      "Latest settled World Chain (480) escrow receipts on TandaBill.",
    url: "https://app.tandabill.world/proofs",
  },
  twitter: {
    card: "summary_large_image",
    title: ROUTE_TITLES.proofs,
    description:
      "Latest settled World Chain (480) escrow receipts on TandaBill.",
  },
};

export const dynamic = "force-dynamic";

const WLD_LOWER = "0x2cfc85d8e48f8eab294be644d9e25c3030863003";

function fmtAmount(raw: unknown, token?: string | null): string {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return "Settled";
  if ((token ?? "").toLowerCase() === WLD_LOWER) {
    return `${(n / 1e18).toFixed(2)} WLD`;
  }
  return `$${(n / 1e6).toFixed(2)} USDC`;
}

function shortAddr(addr: string): string {
  return addr.length > 14 ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : addr;
}

export default async function ProofsSummaryPage() {
  const snap = await loadSnapshot().catch(() => null);
  const billByLower = new Map(
    (snap?.bills ?? []).map((b) => [String(b.bill_address ?? "").toLowerCase(), b]),
  );
  const top3 = snap ? newestFirst(settlementRows(snap)).slice(0, 3) : [];

  return (
    <AppTabShell
      title="Proofs"
      subtitle="Latest settled receipts"
      mainTestId="proofs-summary-view"
    >
      <InstrumentCard ariaLabel="Latest Settled Receipts">
        <h2 className="mb-3 text-[16px] font-semibold text-[#F5F7FA]">
          Latest Settled Receipts
        </h2>
        {top3.length > 0 ? (
          <ul className="divide-y divide-white/[0.06]">
            {top3.map((row) => {
              const billId = String(row.bill_id ?? "");
              const meta = billByLower.get(billId.toLowerCase());
              const canary = Boolean(meta?.creator && isCanaryHba(meta.creator));
              const tx = row.tx_hash ? `${CONFIG.chains.explorerTxBase}${row.tx_hash}` : null;
              return (
                <li
                  key={`${billId}:${String(row.settlement_id ?? 0)}`}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/bills/${billId}`}
                        className="font-mono text-[14px] font-semibold text-[#F5F7FA] hover:text-[#38BDF8]"
                      >
                        {shortAddr(billId)}
                      </Link>
                      {canary ? (
                        <span className="inline-flex items-center gap-1.5 text-[12px] text-[#38BDF8]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#38BDF8]" aria-hidden="true" />
                          Protocol Canary
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[12px] tabular-nums text-[#94A0B8]">
                      {fmtAmount(row.total_amount ?? row.claimed_amount, meta?.token)}
                    </p>
                  </div>
                  {tx ? (
                    <a
                      href={tx}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-[12px] font-semibold text-[#38BDF8]"
                    >
                      Worldscan ↗
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[14px] text-[#94A0B8]">
            Settled receipts appear here as they finalize on-chain.
          </p>
        )}

        <div className="v3-divider mt-4 pt-2">
          <V3CompanionPill
            href="https://tandabill.world/proofs/"
            label="Open full Chain-480 explorer on tandabill.world ↗"
            testId="proofs-companion-pill"
          />
        </div>
      </InstrumentCard>
    </AppTabShell>
  );
}
