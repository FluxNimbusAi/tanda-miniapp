import Link from "next/link";
import type { Metadata } from "next";
import { Page } from "@/components/PageLayout";
import { V3CompanionPill, V3Overline, V3TopBar } from "@/components/v3/V3Primitives";
import { loadSnapshot } from "@/lib/snapshot";
import { settlementRows } from "@/lib/snapshot-view";
import { newestFirst } from "@/lib/feedSelector";
import { isCanaryHba } from "@/lib/u6Prb";
import { ROUTE_TITLES } from "@/lib/routeTitleMatrix";
import { CONFIG } from "@/lib/config";

export const metadata: Metadata = {
  title: ROUTE_TITLES.proofs,
  description:
    "Verified World Chain Mainnet (480) escrow settlement proofs and on-chain pull receipts on TandaBill.",
  openGraph: {
    title: ROUTE_TITLES.proofs,
    description:
      "Verified World Chain Mainnet (480) escrow settlement proofs and pull receipts.",
    url: "https://app.tandabill.world/proofs",
  },
  twitter: {
    card: "summary_large_image",
    title: ROUTE_TITLES.proofs,
    description:
      "Verified World Chain Mainnet (480) escrow settlement proofs and on-chain pull receipts.",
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
  const top3 = snap
    ? newestFirst(settlementRows(snap)).slice(0, 3)
    : [];

  return (
    <Page>
      <Page.Header className="p-0">
        <V3TopBar
          title="Proofs"
          subtitle="Recent Verified Splits"
        />
      </Page.Header>
      <Page.Main className="overscroll-none">
        <div className="flex w-full flex-col pb-4" data-testid="proofs-summary-view">
          <V3Overline first>Recent Verified Proofs · World Chain 480</V3Overline>
          <section className="tb-v3-card" aria-label="Recent Verified Proofs">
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
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/bills/${billId}`}
                            className="font-mono text-[14px] font-semibold text-[#F8FAFC] hover:text-[#38BDF8]"
                          >
                            {shortAddr(billId)}
                          </Link>
                          {canary && (
                            <span className="rounded-full bg-[#38BDF8]/15 px-2 py-0.5 text-[10px] font-semibold text-[#38BDF8]">
                              Protocol Canary
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[12px] text-[#8B95A8] tabular-nums">
                          {fmtAmount(row.total_amount ?? row.claimed_amount, meta?.token)}
                        </p>
                      </div>
                      {tx && (
                        <a
                          href={tx}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[#38BDF8]"
                        >
                          Worldscan ↗
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[14px] text-[#8B95A8]">
                Settled Chain-480 receipts appear here as they finalize on-chain.
              </p>
            )}
          </section>

          <V3CompanionPill
            href="https://tandabill.world/proofs/"
            label="Explore All Chain-480 Proofs on tandabill.world/proofs ↗"
            testId="proofs-companion-pill"
          />
        </div>
      </Page.Main>
    </Page>
  );
}
