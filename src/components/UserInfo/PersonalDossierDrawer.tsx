"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { readRecentBills, type RecentBillRow } from "@/lib/recentBills";

export interface PassportDossierExport {
  schema: "tandabill-personal-dossier/v1";
  exportedAtIso: string;
  privacyDefault: "participants_only";
  zeroFeePolicy: string;
  identity: {
    username: string | null;
    walletAddress: string | null;
  };
  localRecentBillsCount: number;
  localRecentUsdcMicroTotal: string;
  localBills: Array<{
    billId: string;
    token: string;
    amount: string;
    seatsCount: number;
    createdAt: string;
  }>;
}

function parseDecimalToMicroUnits(rawAmount: string, decimals: number): bigint {
  const cleaned = rawAmount.trim();
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return BigInt(0);
  const parts = cleaned.split(".");
  const whole = parts[0] || "0";
  const frac = (parts[1] || "").slice(0, decimals).padEnd(decimals, "0");
  return BigInt(whole + frac);
}

export function buildPassportDossier({
  walletAddress,
  username,
  localBills,
  exportedAtIso = new Date().toISOString(),
}: {
  walletAddress: string | null;
  username: string | null;
  localBills: RecentBillRow[];
  exportedAtIso?: string;
}): PassportDossierExport {
  let usdcMicroTotal = BigInt(0);
  const bills = localBills.map((row) => {
    const token = (row.token || "USDC").toUpperCase();
    if (token === "USDC") {
      usdcMicroTotal += parseDecimalToMicroUnits(row.amount || "0", 6);
    }
    return {
      billId: row.bill_id,
      token,
      amount: row.amount || "0",
      seatsCount: Array.isArray(row.seats) ? row.seats.length : 0,
      createdAt: row.created_at || "",
    };
  });

  return {
    schema: "tandabill-personal-dossier/v1",
    exportedAtIso,
    privacyDefault: "participants_only",
    zeroFeePolicy: "$0.00 fee · USDC or WLD",
    identity: {
      username,
      walletAddress,
    },
    localRecentBillsCount: bills.length,
    localRecentUsdcMicroTotal: usdcMicroTotal.toString(),
    localBills: bills,
  };
}

export function PersonalDossierDrawer({
  walletAddress,
  username,
}: {
  walletAddress: string | null;
  username: string | null;
}) {
  const [localBills, setLocalBills] = useState<RecentBillRow[]>([]);
  const [statusMsg, setStatusMsg] = useState("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMsgRef = useRef("");

  useEffect(() => {
    setLocalBills(readRecentBills());
    let cancelled = false;
    const hydrateLive = async () => {
      if (!walletAddress) return;
      try {
        const res = await fetch(
          `/api/bills-for?live=1&address=${encodeURIComponent(walletAddress)}`,
        );
        if (!res.ok) return;
        const j = (await res.json()) as { bills?: unknown[] };
        if (cancelled || !Array.isArray(j.bills)) return;
        setLocalBills((prev) => {
          const seen = new Set(prev.map((b) => b.bill_id.toLowerCase()));
          const extra = (j.bills as Array<Record<string, unknown>>)
            .map((r) => ({
              bill_id: String(r.bill_id ?? r.user_op_hash ?? r.tx_hash ?? ""),
              creator: String(r.creator ?? ""),
              seats: Array.isArray(r.seats) ? (r.seats as string[]) : [],
              token: String(r.token ?? "USDC"),
              amount: String(r.amount ?? "0"),
              decimals: typeof r.decimals === "number" ? r.decimals : 6,
              created_at: String(r.created_at ?? ""),
            }))
            .filter((b) => b.bill_id && !seen.has(b.bill_id.toLowerCase()));
          return extra.length ? [...extra, ...prev] : prev;
        });
      } catch {
        /* live hydration is best-effort; local receipts stay authoritative */
      }
    };
    void hydrateLive();
    return () => {
      cancelled = true;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [walletAddress]);

  const announce = useCallback((msg: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const next = msg === lastMsgRef.current ? `${msg}\u00A0` : msg;
    lastMsgRef.current = next;
    setStatusMsg(next);
    timerRef.current = setTimeout(() => setStatusMsg(""), 2200);
  }, []);

  if (!walletAddress && !username) return null;

  const handleCopyJson = async () => {
    const payload = JSON.stringify(
      buildPassportDossier({ walletAddress, username, localBills }),
      null,
      2,
    );
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(payload);
        announce("Dossier JSON copied");
        return;
      }
    } catch {
      /* fallback below */
    }
    let ok = false;
    if (typeof document !== "undefined") {
      const prev = document.activeElement as HTMLElement | null;
      const ta = document.createElement("textarea");
      ta.value = payload;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
      document.body.append(ta);
      ta.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      } finally {
        ta.remove();
        prev?.focus({ preventScroll: true });
      }
    }
    announce(ok ? "Dossier JSON copied" : "Copy unavailable");
  };

  const handleDownloadJson = () => {
    const payload = JSON.stringify(
      buildPassportDossier({ walletAddress, username, localBills }),
      null,
      2,
    );
    try {
      const blob = new Blob([payload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "tandabill-personal-dossier.json";
      document.body.append(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      announce("Dossier JSON downloaded");
    } catch {
      announce("Download unavailable");
    }
  };

  return (
    <details
      data-testid="profile-personal-dossier"
      className="rounded-2xl border border-line bg-surface-2 px-4 py-3"
    >
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between rounded-lg text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
        <span>Personal Standing Dossier &amp; Local Receipts</span>
        <span className="text-xs font-medium text-slate-400">
          {localBills.length} saved
        </span>
      </summary>
      <div className="mt-2 flex flex-col gap-3 text-xs text-slate-300">
        <p className="leading-relaxed text-slate-400">
          Verified World Chain (480) splits sync automatically across any device
          (50 → 500,000+ scale); private split notes stay local to this device
          and participants only. Export your own record anytime.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="dossier-copy-json"
            onClick={() => void handleCopyJson()}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-sky-400/50 bg-sky-400/10 px-3.5 text-xs font-semibold text-sky-300 hover:bg-sky-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            Copy JSON
          </button>
          <button
            type="button"
            data-testid="dossier-export-json"
            onClick={handleDownloadJson}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-neutral-700 bg-neutral-900 px-3.5 text-xs font-semibold text-neutral-200 hover:border-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            Download JSON
          </button>
        </div>
        <span
          role="status"
          aria-live="polite"
          data-testid="dossier-status"
          className={`text-xs font-medium ${statusMsg ? "text-emerald-300" : "sr-only"}`}
        >
          {statusMsg}
        </span>
      </div>
    </details>
  );
}
