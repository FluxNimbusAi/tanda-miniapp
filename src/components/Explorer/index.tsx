"use client";
// Read-Only Live Explorer & Identity Dossier:
//   GET /api/live-status           -> chain-first / indexer pipeline counts
//   GET /api/settlements?bill=&page= -> settlement summaries + lifecycle events
//   GET /api/seat-grants?bill=       -> verified-seat roster count
//   GET /api/hbs-standing?address=   -> qualitative TandaHBS standing statement
//   GET /api/bills-for?address=      -> public settlement trail for a wallet
//   GET usernames.worldcoin.org/api/v1/{handle_or_address} (via resolveHandle)
// HARD INVARIANTS:
//   1. Zero wallet or signing dependencies — strictly read-only UI.
//   2. GET-only network: this component never issues a mutating request.
//   3. Degrade, never error: offline / cache fallback + friendly copy.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CHAIN } from "@/config/chainProfile";
import { feedView, newestFirst } from "@/lib/feedSelector";
import {
  DEFAULT_DECIMALS,
  billDecimals,
  billTokenLabel,
  tokenAmount,
} from "@/lib/tokenFormat";
import { CONFIG } from "@/lib/config";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { loadSnapshot } from "@/lib/snapshot";
import { billRows, settlementRows, type SnapshotSettlementRow } from "@/lib/snapshot-view";
import type { Snapshot as ChainSnapshot } from "@/lib/snapshot";
import { isCanaryHba } from "@/lib/canaryHba";
import { normalizeHandle, resolveHandle } from "@/lib/worldUsernames";

type LiveStatus = {
  indexed?: boolean;
  chain_id?: number;
  bills_indexed?: number;
  bills_resolved?: number;
  seat_grants?: number;
  settlements?: number;
  verifications?: number;
  note?: string;
  source?: "live" | "cache" | "chain";
  as_of?: number;
  stale?: boolean;
};

type Feed = {
  bill?: string;
  total_settlements?: number;
  total_events?: number;
  settlements?: Record<string, unknown>[];
  events?: Record<string, unknown>[];
  seats?: Array<{ wallet?: string; active?: boolean }>;
  core?: { token?: string | null; bill_owner?: string | null };
  indexed?: boolean;
};

type Grants = { grants?: Record<string, { verified_at?: number }> };

type SeedBillMeta = {
  creator: string;
  seat_count: number;
  participants: string[];
  token: string | null;
};

type StandingReport = {
  schema?: string;
  address: string;
  worldUsername: string | null;
  worldHandle: string | null;
  chainId?: number;
  txCount480?: number | null;
  isContract?: boolean | null;
  verified?: boolean;
  degraded?: boolean;
  metrics?: {
    settledBills: number;
    refundedSelfRescues: number;
    openBills: number;
    distinctCounterparties: number;
  };
  band?: {
    id: string;
    label: string;
    humanCapUsdc: number;
    guestCapUsdc: number;
    nextBandId?: string;
    nextBandLabel?: string;
    progressPct?: number;
  };
  fairEscrowGuideline?: {
    verdict?: string;
    firstSplitSuggestionUsdc?: number;
  };
  backgroundCheck?: {
    entityType?: string;
    entityLabel?: string;
    activityMaturity?: string;
  };
  trustScore?: {
    score100: number;
    classification: string;
    classificationLabel: string;
  };
  twoPartScore?: {
    part1WalletUsage?: {
      score100: number;
      subcategories?: Array<{ id: string; label: string; score100: number; tier: string }>;
    };
    part2TandaBillUsage?: {
      status: string;
      score100: number;
      subcategories?: Array<{ id: string; label: string; score100: number; tier: string }>;
    };
  };
  internalRewards?: {
    compositeScore100: number;
    internalBand: string;
    riverStatus: string;
  };
  multichainScan?: {
    chainsActive: number;
    chainsScanned: number;
    totalVerifiedTxs: number;
  };
  trustBureauUrl?: string;
};

type DossierBill = {
  bill_id: string;
  status: string;
  counterparty?: string | null;
  counterparty_name?: string | null;
  amount_units?: string | number | null;
  token?: string | null;
  tx_hash?: string | null;
};

type WalletDossier = {
  address: string;
  username: string | null;
  standing: StandingReport | null;
  bills: DossierBill[];
};

type LedgerFilter = "all" | "mine" | "settled" | "rescued" | "open";

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;

const SNAP_KEY = "tanda.explorer.live-snapshot.v1";
const SNAP_MAX_AGE_S = 24 * 3600;
type Snapshot = { body: LiveStatus; savedAt: number };

const readSnapshot = (): Snapshot | null => {
  try {
    const raw = window.localStorage.getItem(SNAP_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw) as Snapshot;
    if (!snap || !snap.body || snap.body.indexed !== true) return null;
    const age = Math.floor(Date.now() / 1000) - Number(snap.savedAt);
    if (!Number.isFinite(age) || age < 0 || age > SNAP_MAX_AGE_S) return null;
    return { body: snap.body, savedAt: Number(snap.savedAt) };
  } catch {
    return null;
  }
};

const writeSnapshot = (body: LiveStatus): number => {
  const savedAt = Math.floor(Date.now() / 1000);
  try {
    window.localStorage.setItem(SNAP_KEY, JSON.stringify({ body, savedAt }));
  } catch {
    /* private mode: the snapshot is a bonus, never a dependency */
  }
  return savedAt;
};

const fmtUSDC = (units: unknown, decimals = DEFAULT_DECIMALS, symbol = "USDC"): string => {
  const raw = tokenAmount(units, decimals);
  if (raw === null) return "n/a";
  const trimmed = raw.includes(".") ? raw.replace(/0+$/, "").replace(/\.$/, "") : raw;
  return `${trimmed} ${symbol}`;
};

const fmtMoney = (units: unknown, decimals = DEFAULT_DECIMALS, symbol = "USDC"): string => {
  const s = fmtUSDC(units, decimals, symbol);
  if (s === "n/a") return s;
  const i = s.lastIndexOf(" ");
  const num = s.slice(0, i);
  const sym = s.slice(i);
  const [int, frac = ""] = num.split(".");
  return `${int}.${frac.padEnd(2, "0")}${sym}`;
};

const short = (v: unknown): string => {
  const s = String(v ?? "");
  return s.length > 16 ? `${s.slice(0, 10)}…${s.slice(-6)}` : s || "n/a";
};

const fmtAsOf = (sec: number): string =>
  new Date(sec * 1000).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const fmtAge = (sec: number): string => {
  const mins = Math.max(0, Math.round((Date.now() - sec * 1000) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  return hrs < 24 ? `${hrs}h ago` : `${Math.round(hrs / 24)}d ago`;
};

const deriveStatus = (r: Record<string, unknown>): string => {
  if (Number(r.refunded ?? 0) > 0) return "refunded";
  if (r.tx_hash) return "executed";
  if (r.fully_confirmed_at) return "fully_confirmed";
  return "initiated";
};

const statusBadgeTone = (st: string): string => {
  if (st === "executed" || st === "settled" || st === "paid out") {
    return "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
  }
  if (st === "refunded") {
    return "border border-amber-500/40 bg-amber-500/15 text-amber-300";
  }
  return "border border-sky-500/40 bg-sky-500/15 text-sky-300";
};

const Chip = ({ label, value }: { label: string; value: string }) => (
  <span className="inline-flex items-center gap-1.5 text-slate-300">
    <span>{label}:</span>
    <strong className="font-semibold text-sky-400 tabular-nums">{value}</strong>
  </span>
);

function buildSeedMeta(snap: ChainSnapshot): Record<string, SeedBillMeta> {
  const meta: Record<string, SeedBillMeta> = {};
  for (const b of snap.bills ?? []) {
    const id = String(b.bill_address ?? "").toLowerCase();
    if (!id) continue;
    const creator = String(b.creator ?? "").toLowerCase();
    const legAddrs = (b.legs ?? [])
      .map((l) => String(l.who ?? "").toLowerCase())
      .filter((w) => ADDR_RE.test(w));
    const participants = Array.from(
      new Set([creator, ...legAddrs].filter((w) => ADDR_RE.test(w))),
    );
    meta[id] = {
      creator,
      seat_count: Number(b.seat_count ?? participants.length ?? 0),
      participants,
      token: b.token ?? null,
    };
  }
  return meta;
}

function parseSeedStamp(snap: ChainSnapshot): number {
  const g = Date.parse(snap.generated_at);
  return Number.isNaN(g) ? 0 : Math.round(g / 1000);
}

export const LiveExplorer = ({
  viewerAddress = null,
  viewerUsername = null,
  initialSnapshot = null,
}: {
  viewerAddress?: string | null;
  viewerUsername?: string | null;
  initialSnapshot?: ChainSnapshot | null;
} = {}) => {
  const pathname = usePathname();
  const isEmbeddedOnCreate = Boolean(pathname?.startsWith("/create"));
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [bill, setBill] = useState("");
  const [feed, setFeed] = useState<Feed | null>(null);
  const [seatCount, setSeatCount] = useState<number | null>(null);
  const [walletDossier, setWalletDossier] = useState<WalletDossier | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [showAllBills, setShowAllBills] = useState(false);
  const [filter, setFilter] = useState<LedgerFilter>("all");
  const [seedRows, setSeedRows] = useState<Array<{ bill_id: string; status: string }> | null>(
    () => (initialSnapshot ? billRows(initialSnapshot) : null),
  );
  const [seedSettlements, setSeedSettlements] = useState<SnapshotSettlementRow[] | null>(
    () => (initialSnapshot ? settlementRows(initialSnapshot) : null),
  );
  const [seedMetaByBill, setSeedMetaByBill] = useState<Record<string, SeedBillMeta>>(
    () => (initialSnapshot ? buildSeedMeta(initialSnapshot) : {}),
  );
  const [handles, setHandles] = useState<Record<string, string>>({});
  const [seedStamp, setSeedStamp] = useState<number | null>(
    () => (initialSnapshot ? parseSeedStamp(initialSnapshot) : null),
  );
  const [seedLoading, setSeedLoading] = useState<boolean>(() => !initialSnapshot);
  const [, setRetries] = useState(0);

  const searchInputId = useId();
  const searchErrorId = useId();
  const resultsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const probe = (attempt: number) => {
      fetch("/api/live-status")
        .then((r) => r.json())
        .then((b: LiveStatus) => {
          if (!alive) return;
          setStatus(b);
          if (b.indexed) {
            setSnapshot({ body: b, savedAt: writeSnapshot(b) });
            setRetries(0);
          } else {
            const snap = readSnapshot();
            setSnapshot(snap);
            if (!snap && attempt < 3) {
              timer = setTimeout(() => probe(attempt + 1), 4000 + attempt * 4000);
              setRetries(attempt + 1);
            }
          }
        })
        .catch(() => {
          if (!alive) return;
          setStatus({ indexed: false });
          const snap = readSnapshot();
          setSnapshot(snap);
          if (!snap && attempt < 3) {
            timer = setTimeout(() => probe(attempt + 1), 4000 + attempt * 4000);
            setRetries(attempt + 1);
          }
        });
    };
    probe(1);
    void loadSnapshot()
      .then((snap: ChainSnapshot | null) => {
        if (!alive || !snap) return;
        setSeedRows(billRows(snap));
        setSeedSettlements(settlementRows(snap));
        setSeedMetaByBill(buildSeedMeta(snap));
        const g = Date.parse(snap.generated_at);
        setSeedStamp(Number.isNaN(g) ? 0 : Math.round(g / 1000));
      })
      .finally(() => {
        if (alive) setSeedLoading(false);
      });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const ordered: string[] = [];
    const seen = new Set<string>();
    const add = (addr: string) => {
      const lower = addr.toLowerCase();
      if (!ADDR_RE.test(lower) || seen.has(lower)) return;
      seen.add(lower);
      ordered.push(lower);
    };
    if (viewerAddress) add(viewerAddress);
    for (const meta of Object.values(seedMetaByBill)) {
      add(meta.creator);
    }
    for (const meta of Object.values(seedMetaByBill)) {
      for (const p of meta.participants) add(p);
    }
    const targets = ordered.slice(0, 6);
    if (targets.length === 0) return;

    let alive = true;
    void fetch(`/api/usernames?addresses=${encodeURIComponent(targets.join(","))}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ usernames?: Record<string, string> }>) : null))
      .then((body) => {
        if (!alive || !body?.usernames) return;
        const next: Record<string, string> = {};
        for (const [k, uname] of Object.entries(body.usernames)) {
          if (typeof uname === "string" && uname.length > 0) {
            next[k.toLowerCase()] = uname;
          }
        }
        if (Object.keys(next).length > 0) {
          setHandles((prev) => ({ ...prev, ...next }));
        }
      })
      .catch(() => {
        /* fail-soft: roster renders short 0x wallets cleanly */
      });
    return () => {
      alive = false;
    };
  }, [seedMetaByBill, viewerAddress]);

  const scrollResultsIntoView = useCallback(() => {
    const el = resultsRef.current;
    if (!el || typeof el.scrollIntoView !== "function") return;
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
  }, []);

  const lookup = useCallback(
    async (raw: string, opts?: { scrollToResult?: boolean }) => {
      const trimmed = raw.trim();
      setError("");
      setFeed(null);
      setSeatCount(null);
      setWalletDossier(null);

      const looksHex = /^0x/i.test(trimmed);
      const isAddr = ADDR_RE.test(trimmed);
      const norm = !looksHex ? normalizeHandle(trimmed) : null;

      if (!trimmed || (!isAddr && !norm)) {
        setError("Enter a World @username, a 0x wallet, or a 0x bill address.");
        return;
      }

      setPending(true);
      try {
        if (!isAddr && norm) {
          const rec = await Promise.resolve(resolveHandle(norm));
          if (!rec) {
            setError(`No World username found for @${norm}.`);
            return;
          }
          const targetAddr = rec.address.toLowerCase();
          const [standingRes, billsRes] = await Promise.all([
            fetch(`/api/hbs-standing?address=${encodeURIComponent(targetAddr)}`)
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null),
            fetch(`/api/bills-for?address=${encodeURIComponent(targetAddr)}&live=1`)
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null),
          ]);
          const standing =
            standingRes && typeof standingRes === "object" && "address" in standingRes
              ? (standingRes as StandingReport)
              : null;
          const bills = Array.isArray((billsRes as { bills?: unknown[] } | null)?.bills)
            ? ((billsRes as { bills: DossierBill[] }).bills)
            : [];
          setHandles((prev) => ({ ...prev, [targetAddr]: rec.username }));
          setWalletDossier({
            address: rec.address,
            username: rec.username,
            standing,
            bills,
          });
          if (opts?.scrollToResult) scrollResultsIntoView();
          return;
        }

        const a = trimmed.toLowerCase();
        const [f, g] = (await Promise.all([
          fetch(`/api/settlements?bill=${a}&page=1`).then((r) => r.json()),
          fetch(`/api/seat-grants?bill=${a}`).then((r) => r.json()),
        ])) as [Feed, Grants];

        const isKnownBill =
          (f?.settlements?.length ?? 0) > 0 ||
          (f?.events?.length ?? 0) > 0 ||
          (f?.seats?.length ?? 0) > 0 ||
          Object.keys(g?.grants ?? {}).length > 0 ||
          (seedRows ?? []).some((r) => r.bill_id.toLowerCase() === a);

        if (isKnownBill) {
          setFeed({ ...f, bill: f?.bill ?? a });
          setSeatCount(Object.keys(g?.grants ?? {}).length);
          if (opts?.scrollToResult) scrollResultsIntoView();
          return;
        }

        const [unameRes, standingRes, billsRes] = await Promise.all([
          fetch(`/api/usernames?addresses=${encodeURIComponent(a)}`)
            .then((r) => (r.ok ? (r.json() as Promise<{ usernames?: Record<string, string> }>) : null))
            .catch(() => null),
          fetch(`/api/hbs-standing?address=${encodeURIComponent(a)}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          fetch(`/api/bills-for?address=${encodeURIComponent(a)}&live=1`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ]);
        const standing =
          standingRes && typeof standingRes === "object" && "address" in standingRes
            ? (standingRes as StandingReport)
            : null;
        const bills = Array.isArray((billsRes as { bills?: unknown[] } | null)?.bills)
          ? ((billsRes as { bills: DossierBill[] }).bills)
          : [];
        const resolvedUsername =
          unameRes?.usernames?.[a] ?? standing?.worldUsername ?? null;
        if (resolvedUsername) {
          setHandles((prev) => ({ ...prev, [a]: resolvedUsername }));
        }
        setWalletDossier({
          address: a,
          username: resolvedUsername,
          standing,
          bills,
        });
        if (opts?.scrollToResult) scrollResultsIntoView();
      } catch {
        setError("Ledger read unavailable: try again shortly.");
      } finally {
        setPending(false);
      }
    },
    [scrollResultsIntoView, seedRows],
  );

  const settlementView = feedView(feed?.settlements);
  const feedBill = (feed as { core?: { token?: string | null } } | null)?.core ?? null;
  const feedDec = billDecimals(feedBill);
  const feedSym = billTokenLabel(feedBill);
  const money = (u: unknown) => fmtMoney(u, feedDec, feedSym);
  const moneyOf = (u: unknown, token?: string | null) => {
    const src = token ? { token } : null;
    return fmtMoney(u, billDecimals(src), billTokenLabel(src));
  };
  const eventView = feedView(feed?.events);
  const rows = settlementView.shown;
  const events = eventView.shown;

  const cached =
    status !== null && !status.indexed
      ? status.source === "cache" && typeof status.as_of === "number"
        ? { body: status as LiveStatus, stamp: status.as_of }
        : snapshot
          ? { body: snapshot.body, stamp: snapshot.savedAt }
          : null
      : null;

  const data = cached && !status?.indexed ? cached.body : status;
  const seedBillsTotal = seedRows?.length ?? null;
  const seedSettlementsTotal = seedSettlements?.length ?? null;
  const billsTotal = data?.bills_indexed != null || seedBillsTotal != null
    ? Math.max(data?.bills_indexed ?? 0, seedBillsTotal ?? 0)
    : undefined;
  const settlementsTotal = data?.settlements ?? seedSettlementsTotal;
  const settledDisplayTotal = data?.bills_resolved ?? settlementsTotal;
  const chip = (v: number | null | undefined): string =>
    v === null || v === undefined || Number.isNaN(v) ? "n/a" : String(v);

  const viewerLower = viewerAddress ? viewerAddress.toLowerCase() : null;

  const settledAmountByBill = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of seedSettlements ?? []) {
      const id = String(s.bill_id ?? "").toLowerCase();
      if (!id) continue;
      map.set(id, (map.get(id) ?? 0) + Number(s.amount_units || 0));
    }
    return map;
  }, [seedSettlements]);

  const defaultRecent = seedRows ? newestFirst(seedRows).slice(0, 5) : null;
  const recentBills = useMemo(() => {
    if (!seedRows) return null;
    if (filter === "all") {
      return showAllBills ? newestFirst(seedRows) : defaultRecent;
    }
    return newestFirst(seedRows).filter((row) => {
      const settled = settledAmountByBill.get(row.bill_id) ?? 0;
      const meta = seedMetaByBill[row.bill_id];
      if (filter === "mine") {
        return !!viewerLower && !!meta && meta.participants.includes(viewerLower);
      }
      if (filter === "settled") {
        return row.status === "executed" && settled > 0;
      }
      if (filter === "rescued") {
        return row.status === "refunded";
      }
      return (
        row.status !== "refunded" &&
        row.status !== "expired_unfunded" &&
        !(row.status === "executed" && settled > 0)
      );
    });
  }, [defaultRecent, filter, seedMetaByBill, seedRows, settledAmountByBill, showAllBills, viewerLower]);

  const quickPicks = useMemo(() => {
    const picks: Array<{ label: string; query: string; group: "wallet" | "escrow" }> = [];
    if (viewerAddress) {
      picks.push({
        group: "wallet",
        label: "My Standing & Splits",
        query: viewerUsername ? `@${viewerUsername.replace(/^@+/, "")}` : viewerAddress,
      });
    }
    if (seedRows && seedRows.length > 0) {
      const ordered = newestFirst(seedRows);
      const latestPaidOut = ordered.find(
        (r) => r.status === "executed" && (settledAmountByBill.get(r.bill_id) ?? 0) > 0,
      );
      if (latestPaidOut) {
        picks.push({ group: "escrow", label: "Latest Paid Out", query: latestPaidOut.bill_id });
      }
      const wldSplit = ordered.find((r) => {
        const settledAmt = settledAmountByBill.get(r.bill_id) ?? 0;
        if (settledAmt <= 0) return false;
        const tok =
          seedSettlements?.find((s) => String(s.bill_id ?? "").toLowerCase() === r.bill_id)?.token ??
          seedMetaByBill[r.bill_id]?.token ??
          null;
        return billTokenLabel(tok ? { token: tok } : null) !== "USDC";
      });
      if (wldSplit && wldSplit.bill_id !== latestPaidOut?.bill_id) {
        picks.push({ group: "escrow", label: "WLD Split", query: wldSplit.bill_id });
      } else if (wldSplit && !picks.some((p) => p.label === "WLD Split")) {
        picks.push({ group: "escrow", label: "WLD Split", query: wldSplit.bill_id });
      }
      const refundedBill = ordered.find((r) => r.status === "refunded");
      if (refundedBill) {
        picks.push({ group: "escrow", label: "72h Self-Rescue", query: refundedBill.bill_id });
      }
    }
    return picks;
  }, [seedMetaByBill, seedRows, seedSettlements, settledAmountByBill, viewerAddress, viewerUsername]);

  const seedAgeTag =
    seedStamp === null
      ? ""
      : seedStamp === 0
        ? "Synced ledger build"
        : `Synced ${fmtAge(seedStamp)}`;

  const filterOptions: Array<{ key: LedgerFilter; label: string }> = [
    { key: "all", label: "All" },
    ...(viewerAddress ? [{ key: "mine" as const, label: "My Splits" }] : []),
    { key: "settled", label: "Paid Out" },
    { key: "rescued", label: "72h Rescued" },
    { key: "open", label: "Open" },
  ];

  const dossierLabel = walletDossier
    ? walletDossier.username
      ? `@${walletDossier.username}`
      : short(walletDossier.address)
    : "";

  return (
    <div className="mt-3 mx-auto flex w-full flex-col gap-5 pt-1 pb-6">
      <header className="grid gap-1">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-500">
          TandaBill · read-only live explorer
        </p>
        {isEmbeddedOnCreate ? (
          <h2
            className="font-semibold text-foreground"
            style={{ fontSize: "clamp(1.5rem, 6vw, 2.1rem)", lineHeight: 1.15 }}
          >
            Funded means funded. Watch it happen.
          </h2>
        ) : (
          <h1
            className="font-semibold text-foreground"
            style={{ fontSize: "clamp(1.5rem, 6vw, 2.1rem)", lineHeight: 1.15 }}
          >
            Funded means funded. Watch it happen.
          </h1>
        )}
        <p className="text-sm text-slate-300">
          Verified {CHAIN.displayName} receipts.{" "}
          {status?.indexed
            ? "Live on World Chain."
            : cached
              ? `Updated ${fmtAge(cached.stamp)}.`
              : "Refreshed as reads land."}{" "}
          {!viewerAddress && "No wallet, no login. Receipts only."}
        </p>
      </header>

      <section
        aria-label="Ledger status"
        className="flex flex-wrap gap-2 text-xs"
      >
        <Chip label="World Chain" value={chip(data?.chain_id ?? CHAIN.chainId)} />
        <Chip label="bills" value={chip(billsTotal)} />
        <Chip label="settled" value={chip(settledDisplayTotal)} />
      </section>

      {cached && (
        <p className="text-xs text-slate-400">
          The live ledger read could not be reached: numbers above are the
          last known-good snapshot from {fmtAsOf(cached.stamp)}.
        </p>
      )}

      <search
        aria-label="Search bills, wallets, or World usernames"
        data-testid="explorer-quick-card"
        className="grid gap-2 rounded-xl border border-slate-800 bg-[#0F172A] p-3 sm:p-4"
      >
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Quick inspect · public chain reads
        </p>
        <p className="text-xs leading-relaxed text-slate-400">
          Looks up public World Chain wallets & escrow contracts, never &quot;My Transactions&quot;.
        </p>
        {quickPicks.length > 0 && (
          <div
            data-testid="explorer-quick-picks"
            className="mt-1 flex flex-col gap-2"
          >
            {(["wallet", "escrow"] as const).map((g) => {
              const groupPicks = quickPicks.filter((p) => p.group === g);
              if (groupPicks.length === 0) return null;
              return (
                <div key={g} className="flex flex-col gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {g === "wallet" ? "Wallet" : "Escrow Bill Contract"}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {groupPicks.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        data-tap-tight
                        disabled={pending}
                        onClick={() => {
                          setBill(p.query);
                          void lookup(p.query);
                        }}
                        className="min-h-[36px] rounded-lg border border-slate-700/70 bg-slate-900/70 px-3 text-xs font-medium text-slate-200 disabled:opacity-40"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <form
          className="z-10 flex flex-col gap-2 bg-[#090B10] py-2 max-sm:flex-row max-sm:items-center sm:flex-row sm:items-center"
          onSubmit={(e) => {
            e.preventDefault();
            void lookup(bill);
          }}
        >
          <label htmlFor={searchInputId} className="sr-only">
            Search by World username, wallet address, or bill address
          </label>
          <input
            id={searchInputId}
            type="search"
            name="q"
            value={bill}
            onChange={(e) => {
              setBill(e.target.value);
              if (error) setError("");
            }}
            placeholder="@handle, wallet 0x, or bill 0x"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? searchErrorId : undefined}
            className="tb-input min-w-0 flex-1 rounded-lg border px-3 py-2 text-base sm:text-sm"
          />
          <button
            type="submit"
            disabled={pending}
            data-tb-zima
            className="shrink-0 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold text-[#0a0b10] disabled:opacity-40"
          >
            {pending ? "Searching…" : "Search"}
          </button>
        </form>
      </search>

      <div ref={resultsRef} className="grid gap-4">
        {error && (
          <p id={searchErrorId} role="alert" className="text-sm text-rose-400">
            {error}
          </p>
        )}

        {walletDossier && (
          <section
            data-testid="explorer-wallet-dossier"
            aria-label="Identity and standing dossier"
            className="grid gap-3 rounded-2xl border border-card-edge/50 bg-surface p-4 text-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="grid gap-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-foreground">
                    {dossierLabel}
                  </h2>
                  {viewerLower &&
                    walletDossier.address.toLowerCase() === viewerLower && (
                      <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                        You
                      </span>
                    )}
                </div>
                <p className="font-mono text-xs text-slate-400">
                  {short(walletDossier.address)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`${CHAIN.explorerBase}/address/${walletDossier.address}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] items-center rounded-lg px-2 text-xs font-semibold text-sky-400 underline underline-offset-2"
                >
                  Worldscan ↗
                </a>
                <button
                  type="button"
                  data-tap-tight
                  onClick={() => {
                    setWalletDossier(null);
                    setError("");
                  }}
                  className="min-h-[36px] rounded-lg px-2.5 text-xs font-semibold"
                >
                  Clear
                </button>
              </div>
            </div>

            {walletDossier.standing?.band && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                  {walletDossier.standing.band.id} · {walletDossier.standing.band.label}
                </span>
                {typeof walletDossier.standing.trustScore?.score100 === "number" && (
                  <span
                    data-testid="explorer-trust-score-pill"
                    className="rounded-full border border-sky-500/45 bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold text-sky-300 tabular-nums"
                  >
                    Wallet Trust {walletDossier.standing.trustScore.score100}/100
                    {walletDossier.standing.multichainScan
                      ? ` · ${walletDossier.standing.multichainScan.chainsActive}/${walletDossier.standing.multichainScan.chainsScanned} chains`
                      : ""}
                  </span>
                )}
                {walletDossier.standing.internalRewards && (
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300 tabular-nums">
                    $TANDA {walletDossier.standing.internalRewards.compositeScore100}/100 ({walletDossier.standing.internalRewards.internalBand})
                  </span>
                )}
                <span className="text-xs text-slate-300 tabular-nums">
                  comfort up to {walletDossier.standing.band.humanCapUsdc.toLocaleString("en-US")} USDC
                </span>
                {walletDossier.standing.backgroundCheck?.entityLabel && (
                  <span className="text-xs text-slate-400">
                    · {walletDossier.standing.backgroundCheck.entityLabel}
                  </span>
                )}
              </div>
            )}

            {walletDossier.standing?.metrics && (
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-line bg-background/60 p-3 text-center text-xs">
                <div>
                  <p className="text-slate-400">Settled bills</p>
                  <p className="mt-0.5 text-sm font-semibold text-sky-400 tabular-nums">
                    {walletDossier.standing.metrics.settledBills}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Counterparties</p>
                  <p className="mt-0.5 text-sm font-semibold text-sky-400 tabular-nums">
                    {walletDossier.standing.metrics.distinctCounterparties}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Open bills</p>
                  <p className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                    {walletDossier.standing.metrics.openBills}
                  </p>
                </div>
              </div>
            )}

            {walletDossier.standing?.twoPartScore?.part1WalletUsage &&
              walletDossier.standing?.twoPartScore?.part2TandaBillUsage && (
                <div
                  data-testid="explorer-twopart-dossier"
                  className="grid grid-cols-1 gap-2 rounded-xl border border-sky-500/25 bg-background/50 p-3 text-xs sm:grid-cols-2"
                >
                  <div>
                    <div className="flex items-center justify-between font-semibold text-sky-300">
                      <span>Part I · Multi-Chain</span>
                      <span className="font-mono">
                        {walletDossier.standing.twoPartScore.part1WalletUsage.score100}/100
                      </span>
                    </div>
                    <div className="mt-1.5 space-y-1 text-[11px] text-slate-300">
                      {(walletDossier.standing.twoPartScore.part1WalletUsage.subcategories ?? []).map((s) => (
                        <div key={s.id} className="flex justify-between gap-2">
                          <span>{s.label}</span>
                          <span className="font-mono">{s.score100}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between font-semibold text-emerald-300">
                      <span>Part II · TandaBill Coop</span>
                      <span className="font-mono">
                        {walletDossier.standing.twoPartScore.part2TandaBillUsage.score100}/100
                      </span>
                    </div>
                    <div className="mt-1.5 space-y-1 text-[11px] text-slate-300">
                      {(walletDossier.standing.twoPartScore.part2TandaBillUsage.subcategories ?? []).map((s) => (
                        <div key={s.id} className="flex justify-between gap-2">
                          <span>{s.label}</span>
                          <span className="font-mono">{s.score100}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <a
                href={
                  walletDossier.standing?.trustBureauUrl ??
                  `/trust/${encodeURIComponent(dossierLabel)}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[36px] items-center font-semibold text-sky-400 underline underline-offset-2"
              >
                Full TandaHBS Report ↗
              </a>
              <Link
                href={`/create?draft=${encodeURIComponent(
                  JSON.stringify({ seats: [walletDossier.address] }),
                )}`}
                className="inline-flex min-h-[36px] items-center rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 font-semibold text-sky-300"
              >
                Draft split with {dossierLabel} →
              </Link>
            </div>

            <div className="grid gap-2 border-t border-line pt-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Public splits ({walletDossier.bills.length})
              </p>
              {walletDossier.bills.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No public splits indexed for {dossierLabel} yet.
                </p>
              ) : (
                <ol className="grid gap-2">
                  {walletDossier.bills.slice(0, 8).map((b) => {
                    const peerAddr = b.counterparty?.toLowerCase() ?? "";
                    const peerHandle = peerAddr ? handles[peerAddr] : undefined;
                    const peerLabel =
                      b.counterparty_name ||
                      (peerHandle ? `@${peerHandle}` : peerAddr ? short(peerAddr) : null);
                    return (
                      <li key={b.bill_id}>
                        <Link
                          href={`/bills/${b.bill_id}`}
                          className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-line bg-background/60 px-3 py-2 text-xs hover:border-card-edge/50"
                        >
                          <div className="grid gap-0.5">
                            <span className="font-semibold text-foreground tabular-nums">
                              {b.amount_units != null
                                ? moneyOf(b.amount_units, b.token)
                                : "Split receipt"}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {short(b.bill_id)}
                              {peerLabel ? ` · with ${peerLabel}` : ""}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusBadgeTone(
                                String(b.status ?? "").toLowerCase(),
                              )}`}
                            >
                              {b.status}
                            </span>
                            <span aria-hidden className="text-sky-400">
                              →
                            </span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </section>
        )}

        {feed && (
          <section className="grid gap-3 rounded-2xl border border-card-edge/50 bg-surface p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="grid gap-0.5">
                <h2 className="text-lg font-semibold text-foreground">
                  Settlements for {short(feed.bill)}
                </h2>
                <p className="text-xs text-slate-400">
                  {settlementView.total}{" "}
                  {settlementView.total === 1 ? "settlement" : "settlements"}
                  {settlementView.capped ? `: showing newest ${rows.length}` : ""} ·{" "}
                  {eventView.total}{" "}
                  {eventView.total === 1 ? "lifecycle event" : "lifecycle events"}
                  {eventView.capped ? `: showing newest ${events.length}` : ""}
                  {seatCount !== null &&
                    ` · ${seatCount} ${seatCount === 1 ? "verified seat" : "verified seats"}`}
                </p>
              </div>
              <button
                type="button"
                data-tap-tight
                onClick={() => {
                  setFeed(null);
                  setSeatCount(null);
                }}
                className="min-h-[36px] rounded-lg px-2.5 text-xs font-semibold"
              >
                Clear
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <Link
                href={`/bills/${feed.bill ?? bill}`}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 font-semibold text-sky-300"
              >
                Open interactive bill receipt →
              </Link>
              <a
                href={`${CHAIN.explorerBase}/address/${feed.bill ?? bill}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center font-semibold text-sky-400 underline underline-offset-2"
              >
                Contract on Worldscan ↗
              </a>
            </div>

            {rows.length === 0 && (
              <p className="text-sm text-slate-300">
                No settlements recorded for this bill yet: the ledger stays empty
                until funds move.
              </p>
            )}
            {rows.map((r, i) => {
              const st = deriveStatus(r);
              return (
                <article
                  key={String(r.settlement_id ?? i)}
                  className="grid gap-1.5 rounded-xl border border-line bg-surface p-4 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-foreground">
                      Settlement {String(r.settlement_id ?? i)}
                    </p>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeTone(st)}`}
                    >
                      {st}
                    </span>
                  </div>
                  <p className="text-slate-200 tabular-nums">
                    Total escrowed: {money(r.total_amount)}
                  </p>
                  {r.tx_hash ? (
                    <p className="font-mono text-xs text-slate-300">
                      Execute tx:{" "}
                      <a
                        href={`${CONFIG.chains.explorerTxBase}${String(r.tx_hash)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[44px] items-center gap-1 text-sky-400 !underline decoration-sky-500/50 underline-offset-2 hover:underline"
                      >
                        {short(r.tx_hash)} on Worldscan →
                      </a>
                    </p>
                  ) : null}
                  {r.claimed_count !== undefined && (
                    <p className="text-xs text-slate-300 tabular-nums">
                      Claimed: {String(r.claimed_count)}{" "}
                      {Number(r.claimed_count) === 1 ? "seat" : "seats"} ·{" "}
                      {money(r.claimed_amount)}
                    </p>
                  )}
                </article>
              );
            })}
          </section>
        )}

        {events.length > 0 && (
          <section className="grid gap-2 rounded-2xl border border-line bg-surface p-4">
            <h2 className="text-lg font-semibold text-foreground">
              Bill lifecycle readback
            </h2>
            <ol className="grid gap-1.5 text-xs">
              {events.map((ev, i) => (
                <li key={i} className="flex flex-wrap gap-2 text-slate-300">
                  <span className="text-slate-400 tabular-nums">#{i + 1}</span>
                  <span className="font-semibold text-foreground">{String(ev.event)}</span>
                  <span className="text-slate-400 tabular-nums">
                    block {String(ev.block)}
                    {ev.seat_id != null ? ` · seat ${String(ev.seat_id)}` : ""}
                    {ev.amount != null ? ` · ${money(ev.amount)}` : ""} · tx{" "}
                    {short(ev.tx_hash)}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      {recentBills && (() => {
        const settledInViewCount = recentBills.filter(
          (row) => row.status === "executed" && (settledAmountByBill.get(row.bill_id) ?? 0) > 0,
        ).length;
        return (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold text-foreground">
            Recent activity · showing {recentBills.length} of {billsTotal ?? recentBills.length} bills · {settledInViewCount} settled in view
          </h2>
          <p className="text-xs text-slate-400">
            The real ledger on {CHAIN.displayName}. Each card shows what
            settled, how many seats moved, and how fresh this read is.
          </p>

          <div
            data-testid="explorer-filter-bar"
            role="group"
            aria-label="Filter recent activity"
            className="flex flex-wrap gap-2"
          >
            {filterOptions.map((opt) => (
              <button
                key={opt.key}
                type="button"
                data-tap-tight
                aria-pressed={filter === opt.key}
                onClick={() => setFilter(opt.key)}
                className="min-h-[36px] rounded-lg px-3 text-xs font-semibold"
              >
                {opt.label}
              </button>
            ))}
          </div>

          {recentBills.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface p-4 text-xs text-slate-400">
              <p>No bills match this filter yet.</p>
              <button
                type="button"
                data-tap-tight
                onClick={() => setFilter("all")}
                className="mt-2 min-h-[36px] rounded-lg px-3 text-xs font-semibold"
              >
                Show all bills
              </button>
            </div>
          ) : (
            <ol className="grid gap-2.5 text-xs">
              {recentBills.map((row) => {
                const kids = newestFirst(
                  (seedSettlements ?? []).filter(
                    (s) => String(s.bill_id ?? "").toLowerCase() === row.bill_id,
                  ),
                );
                const settled = kids.reduce((a, k) => a + Number(k.amount_units || 0), 0);
                const cardToken = kids[0]?.token ?? seedMetaByBill[row.bill_id]?.token ?? null;
                const fullyClaimed = kids.some(
                  (k) =>
                    typeof k.claimed_amount === "number" &&
                    typeof k.total_amount === "number" &&
                    k.total_amount > 0 &&
                    Number(k.claimed_amount) >= Number(k.total_amount),
                );
                const executedHere = row.status === "executed" && settled > 0;
                const pillText = executedHere
                  ? fullyClaimed
                    ? "Paid out"
                    : "Settled"
                  : row.status === "executed"
                    ? "awaiting settlement"
                    : row.status === "refunded"
                      ? "72h self-rescue"
                      : row.status === "expired_unfunded"
                        ? "expired draft"
                        : row.status;
                const meta = seedMetaByBill[row.bill_id];
                const creatorHandle = meta?.creator ? handles[meta.creator] : undefined;
                const isYourCircle =
                  !!viewerLower && !!meta && meta.participants.includes(viewerLower);
                const isCanaryParticipant = Boolean(
                  (meta?.creator && isCanaryHba(meta.creator)) ||
                    meta?.participants?.some((addr) => isCanaryHba(addr)),
                );
                const isProtocolCanary =
                  isCanaryParticipant ||
                  (executedHere &&
                    billTokenLabel(cardToken ? { token: cardToken } : null) === "USDC" &&
                    settled > 0 &&
                    settled <= 10_000);
                const rowBlock = (row as { block?: number }).block;
                const settledAgeTag =
                  typeof rowBlock === "number" && rowBlock > 1_000_000_000
                    ? `Settled ${fmtAge(rowBlock)}`
                    : null;

                return (
                  <li
                    key={row.bill_id}
                    data-bill-row
                    className="tb-receipt-card flex flex-col gap-3 p-4 transition-colors"
                  >
                    <Link
                      href={`/bills/${row.bill_id}`}
                      className="flex min-h-[44px] flex-wrap items-center gap-2"
                    >
                      <span
                        data-bill-amount
                        className="text-sm font-semibold text-neutral-100 tabular-nums"
                      >
                        {settled > 0
                          ? moneyOf(settled, cardToken)
                          : row.status === "refunded"
                            ? "Refunded via 72h self-rescue ✓"
                            : row.status === "expired_unfunded"
                              ? "Expired $0.00 draft ✓"
                              : "Awaiting settlement"}
                      </span>
                      <span
                        data-status-pill
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          executedHere
                            ? "bg-[var(--color-emerald-500)]/15 text-[var(--color-emerald-500)]"
                            : row.status === "refunded"
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-[var(--color-sky-500)]/15 text-[var(--color-sky-500)]"
                        }`}
                      >
                        {pillText}
                      </span>
                      {isProtocolCanary && (
                        <span
                          data-testid="explorer-protocol-canary"
                          className="rounded-full border border-slate-500/40 bg-slate-800/70 px-2 py-0.5 text-[10px] font-semibold text-slate-300"
                        >
                          Protocol Canary
                        </span>
                      )}
                      {isYourCircle && (
                        <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                          Your circle
                        </span>
                      )}
                      {settledAgeTag && (
                        <span
                          data-settled-age
                          className="text-[10px] text-slate-300 tabular-nums"
                        >
                          {settledAgeTag}
                        </span>
                      )}
                      {seedAgeTag && (
                        <span
                          data-cache-age
                          className="text-[10px] text-slate-400 tabular-nums"
                        >
                          {seedAgeTag}
                        </span>
                      )}
                      <span className="w-full text-[11px] text-slate-400">
                        {meta ? (
                          <>
                            {creatorHandle ? (
                              <>
                                <span className="font-semibold text-slate-200">
                                  @{creatorHandle}
                                </span>{" "}
                                <span className="font-mono text-slate-500">
                                  ({short(meta.creator)})
                                </span>
                              </>
                            ) : (
                              <span className="font-mono">{short(meta.creator)}</span>
                            )}
                            {" · "}
                            {meta.seat_count} {meta.seat_count === 1 ? "seat" : "seats"} ·{" "}
                          </>
                        ) : null}
                        <span className="font-mono">{short(row.bill_id)}</span> ·{" "}
                        {kids.length === 1 ? "1 settlement" : `${kids.length} settlements`} ↴
                      </span>
                    </Link>
                    {kids.length > 0 && (
                      <ol className="tb-receipt-divider flex flex-col gap-1 pt-2.5">
                        {kids.slice(0, 3).map((k) => (
                          <li
                            key={k.tx_hash}
                            data-settlement-row
                            className="flex min-h-[44px] flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs tabular-nums"
                          >
                            <span className="font-semibold text-slate-200">
                              {moneyOf(k.amount_units, k.token)} settled
                            </span>
                            <a
                              href={CONFIG.chains.explorerTxBase + k.tx_hash}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[44px] items-center gap-1 font-mono text-sky-400 !underline decoration-sky-500/50 underline-offset-2"
                            >
                              {short(k.tx_hash)} on Worldscan →
                            </a>
                          </li>
                        ))}
                      </ol>
                    )}
                    <div className="tb-receipt-divider flex items-center justify-between gap-3 pt-2.5">
                      {meta?.creator ? (
                        <button
                          type="button"
                          data-tap-tight
                          data-testid={`explorer-creator-${row.bill_id}`}
                          aria-label={`View ${creatorHandle ? `@${creatorHandle}` : short(meta.creator)} creator standing`}
                          onClick={() => {
                            const q = creatorHandle ? `@${creatorHandle}` : meta.creator;
                            setBill(q);
                            void lookup(q, { scrollToResult: true });
                          }}
                          className="tb-receipt-action inline-flex items-center text-[11px] font-medium"
                        >
                          Creator standing →
                        </button>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        data-tap-tight
                        data-testid={`explorer-inspect-${row.bill_id}`}
                        onClick={() => {
                          setBill(row.bill_id);
                          void lookup(row.bill_id, { scrollToResult: true });
                        }}
                        className="tb-receipt-action tb-receipt-action-trace inline-flex items-center text-[11px] font-semibold"
                      >
                        Inspect trace →
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {filter === "all" && (seedRows?.length ?? 0) > 5 && (
            <button
              type="button"
              data-testid="explorer-toggle-all"
              onClick={() => setShowAllBills((prev) => !prev)}
              className="mt-1 inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-neutral-200 transition hover:border-card-edge/50"
            >
              {showAllBills
                ? "Show newest 5 bills ↑"
                : `Show all ${seedRows!.length} bills ↓`}
            </button>
          )}
        </section>
        );
      })()}

      {seedLoading && (!seedRows || seedRows.length === 0) ? (
        <section
          role="status"
          data-testid="explorer-loading"
          className="rounded-xl border border-card-edge/50 bg-surface p-4 text-sm"
        >
          <p className="font-semibold text-foreground">
            Reading {CHAIN.displayName} receipts…
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Fetching verified public bill and settlement records from the chain ledger.
          </p>
        </section>
      ) : !seedRows || seedRows.length === 0 ? (
        <section
          data-testid="explorer-empty"
          className="rounded-xl border border-card-edge bg-neutral-900/60 p-4 text-sm"
        >
          <p className="font-semibold text-neutral-100">
            No receipts on {CHAIN.displayName} yet.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            The first real settled bill lands here the moment it completes.
            Until then, see how the escrow protects everyone from the home
            page.
          </p>
          <Link
            href="/#how-it-works"
            data-testid="explorer-empty-how"
            className="mt-2 inline-flex min-h-[44px] items-center text-xs font-semibold text-sky-400 underline-offset-4 active:underline"
          >
            How escrow works ↓
          </Link>
        </section>
      ) : null}

      <p className="mt-auto text-xs text-slate-400">
        Public read-only view. Nothing here can move funds.
      </p>
    </div>
  );
};
