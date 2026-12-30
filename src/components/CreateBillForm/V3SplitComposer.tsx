"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { getAddress, isAddress, type Address } from "viem";
import { CHAIN } from "@/config/chainProfile";
import { DEPLOY_STATE } from "@/config/deployState";
import { tokensForChain } from "@/config/router2a";
import { laneCreateBill } from "@/lib/routerWrite";
import { sendOps } from "@/components/TxLane";
import { probeCapability } from "@/lib/capability";
import { useUserOpStatus } from "@/lib/useUserOpStatus";
import { billCreatedFromReceipt, fetchTransactionReceipt } from "@/lib/chainBillCreated";
import { deadEndLine } from "@/lib/deadEnds";
import { saveBillContext } from "@/lib/billContextMemory";
import { normalizeHandle, resolveHandle } from "@/lib/worldUsernames";
import { resolveBenchmarkHandle, resolveFallbackWorldHandle } from "@/lib/benchmarkHandles";
import { parseWeb3AddressInput } from "@/lib/web3Address";
import { parseCreateUrlPrefill } from "@/lib/createUrlPrefill";
import type { CreateUrlPrefill } from "@/lib/createUrlPrefill";
import { amountPattern } from "@/lib/tokenFormat";
import { parseNonNegativeUnits } from "@/lib/scientificSplitEngine";
import {
  computeSnapSettleQuote,
  formatAtomicToken,
  formatEqualSplitSummary,
  type SnapLineItem,
} from "@/lib/split/snapSettleMath";
import {
  OPEN_TABLE_SEAT_CHOICES,
  buildOpenTableClaimUrl,
  buildOpenTableDraftUrl,
  type OpenTableSeatCount,
} from "@/lib/openTableLink";
import { GuestTableInviteCard } from "@/components/split/GuestTableInviteCard";
import { qrSvg } from "@/lib/qrSvg";
import { InAppAuthDialog } from "@/components/UnifiedAuthDock";
import { signInAtIntent } from "@/lib/signInIntent";
import { TxFlightStrip } from "@/components/TxFlightStrip";
import { writeRecentBill } from "@/lib/recentBills";
const ARROW_SVG = (  <svg    width="14"    height="14"    viewBox="0 0 24 24"    fill="none"    stroke="currentColor"    strokeWidth="2"    strokeLinecap="round"    strokeLinejoin="round"    className="inline-block ml-1 align-middle"  >    <path d="M5 12h14" />    <path d="m12 5 7 7-7 7" />  </svg>);import {
  DetailSheet,
  InstrumentCard,
  PrimaryButton,
  SegmentedControl,
} from "@/components/v3/V3Primitives";

const VETO_LOWER = "0x098b716b8aaf21512996dc57eb0615e2383e2f96";
const ZERO = BigInt(0);

type SeatEntry = {
  address: Address;
  label: string;
  standing: number | null;
  quarantined: boolean;
  checking: boolean;
};

type TokenChoice = "USDC" | "WLD";
type SplitStyle = "equal" | "itemized";
type TableMode = "usernames" | "opentable";

const SPLIT_STYLE_OPTIONS = [
  { value: "equal" as const, label: "Equal", testId: "create-style-equal" },
  { value: "itemized" as const, label: "Itemized + Tip", testId: "create-style-itemized" },
];

const TABLE_MODE_OPTIONS = [
  { value: "usernames" as const, label: "@Usernames", testId: "create-mode-usernames" },
  { value: "opentable" as const, label: "Open Table Link", testId: "create-open-table-toggle" },
];

function shortAddr(addr: string): string {
  return addr.length > 14 ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : addr;
}

function safeParseUnits(raw: string, decimals: number): bigint {
  try {
    return parseNonNegativeUnits(raw, decimals);
  } catch {
    return ZERO;
  }
}

function createModeHref(mode: TableMode, seats: OpenTableSeatCount, basePath: "/create" | "/new" = "/create"): string {
  return mode === "opentable" ? `${basePath}?openTable=1&seats=${seats}` : basePath;
}

/**
 * HBS_Pass3.12 (0m3n cold catch): before React hydrates on a slow cold mobile
 * load, server rendered buttons have no click handler, so taps were inert.
 * This link group renders real hrefs until hydration, so a cold tap always
 * navigates to the server rendered Open Table state instead of doing nothing.
 */
function PreHydrationModeLinks({
  options,
  value,
  hrefFor,
  ariaLabel,
  testId,
}: {
  options: ReadonlyArray<{ value: string; label: string; testId?: string }>;
  value: string;
  hrefFor: (value: string) => string;
  ariaLabel: string;
  testId?: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} data-testid={testId} data-prehydration="true" className="v3-segmented">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <a
            key={opt.value}
            href={hrefFor(opt.value)}
            data-tap-tight="true"
            data-testid={opt.testId}
            aria-current={active ? "true" : undefined}
            className="v3-segmented-btn"
          >
            {opt.label}
          </a>
        );
      })}
    </div>
  );
}

export function V3SplitComposer({
  initialTableMode = "usernames",
  initialOpenTableSeats = 3,
  basePath = "/create",
  initialPrefill,
}: {
  initialTableMode?: TableMode;
  initialOpenTableSeats?: OpenTableSeatCount;
  basePath?: "/create" | "/new";
  initialPrefill?: CreateUrlPrefill;
} = {}) {
  const session = useSession();
  const myWallet = (session.data?.user as { walletAddress?: string } | undefined)?.walletAddress;
  const signedIn = session.status === "authenticated" || Boolean(myWallet);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);

  const availableTokens = tokensForChain(CHAIN.chainId);
  const wldAvailable = availableTokens.some((t) => t.symbol === "WLD");

  const [tokenSym, setTokenSym] = useState<TokenChoice>(initialPrefill?.token === "WLD" ? "WLD" : "USDC");
  const tokenInfo = availableTokens.find((t) => t.symbol === tokenSym) ?? availableTokens[0];
  const tDec = tokenInfo.decimals;

  const [amount, setAmount] = useState(initialPrefill?.amount ?? initialPrefill?.total ?? "");
  const [splitStyle, setSplitStyle] = useState<SplitStyle>("equal");
  const [tableMode, setTableMode] = useState<TableMode>(initialPrefill?.openTable || (initialPrefill?.invited && !initialPrefill?.to && initialPrefill?.seats) ? "opentable" : initialTableMode);
  const [openTableSeats, setOpenTableSeats] = useState<OpenTableSeatCount>(initialPrefill?.seats ?? initialPrefill?.openTableSeats ?? initialOpenTableSeats);
  const [payeeInput, setPayeeInput] = useState("");
  const [payeeError, setPayeeError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [seats, setSeats] = useState<SeatEntry[]>([]);
  const [itemizedOpen, setItemizedOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [clientOrigin, setClientOrigin] = useState("https://app.tandabill.world");
  const [txError, setTxError] = useState<string | null>(null);
  const [browserCreated, setBrowserCreated] = useState<Address | null>(null);
  const [browserPolling, setBrowserPolling] = useState(false);

  const [itemLines, setItemLines] = useState<string[]>(["24.00", "36.00"]);
  const [itemResetSeq, setItemResetSeq] = useState(0);
  const [invitedRef, setInvitedRef] = useState<string | null>(initialPrefill?.invited ? (initialPrefill.ref || null) : null);
  const [appliedItemizedShares, setAppliedItemizedShares] = useState<Array<{ seatId: string; amountAtomic: bigint }> | null>(null);
  const [splitMemo, setSplitMemo] = useState("");
  const [tableSharedStr, setTableSharedStr] = useState("0.00");
  const [taxStr, setTaxStr] = useState("5.40");
  const [tipPct, setTipPct] = useState<"15" | "18" | "20">("20");

  const lifecycle = useUserOpStatus();
  const { snapshot, retry, reset } = lifecycle;
  const inflight =
    browserPolling ||
    (!snapshot.terminal && (snapshot.stage === "pending" || snapshot.stage === "mined"));
  const created: Address | null =
    browserCreated ??
    (snapshot.stage === "indexed" && snapshot.billAddress && isAddress(snapshot.billAddress)
      ? (snapshot.billAddress as Address)
      : null);

  const savedBillRef = useRef<string | null>(null);
  const configuredOpenTableRef = useRef<string | null>(null);

  const activeRoster = useMemo<Address[]>(() => {
    if (tableMode === "opentable") {
      return myWallet && isAddress(myWallet) ? [getAddress(myWallet)] : [];
    }
    if (seats.length > 1 && myWallet && isAddress(myWallet)) {
      return [getAddress(myWallet), ...seats.map((s) => s.address)];
    }
    return seats.length > 0 ? [seats[0].address] : [];
  }, [tableMode, myWallet, seats]);

  const tokenOptions = useMemo(
    () => [
      { value: "USDC" as const, label: "USDC", testId: "create-token-usdc" },
      {
        value: "WLD" as const,
        label: wldAvailable ? "World WLD" : "WLD",
        testId: "create-token-wld",
      },
    ],
    [wldAvailable],
  );

  const amountOk = amountPattern(tDec).test(amount) && Number(amount) > 0;
  const anyQuarantined = seats.some((s) => s.quarantined);
  const canSubmitSignedIn =
    amountOk &&
    !anyQuarantined &&
    !inflight &&
    (tableMode === "opentable" ? Boolean(myWallet) : seats.length > 0);

  const openTableUrl =
    created && isAddress(created)
      ? buildOpenTableClaimUrl({
          host: clientOrigin,
          bill: created,
          seats: openTableSeats,
          amount: amountOk ? amount : undefined,
          token: tokenSym,
        })
      : buildOpenTableDraftUrl({
          host: clientOrigin,
          seats: openTableSeats,
          amount: amountOk ? amount : undefined,
          token: tokenSym,
        });

  const openTableQr = useMemo(function buildInlineQr() {
    let payload = openTableUrl;
    if (new TextEncoder().encode(payload).length > 134) {
      try {
        const parsed = new URL(payload);
        parsed.searchParams.delete("amount");
        const shorter = parsed.toString();
        payload =
          new TextEncoder().encode(shorter).length <= 134
            ? shorter
            : `${parsed.origin}${parsed.pathname}?openTable=1`;
      } catch {
        payload = payload.slice(0, 134);
      }
    }
    try {
      return qrSvg(payload, { modulePx: 2 });
    } catch {
      return null;
    }
  }, [openTableUrl]);

  const itemizedQuote = useMemo(() => {
    const personalSubtotal = itemLines.reduce((acc, v) => acc + safeParseUnits(v, tDec), ZERO);
    const sharedUnits = safeParseUnits(tableSharedStr, tDec);
    const subtotal = personalSubtotal + sharedUnits;
    const tipUnits = (subtotal * BigInt(Number(tipPct))) / BigInt(100);
    const taxUnits = safeParseUnits(taxStr, tDec);
    const seatIds = itemLines.map((_, i) => (i === 0 ? "You" : `Guest ${i}`));
    const items: SnapLineItem[] = itemLines.map((v, i) => ({
      id: `item-${i}`,
      label: seatIds[i],
      amountAtomic: safeParseUnits(v, tDec),
      claimedBySeatIds: [seatIds[i]],
    }));
    if (sharedUnits > ZERO) {
      items.push({
        id: "for-the-table",
        label: "For the Table",
        amountAtomic: sharedUnits,
        claimedBySeatIds: [],
      });
    }
    return computeSnapSettleQuote(seatIds, items, taxUnits + tipUnits);
  }, [itemLines, tableSharedStr, taxStr, tipPct, tDec]);

  const equalQuote = useMemo(() => {
    const numSeats = tableMode === "opentable" ? openTableSeats : Math.max(2, seats.length + 1);
    const totalUnits = safeParseUnits(amount || "0", tDec);
    if (totalUnits <= ZERO) return null;
    const seatIds = Array.from({ length: numSeats }, (_, idx) => `Seat ${idx + 1}`);
    return computeSnapSettleQuote(
      seatIds,
      [
        {
          id: "equal-total",
          label: "Shared split total",
          amountAtomic: totalUnits,
          claimedBySeatIds: [],
        },
      ],
      ZERO,
    );
  }, [amount, tableMode, openTableSeats, seats.length, tDec]);

  const equalSummary = useMemo(() => {
    if (!equalQuote) return null;
    return formatEqualSplitSummary(equalQuote, tDec, tokenSym);
  }, [equalQuote, tDec, tokenSym]);

  const perSeatPreview = equalSummary?.primary ?? null;

  async function probeStanding(addr: Address, label: string) {
    const knownVeto = addr.toLowerCase() === VETO_LOWER;
    if (knownVeto) {
      setSeats((prev) =>
        prev.map((s) =>
          s.address.toLowerCase() === addr.toLowerCase()
            ? { ...s, standing: 0, quarantined: true, checking: false }
            : s,
        ),
      );
      return;
    }
    try {
      const res = await fetch(`/api/hbs-standing?q=${encodeURIComponent(addr)}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("lookup_failed");
      const data = (await res.json()) as {
        quarantined?: boolean;
        registryVeto?: boolean;
        trustScore100?: number;
        trustScore?: { score100?: number };
      };
      const isVet = data.quarantined === true || data.registryVeto === true;
      const sc = isVet
        ? 0
        : typeof data.trustScore100 === "number"
          ? data.trustScore100
          : typeof data.trustScore?.score100 === "number"
            ? data.trustScore.score100
            : 50;
      setSeats((prev) =>
        prev.map((s) =>
          s.address.toLowerCase() === addr.toLowerCase()
            ? { ...s, label, standing: sc, quarantined: isVet, checking: false }
            : s,
        ),
      );
    } catch {
      setSeats((prev) =>
        prev.map((s) =>
          s.address.toLowerCase() === addr.toLowerCase()
            ? { ...s, standing: null, checking: false }
            : s,
        ),
      );
    }
  }

  async function addSeat(rawOverride?: string) {
    const raw = (rawOverride ?? payeeInput).trim();
    if (!raw || seats.length >= 5) return;
    setPayeeError(null);
    setResolving(true);
    try {
      let addr: Address | null = null;
      let label = raw;

      const parsed = parseWeb3AddressInput(raw, CHAIN.chainId);
      if (parsed.ok) {
        addr = parsed.address;
        label = shortAddr(parsed.address);
      } else {
        const bench = resolveBenchmarkHandle(raw);
        if (bench) {
          addr = getAddress(bench.lower);
          label = bench.handle;
        } else {
          const norm = normalizeHandle(raw);
          if (!norm) {
            setPayeeError("Enter a valid @username or 0x address.");
            return;
          }
          const rec = await resolveHandle(norm).catch(() => null);
          if (rec?.address) {
            addr = getAddress(rec.address);
            label = `@${rec.username.replace(/^@/, "")}`;
          } else {
            const fb = resolveFallbackWorldHandle(norm);
            if (!fb) {
              setPayeeError("No matching username found.");
              return;
            }
            addr = getAddress(fb.lower);
            label = fb.token;
          }
        }
      }

      if (myWallet && addr.toLowerCase() === myWallet.toLowerCase()) {
        setPayeeError("That is your own wallet. Add a friend instead.");
        return;
      }
      if (seats.some((s) => s.address.toLowerCase() === addr!.toLowerCase())) {
        if (!rawOverride) setPayeeInput("");
        return;
      }

      const initialVeto = addr.toLowerCase() === VETO_LOWER;
      setSeats((prev) => [
        ...prev,
        {
          address: addr!,
          label,
          standing: initialVeto ? 0 : null,
          quarantined: initialVeto,
          checking: !initialVeto,
        },
      ]);
      setPayeeInput("");
      if (!initialVeto) {
        void probeStanding(addr, label);
      }
    } catch {
      setPayeeError("Could not resolve that handle right now.");
    } finally {
      setResolving(false);
    }
  }

  const prefillDone = useRef(false);
  useEffect(() => {
    if (prefillDone.current) return;
    prefillDone.current = true;
    try {
      setClientOrigin(window.location.origin);
      const prefill = parseCreateUrlPrefill(window.location.search);
      if (prefill.amount) setAmount(prefill.amount);
      if (prefill.token && (prefill.token === 'USDC' || prefill.token === 'WLD')) setTokenSym(prefill.token);
      if (!prefill.amount && prefill.total) setAmount(prefill.total);
      if (prefill.seats) setOpenTableSeats(prefill.seats);
      if (prefill.invited) { setInvitedRef(prefill.ref || null); if (!prefill.to && prefill.seats) setTableMode('opentable'); }
      if (prefill.openTable) {
        setTableMode("opentable");
        if (prefill.openTableSeats) setOpenTableSeats(prefill.openTableSeats);
        setShareOpen(true);
      }
      if (prefill.to) {
        setPayeeInput(prefill.to);
        void addSeat(prefill.to);
      }
    } catch {
      // Ignore unavailable window
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist context, recent bills, and Open Table config once a bill clone address lands.
  useEffect(() => {
    if (!created) {
      savedBillRef.current = null;
      return;
    }
    if (savedBillRef.current === created.toLowerCase()) return;
    savedBillRef.current = created.toLowerCase();

    const handlesRecord: Record<string, string> = {};
    for (const s of seats) {
      if (s.label.startsWith("@")) {
        handlesRecord[s.address.toLowerCase()] = s.label.slice(1);
      }
    }
    if (amountOk) {
      saveBillContext({
        billId: created,
        plannedAmount: amount,
        tokenSym,
        note: "",
        seats: activeRoster,
        handles: handlesRecord,
      });
    }
    writeRecentBill({
      bill_id: created,
      creator: myWallet ?? "",
      seats: [...activeRoster],
      token: tokenInfo.symbol,
      amount: amountOk ? amount : "0",
      decimals: tDec,
      created_at: new Date().toISOString(),
    });
  }, [created, amount, amountOk, tokenSym, activeRoster, seats, myWallet, tokenInfo.symbol, tDec]);

  useEffect(() => {
    if (!created || tableMode !== "opentable" || !isAddress(created) || typeof fetch !== "function") {
      return;
    }
    if (configuredOpenTableRef.current === created.toLowerCase()) return;
    configuredOpenTableRef.current = created.toLowerCase();
    void fetch("/api/open-table", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "configure",
        bill: created,
        targetSeats: openTableSeats,
        amount: amountOk ? amount : undefined,
        token: tokenSym,
      }),
    }).catch(() => {
      // Fail-soft: URL query params keep Open Table active if API store misses.
    });
  }, [created, tableMode, openTableSeats, amountOk, amount, tokenSym]);

  async function trackBrowserCreate(hash: string, roster: Address[], amt: string) {
    setBrowserPolling(true);
    try {
      for (let i = 0; i < 30; i++) {
        const receipt = await fetchTransactionReceipt(CHAIN.rpcUrl, hash, 6000).catch(() => null);
        const decoded = billCreatedFromReceipt(receipt, DEPLOY_STATE.factory);
        if (decoded.status === "success") {
          setBrowserCreated(decoded.bill_address as Address);
          void fetch("/api/index-bill", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              billAddress: decoded.bill_address,
              creator: myWallet,
              seats: roster,
              token: tokenInfo.symbol,
              totalAmount: amt,
            }),
          }).catch(() => {});
          return;
        }
        if (decoded.status === "no_event") {
          setTxError("Wallet confirmed, but no bill was minted on-chain. Nothing was charged.");
          return;
        }
        await new Promise((res) => setTimeout(res, 2000));
      }
      setTxError("Still confirming on-chain. Your bill will appear in My Splits shortly.");
    } finally {
      setBrowserPolling(false);
    }
  }

  async function submitBill() {
    setTxError(null);
    if (!signedIn) {
      if (probeCapability() === "worldapp") {
        void signInAtIntent(basePath);
      } else {
        setAuthModalOpen(true);
      }
      return;
    }
    if (!myWallet || !canSubmitSignedIn) return;
    reset();
    try {
      const op = laneCreateBill(tokenInfo.address, activeRoster);
      if (!op.ops) {
        setTxError(op.error);
        return;
      }
      const res = await sendOps(op.ops);
      if (res.ok && res.hash) {
        if (res.lane === "eip1193") {
          void trackBrowserCreate(res.hash, activeRoster, amount);
          return;
        }
        lifecycle.track(res.hash);
        return;
      }
      const reason = res.ok ? "not_ready" : res.reason;
      setTxError(deadEndLine(reason));
    } catch {
      setTxError("Could not submit right now. Nothing was sent.");
    }
  }

  return (
    <>
      {/* Card 1: Total & Token */}
      <InstrumentCard testId="create-amount-card" ariaLabel="Split amount and token">
        <SegmentedControl
          options={tokenOptions}
          value={tokenSym}
          onChange={(next) => {
            if (next === "WLD" && !wldAvailable) return;
            setTokenSym(next); setAppliedItemizedShares(null);
          }}
          ariaLabel="Select token"
          testId="create-token-toggle"
        />
        {invitedRef ? (<p data-testid="create-invited-ref-pill" className="mt-2 inline-flex rounded-full bg-[#EC4899]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#F9A8D4]">Invited by {invitedRef}</p>) : null}

        <div className="v3-well mt-4 flex items-baseline gap-2 px-4 py-3">
          {tokenSym === "USDC" ? (
            <span
              data-v3-affix="prefix"
              className="text-[16px] font-medium leading-[22px] text-[#94A0B8]"
            >
              $
            </span>
          ) : null}
          <label htmlFor="v3-create-amount" className="sr-only">
            Split amount
          </label>
          <input
            id="v3-create-amount"
            data-testid="create-amount"
            data-v3-metric=""
            inputMode="decimal"
            value={amount}
            onChange={(e) => { setAmount(e.target.value.trim()); setAppliedItemizedShares(null); }}
            placeholder="0.00"
            className="min-w-0 flex-1 border-0 bg-transparent text-[34px] font-semibold leading-[40px] tracking-[-0.03em] tabular-nums text-[#FFFFFF] placeholder:text-[#94A3B8] focus:outline-none"
          />
          <span
            data-v3-affix="suffix"
            className="shrink-0 text-[16px] font-medium leading-[22px] text-[#94A0B8]"
          >
            {tokenSym}
          </span>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 text-[12px] text-[#94A0B8]">
          <span>$0.00 fee · Auto-refunds after 72h if unfilled</span>
          <Link
            href="/profile#splits"
            data-pillar="tandabill"
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1 font-semibold text-[#EC4899] hover:underline"
          >
            My TandaBill Splits {ARROW_SVG}
          </Link>
        </div>
      </InstrumentCard>

      {/* Card 2: Split Style & Table */}
      <InstrumentCard testId="create-table-card" ariaLabel="Split method and seats">
        <div className="space-y-3">
          <SegmentedControl
            options={SPLIT_STYLE_OPTIONS}
            value={splitStyle}
            onChange={(next) => {
              setSplitStyle(next);
              if (next === "equal") setAppliedItemizedShares(null);
              if (next === "itemized") setItemizedOpen(true);
            }}
            ariaLabel="Split calculation style"
            testId="create-style-toggle"
          />

          {hydrated ? (
            <SegmentedControl
              options={TABLE_MODE_OPTIONS}
              value={tableMode}
              onChange={setTableMode}
              ariaLabel="Table seating mode"
              testId="create-mode-toggle"
            />
          ) : (
            <PreHydrationModeLinks
              options={TABLE_MODE_OPTIONS}
              value={tableMode}
              hrefFor={(v) => createModeHref(v as TableMode, openTableSeats, basePath)}
              ariaLabel="Table seating mode"
              testId="create-mode-toggle"
            />
          )}
        </div><input
              type="text"
              data-testid="create-memo-input"
              placeholder="Add a memo (optional)"
              value={splitMemo}
              onChange={(e) => setSplitMemo(e.target.value)}
              className="v3-well mt-3 w-full border-0 bg-transparent px-3 py-1.5 text-[13px] text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none"
              style={{ minHeight: "36px" }}
            />


        {tableMode === "usernames" ? (
          <div className="mt-4 space-y-3">
            <div className="v3-well flex min-h-[48px] py-0.5 items-center gap-1 pl-3 pr-1">
              <label htmlFor="v3-create-payee" className="sr-only">
                Add @username or 0x wallet
              </label>
              <input
                id="v3-create-payee"
                data-testid="create-payee"
                type="text"
                value={payeeInput}
                onChange={(e) => setPayeeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void addSeat();
                  }
                }}
                placeholder="Add @username or 0x..."
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 border-0 bg-transparent text-[14px] text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none"
              />
              <button
                type="button"
                data-tap-tight="true"
                data-testid="create-add-seat-btn"
                disabled={resolving || !payeeInput.trim()}
                onClick={() => void addSeat()}
                className="v3-btn-pink-tint inline-flex min-h-[44px] h-10 shrink-0 items-center justify-center rounded-lg px-3 text-[12px] font-semibold disabled:opacity-40"
              >
                {resolving ? "..." : "Add"}
              </button>
            </div>

            {payeeError ? (
              <p role="alert" className="text-[12px] text-[#EC4899]">
                {payeeError}
              </p>
            ) : null}

            {anyQuarantined ? (
              <p
                role="alert"
                data-testid="create-veto-warning"
                className="text-[12px] font-medium text-[#F7931A]"
              >
                Restricted wallet (0/100): remove restricted seat before creating escrow.
              </p>
            ) : null}

            {seats.length > 0 ? (
              <ul className="divide-y divide-white/[0.06]" aria-label="Added participants">
                {seats.map((seat) => (
                  <li
                    key={seat.address}
                    data-testid={`create-seat-row-${seat.address}`}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0 text-[14px]"
                  >
                    <span className="truncate font-medium text-[#F1F5F9]">{seat.label}</span>
                    <div className="flex shrink-0 items-center gap-3 text-[12px] tabular-nums">
                      <span
                        className="inline-flex items-center gap-1.5 font-semibold text-[#F7931A]"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-[#F7931A]"
                          aria-hidden="true"
                        />
                        {seat.checking
                          ? "TandaHBS Checking"
                          : seat.quarantined
                            ? "TandaHBS 0/100 Blocked"
                            : seat.standing !== null
                              ? `TandaHBS ${seat.standing}/100`
                              : "TandaHBS Ready"}
                      </span>
                      <button
                        type="button"
                        data-tap-tight="true"
                        aria-label={`Remove ${seat.label}`}
                        onClick={() =>
                          setSeats((prev) => prev.filter((s) => s.address !== seat.address))
                        }
                        className="font-semibold text-[#EC4899] hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              splitStyle === "itemized" && appliedItemizedShares && appliedItemizedShares.length > 0 ? (
                <p data-testid="create-applied-itemized-shares" className="text-[12px] tabular-nums text-[#F1F5F9]">
                  {appliedItemizedShares.map((s) => `${s.seatId}: ${tokenSym === "USDC" ? "$" : ""}${formatAtomicToken(s.amountAtomic, tDec)}`).join(" · ")}
                </p>
              ) : perSeatPreview ? (
                <p className="text-[12px] tabular-nums text-[#94A3B8]">
                  {perSeatPreview}
                </p>
              ) : null
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {hydrated ? (
              <SegmentedControl
                options={OPEN_TABLE_SEAT_CHOICES.map((n) => ({
                  value: String(n),
                  label: `${n} seats`,
                  testId: `create-open-table-seats-${n}`,
                }))}
                value={String(openTableSeats)}
                onChange={(v) => setOpenTableSeats(Number(v) as OpenTableSeatCount)}
                ariaLabel="Open Table seat count"
                testId="create-open-table-panel"
              />
            ) : (
              <PreHydrationModeLinks
                options={OPEN_TABLE_SEAT_CHOICES.map((n) => ({
                  value: String(n),
                  label: `${n} seats`,
                  testId: `create-open-table-seats-${n}`,
                }))}
                value={String(openTableSeats)}
                hrefFor={(v) => createModeHref("opentable", Number(v) as OpenTableSeatCount, basePath)}
                ariaLabel="Open Table seat count"
                testId="create-open-table-panel"
              />
            )}
            <div key={itemResetSeq} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#94A3B8]">
                <span data-testid="create-per-seat-preview" className="tabular-nums text-[#F1F5F9]">
                  {perSeatPreview ?? `Claim-by-link table for ${openTableSeats} seats`}
                </span>
                <div className="flex items-center gap-2">
                  {!signedIn ? (
                    <span
                      data-testid="create-open-table-connect-badge"
                      className="inline-flex items-center gap-1 rounded-full bg-[#F7931A]/15 px-2 py-0.5 text-[11px] font-semibold text-[#F7931A]"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#F7931A]" aria-hidden="true" />
                      Connect to Publish
                    </span>
                  ) : null}
                  <button
                    type="button"
                    data-tap-tight="true"
                    data-testid="create-open-table-share-btn"
                    data-pillar="tandabill"
                    onClick={() => setShareOpen(true)}
                    className="shrink-0 font-semibold text-[#EC4899] hover:underline"
                  >
                    {!signedIn ? "Preview Share QR" : "Share TandaBill QR"}
                  </button>
                </div>
              </div>
              {openTableQr ? (
                <div
                  data-testid="create-open-table-qr"
                  className="flex items-center gap-3 rounded-xl bg-[#171E2C] p-3"
                >
                  <div className="shrink-0 overflow-hidden rounded-lg bg-[#FFFFFF] p-1">
                    <svg
                      width={76}
                      height={76}
                      viewBox={`0 0 ${openTableQr.size} ${openTableQr.size}`}
                      role="img"
                      aria-label="Open Table invite QR code"
                    >
                      <rect width={openTableQr.size} height={openTableQr.size} fill="#FFFFFF" />
                      <path d={openTableQr.d} fill="#070A10" />
                    </svg>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-[12px] font-semibold text-[#F1F5F9]">
                      Open Table QR Ready ({openTableSeats} seats)
                    </p>
                    <p className="text-[11px] leading-[15px] text-[#94A3B8]">
                      Scan to claim a seat ($0.00 fee)
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </InstrumentCard>

      {/* Single 52px Barbie Pink Primary CTA */}
      <PrimaryButton
        testId="create-submit"
        dataPillar="tandabill"
        disabled={signedIn ? !canSubmitSignedIn : inflight}
        className={
          !(signedIn ? canSubmitSignedIn : amountOk)
            ? "v3-primary-btn--pink-recessed"
            : ""
        }
        onClick={() => void submitBill()}
      >
        {inflight
          ? "Creating..."
          : created
            ? "TandaBill Split Created"
            : signedIn
              ? "Create TandaBill Split"
              : "Sign In for TandaBill Split"}
      </PrimaryButton>

      {txError ? (
        <p role="status" className="text-center text-[12px] text-[#F7931A]">
          {txError}
        </p>
      ) : null}

      {(!browserPolling && (inflight || snapshot.stage === "failed")) ? (
        <TxFlightStrip snapshot={snapshot} captionTestId="create-lifecycle" onRetry={() => retry()} />
      ) : null}

      {created ? (
        <Link
          href={`/bills/${encodeURIComponent(created)}`}
          data-testid="create-open-ticket-link"
          className="text-center text-[14px] font-semibold text-[#EC4899] hover:underline"
        >
          Open TandaBill Ticket
        </Link>
      ) : null}

      {/* Itemized + Tip Sheet */}
      <DetailSheet
        open={itemizedOpen}
        onClose={() => setItemizedOpen(false)}
        title="Itemized + Tip"
        testId="create-itemized-sheet"
      >
        <div className="space-y-4">
          <div key={itemResetSeq} className="space-y-2.5">
            {itemLines.map((val, idx) => (
              <div key={idx} className="flex items-center justify-between gap-3">
                <label htmlFor={`item-line-${idx}`} className="text-[14px] text-[#94A0B8]">
                  {idx === 0 ? "Your items" : `Guest ${idx} items`}
                </label>
                <input
                  id={`item-line-${idx}`}
                  data-testid={`create-item-input-${idx}`}
                  inputMode="decimal"
                  value={val}
                  onChange={(e) => {
                    const next = [...itemLines];
                    next[idx] = e.target.value;
                    setItemLines(next);
                  }}
                  className="v3-well w-28 px-3 py-2 text-right text-[14px] font-semibold tabular-nums text-[#F5F7FA]"
                />
              </div>
            ))}
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="item-for-table" className="text-[14px] text-[#94A0B8]">
                For the Table (split evenly)
              </label>
              <input
                id="item-for-table"
                data-testid="create-item-for-table"
                inputMode="decimal"
                value={tableSharedStr}
                onChange={(e) => setTableSharedStr(e.target.value)}
                className="v3-well w-28 border-0 bg-[#171E2C] px-3 py-2 text-right text-[14px] font-semibold tabular-nums text-[#F5F7FA]"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="item-tax" className="text-[14px] text-[#94A0B8]">
                Tax
              </label>
              <input
                id="item-tax"
                data-testid="create-item-tax"
                inputMode="decimal"
                value={taxStr}
                onChange={(e) => setTaxStr(e.target.value)}
                className="v3-well w-28 px-3 py-2 text-right text-[14px] font-semibold tabular-nums text-[#F5F7FA]"
              />
            </div>
          </div>

          <SegmentedControl
            options={[
              { value: "15" as const, label: "15% tip" },
              { value: "18" as const, label: "18% tip" },
              { value: "20" as const, label: "20% tip" },
            ]}
            value={tipPct}
            onChange={setTipPct}
            ariaLabel="Tip percentage"
          />

          <ul
            data-testid="create-itemized-seat-shares"
            className="v3-divider divide-y divide-white/[0.06] pt-2 text-[13px] tabular-nums"
          >
            {itemizedQuote.seats.map((seat) => (
              <li key={seat.seatId} className="flex items-center justify-between py-2">
                <span className="text-[#94A0B8]">{seat.seatId}</span>
                <span className="font-medium text-[#F5F7FA]">
                  {tokenSym === "USDC" ? "$" : ""}
                  {formatAtomicToken(seat.permit2ExactAmountAtomic, tDec)} {tokenSym}
                </span>
              </li>
            ))}
          </ul>

          <div className="v3-divider flex items-center justify-between pt-3 text-[14px]">
            <span className="text-[#94A3B8]">Total</span>
            <span
              data-testid="create-itemized-total"
              className="font-semibold tabular-nums text-[#EC4899]"
            >
              {tokenSym === "USDC" ? "$" : ""}
              {formatAtomicToken(itemizedQuote.grandTotalAtomic, tDec)} {tokenSym}
            </span>
          </div>

          <button
            type="button"
            data-testid="create-itemized-apply-btn"
            onClick={() => {
              setAmount(formatAtomicToken(itemizedQuote.grandTotalAtomic, tDec));
              setAppliedItemizedShares(itemizedQuote.seats.map((s) => ({ seatId: s.seatId, amountAtomic: s.permit2ExactAmountAtomic })));
              setSplitStyle("itemized");
              setItemizedOpen(false);
            }}
            className="v3-well-btn w-full"
          >
            Apply Total to Split
          </button>
        <button
          type="button"
          data-testid="create-itemized-cancel-btn"
          onClick={() => {
          setItemLines(['24.00','36.00']);
          setTableSharedStr('0.00');
          setTaxStr('5.40');
          setTipPct('20');
          setSplitStyle('equal');
          setItemResetSeq((n) => n + 1);
          setAppliedItemizedShares(null); setItemizedOpen(false);
          }}
          className="px-4 py-2 text-sm font-medium text-[#94A3B8] hover:text-[#F1F5F9] transition-colors"
        >
          Cancel
        </button>
        </div>
      </DetailSheet>

      {/* Open Table QR Share Sheet */}
      <DetailSheet
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Open Table Invite"
        testId="create-share-sheet"
      >
        <GuestTableInviteCard
          seatCount={openTableSeats}
          amountStr={amountOk ? amount : "30.00"}
          tokenSymbol={tokenInfo.symbol as "USDC" | "WLD"}
          tokenDecimals={tDec}
          inviteUrl={openTableUrl}
          isDraftPreview={!signedIn || !created}
          onConnectToPublish={
            !signedIn
              ? () => {
                  setShareOpen(false);
                  setAuthModalOpen(true);
                }
              : undefined
          }
        />
      </DetailSheet>

      {authModalOpen ? (
        <InAppAuthDialog
          open={authModalOpen}
          redirectPath={basePath}
          onClose={() => setAuthModalOpen(false)}
          title="Sign in to create your split"
        />
      ) : null}
    </>
  );
}
