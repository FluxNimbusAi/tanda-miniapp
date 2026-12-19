"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { getAddress, isAddress, type Address } from "viem";
import { CHAIN } from "@/config/chainProfile";
import { tokensForChain } from "@/config/router2a";
import { laneCreateBill } from "@/lib/routerWrite";
import { sendOps } from "@/components/TxLane";
import { probeCapability } from "@/lib/capability";
import { useUserOpStatus } from "@/lib/useUserOpStatus";
import { normalizeHandle, resolveHandle } from "@/lib/worldUsernames";
import { resolveBenchmarkHandle } from "@/lib/benchmarkHandles";
import { parseWeb3AddressInput } from "@/lib/web3Address";
import { parseCreateUrlPrefill } from "@/lib/createUrlPrefill";
import { amountPattern } from "@/lib/tokenFormat";
import {
  computeProportionalItemizedSplit,
  formatAtomicUnits,
  parseNonNegativeUnits,
} from "@/lib/scientificSplitEngine";
import {
  OPEN_TABLE_SEAT_CHOICES,
  buildOpenTableClaimUrl,
  buildOpenTableDraftUrl,
  type OpenTableSeatCount,
} from "@/lib/openTableLink";
import { GuestTableInviteCard } from "@/components/split/GuestTableInviteCard";
import { InAppAuthDialog } from "@/components/UnifiedAuthDock";
import { signInAtIntent } from "@/lib/signInIntent";
import { TxFlightStrip } from "@/components/TxFlightStrip";
import { writeRecentBill } from "@/lib/recentBills";
import {
  DetailSheet,
  InstrumentCard,
  PrimaryButton,
  SegmentedControl,
  V3CompanionPill,
} from "@/components/v3/V3Primitives";

const VETO_LOWER = "0x098b716b8aaf21512996dc57eb0615e2383e2f96";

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
    return BigInt(0);
  }
}

export function V3SplitComposer() {
  const session = useSession();
  const myWallet = (session.data?.user as { walletAddress?: string } | undefined)?.walletAddress;
  const signedIn = session.status === "authenticated" || Boolean(myWallet);

  const availableTokens = tokensForChain(CHAIN.chainId);
  const wldAvailable = availableTokens.some((t) => t.symbol === "WLD");

  const [tokenSym, setTokenSym] = useState<TokenChoice>("USDC");
  const tokenInfo = availableTokens.find((t) => t.symbol === tokenSym) ?? availableTokens[0];
  const tDec = tokenInfo.decimals;

  const [amount, setAmount] = useState("");
  const [splitStyle, setSplitStyle] = useState<SplitStyle>("equal");
  const [tableMode, setTableMode] = useState<TableMode>("usernames");
  const [openTableSeats, setOpenTableSeats] = useState<OpenTableSeatCount>(3);
  const [payeeInput, setPayeeInput] = useState("");
  const [payeeError, setPayeeError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [seats, setSeats] = useState<SeatEntry[]>([]);
  const [itemizedOpen, setItemizedOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [clientOrigin, setClientOrigin] = useState("https://app.tandabill.world");
  const [txError, setTxError] = useState<string | null>(null);

  const [itemLines, setItemLines] = useState<string[]>(["24.00", "36.00"]);
  const [taxStr, setTaxStr] = useState("5.40");
  const [tipPct, setTipPct] = useState<"15" | "18" | "20">("20");

  const lifecycle = useUserOpStatus();
  const { snapshot, retry } = lifecycle;
  const inflight = !snapshot.terminal && (snapshot.stage === "pending" || snapshot.stage === "mined");
  const created =
    snapshot.stage === "indexed" && snapshot.billAddress && isAddress(snapshot.billAddress)
      ? (snapshot.billAddress as Address)
      : null;

  const prefillDone = useRef(false);
  useEffect(() => {
    if (prefillDone.current) return;
    prefillDone.current = true;
    try {
      setClientOrigin(window.location.origin);
      const prefill = parseCreateUrlPrefill(window.location.search);
      if (prefill.amount) setAmount(prefill.amount);
      if (prefill.openTable) {
        setTableMode("opentable");
        if (prefill.openTableSeats) setOpenTableSeats(prefill.openTableSeats);
      }
      if (prefill.to) setPayeeInput(prefill.to);
    } catch {
      // Ignore unavailable window
    }
  }, []);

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

  const itemizedCalc = useMemo(() => {
    const subtotal = itemLines.reduce(
      (acc, v) => acc + safeParseUnits(v, 6),
      BigInt(0),
    );
    const tipUnits = (subtotal * BigInt(Number(tipPct))) / BigInt(100);
    return computeProportionalItemizedSplit({
      items: itemLines.map((v, i) => ({
        participantId: i === 0 ? "You" : `Guest ${i}`,
        amountUnits: safeParseUnits(v, 6),
      })),
      taxUnits: safeParseUnits(taxStr, 6),
      tipUnits,
    });
  }, [itemLines, taxStr, tipPct]);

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

  async function addSeat() {
    const raw = payeeInput.trim();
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
          const rec = await resolveHandle(norm);
          if (!rec?.address) {
            setPayeeError("No matching username found.");
            return;
          }
          addr = getAddress(rec.address);
          label = `@${rec.username.replace(/^@/, "")}`;
        }
      }

      if (myWallet && addr.toLowerCase() === myWallet.toLowerCase()) {
        setPayeeError("That is your own wallet. Add a friend instead.");
        return;
      }
      if (seats.some((s) => s.address.toLowerCase() === addr!.toLowerCase())) {
        setPayeeInput("");
        return;
      }

      setSeats((prev) => [
        ...prev,
        { address: addr!, label, standing: null, quarantined: false, checking: true },
      ]);
      setPayeeInput("");
      void probeStanding(addr, label);
    } catch {
      setPayeeError("Could not resolve that handle right now.");
    } finally {
      setResolving(false);
    }
  }

  async function submitBill() {
    setTxError(null);
    if (!signedIn) {
      if (probeCapability() === "worldapp") {
        void signInAtIntent("/create");
      } else {
        setAuthModalOpen(true);
      }
      return;
    }
    if (!myWallet || !canSubmitSignedIn) return;
    try {
      const roster: Address[] =
        tableMode === "opentable"
          ? [getAddress(myWallet)]
          : seats.length > 1
            ? [getAddress(myWallet), ...seats.map((s) => s.address)]
            : [seats[0].address];
      const op = laneCreateBill(tokenInfo.address, roster);
      if (!op.ops) {
        setTxError(op.error);
        return;
      }
      const res = await sendOps(op.ops);
      if (!res.ok) {
        setTxError("Transaction cancelled. Nothing was sent.");
        return;
      }
      if ("hash" in res && typeof res.hash === "string") {
        lifecycle.track(res.hash);
      }
      writeRecentBill({
        bill_id: res.ok && "hash" in res ? String(res.hash) : "",
        creator: myWallet,
        seats: roster,
        token: tokenInfo.address,
        amount,
        decimals: tDec,
        created_at: new Date().toISOString(),
      });
    } catch {
      setTxError("Could not submit right now. Nothing was sent.");
    }
  }

  const perSeatPreview = useMemo(() => {
    const numSeats = tableMode === "opentable" ? openTableSeats : Math.max(2, seats.length + 1);
    const totalUnits = safeParseUnits(amount || "0", tDec);
    if (totalUnits <= BigInt(0)) return null;
    const share = totalUnits / BigInt(numSeats);
    const fmt = formatAtomicUnits(share, tDec, 2);
    return tokenSym === "USDC" ? `$${fmt} each (${numSeats} seats)` : `${fmt} WLD each (${numSeats} seats)`;
  }, [amount, tableMode, openTableSeats, seats.length, tDec, tokenSym]);

  return (
    <>
      {/* Card 1: Total & Token */}
      <InstrumentCard testId="create-amount-card" ariaLabel="Split amount and token">
        <SegmentedControl
          options={tokenOptions}
          value={tokenSym}
          onChange={(next) => {
            if (next === "WLD" && !wldAvailable) return;
            setTokenSym(next);
          }}
          ariaLabel="Select token"
          testId="create-token-toggle"
        />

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
            onChange={(e) => setAmount(e.target.value.trim())}
            placeholder="0.00"
            className="min-w-0 flex-1 border-0 bg-transparent text-[34px] font-semibold leading-[40px] tracking-[-0.03em] tabular-nums text-[#38BDF8] placeholder:text-[#647087] focus:outline-none"
          />
          <span
            data-v3-affix="suffix"
            className="shrink-0 text-[16px] font-medium leading-[22px] text-[#94A0B8]"
          >
            {tokenSym}
          </span>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 text-[12px] text-[#94A0B8]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" aria-hidden="true" />
            $0.00 fee · Auto-refunds after 72h if unfilled
          </span>
          <Link href="/create?view=my-splits" className="shrink-0 font-medium text-[#38BDF8] hover:underline">
            My Splits →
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
              if (next === "itemized") setItemizedOpen(true);
            }}
            ariaLabel="Split calculation style"
            testId="create-style-toggle"
          />

          <SegmentedControl
            options={TABLE_MODE_OPTIONS}
            value={tableMode}
            onChange={setTableMode}
            ariaLabel="Table seating mode"
            testId="create-mode-toggle"
          />
        </div>

        {tableMode === "usernames" ? (
          <div className="mt-4 space-y-3">
            <div className="v3-well flex h-11 items-center gap-1 pl-3 pr-1">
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
                className="min-w-0 flex-1 border-0 bg-transparent text-[14px] text-[#F5F7FA] placeholder:text-[#647087] focus:outline-none"
              />
              <button
                type="button"
                data-tap-tight="true"
                disabled={resolving || !payeeInput.trim()}
                onClick={() => void addSeat()}
                className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-[#242E42] px-3 text-[12px] font-semibold text-[#F5F7FA] disabled:opacity-40"
              >
                {resolving ? "..." : "Add"}
              </button>
            </div>

            {payeeError ? (
              <p role="alert" className="text-[12px] text-[#EF4444]">
                {payeeError}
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
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          seat.quarantined
                            ? "bg-[#EF4444]"
                            : seat.checking
                              ? "bg-[#F59E0B]"
                              : "bg-[#38BDF8]"
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium text-[#F5F7FA]">{seat.label}</span>
                    </span>
                    <div className="flex shrink-0 items-center gap-3 text-[12px] tabular-nums">
                      <span className={seat.quarantined ? "font-semibold text-[#EF4444]" : "text-[#38BDF8]"}>
                        {seat.checking
                          ? "Checking"
                          : seat.quarantined
                            ? "Restricted 0/100"
                            : seat.standing !== null
                              ? `Standing ${seat.standing}`
                              : "Ready"}
                      </span>
                      <button
                        type="button"
                        data-tap-tight="true"
                        aria-label={`Remove ${seat.label}`}
                        onClick={() =>
                          setSeats((prev) => prev.filter((s) => s.address !== seat.address))
                        }
                        className="text-[#94A0B8] hover:text-[#F5F7FA]"
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12px] text-[#94A0B8]">
                {perSeatPreview ?? "Each seat is checked silently before escrow locks."}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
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
            <div className="flex items-center justify-between gap-2 text-[12px] text-[#94A0B8]">
              <span className="tabular-nums">
                {perSeatPreview ?? `Claim-by-link table for ${openTableSeats} seats`}
              </span>
              <button
                type="button"
                data-tap-tight="true"
                data-testid="create-open-table-share-btn"
                onClick={() => setShareOpen(true)}
                className="shrink-0 font-semibold text-[#38BDF8] hover:underline"
              >
                Share QR Link →
              </button>
            </div>
          </div>
        )}
      </InstrumentCard>

      {/* Single 52px Barbie Pink Primary CTA */}
      <PrimaryButton
        testId="create-submit"
        disabled={signedIn ? !canSubmitSignedIn : inflight}
        onClick={() => void submitBill()}
      >
        {inflight
          ? "Creating..."
          : created
            ? "Split Created"
            : signedIn
              ? "Create Escrowed Split"
              : "Sign In to Create Split"}
      </PrimaryButton>

      {txError ? (
        <p role="status" className="text-center text-[12px] text-[#F59E0B]">
          {txError}
        </p>
      ) : null}

      {inflight || snapshot.stage === "failed" ? (
        <TxFlightStrip snapshot={snapshot} captionTestId="create-lifecycle" onRetry={() => retry()} />
      ) : null}

      {created ? (
        <Link
          href={`/bills/${encodeURIComponent(created)}`}
          className="text-center text-[14px] font-semibold text-[#38BDF8]"
        >
          Open Escrow Ticket →
        </Link>
      ) : null}

      <div className="flex justify-center">
        <V3CompanionPill
          href="https://tandabill.world/proofs/"
          label="Details on tandabill.world ↗"
          testId="create-companion-pill"
        />
      </div>

      {/* Itemized + Tip Sheet */}
      <DetailSheet
        open={itemizedOpen}
        onClose={() => setItemizedOpen(false)}
        title="Itemized + Tip"
        testId="create-itemized-sheet"
      >
        <div className="space-y-4">
          <div className="space-y-2.5">
            {itemLines.map((val, idx) => (
              <div key={idx} className="flex items-center justify-between gap-3">
                <label htmlFor={`item-line-${idx}`} className="text-[14px] text-[#94A0B8]">
                  {idx === 0 ? "Your items" : `Guest ${idx} items`}
                </label>
                <input
                  id={`item-line-${idx}`}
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
              <label htmlFor="item-tax" className="text-[14px] text-[#94A0B8]">
                Tax
              </label>
              <input
                id="item-tax"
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

          <div className="v3-divider flex items-center justify-between pt-3 text-[14px]">
            <span className="text-[#94A0B8]">Total</span>
            <span className="font-semibold tabular-nums text-[#38BDF8]">
              ${formatAtomicUnits(itemizedCalc.grandTotalUnits, 6, 2)} USDC
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setTokenSym("USDC");
              setAmount(formatAtomicUnits(itemizedCalc.grandTotalUnits, 6, 2));
              setItemizedOpen(false);
            }}
            className="v3-well-btn w-full"
          >
            Apply Total to Split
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
        />
      </DetailSheet>

      {authModalOpen ? (
        <InAppAuthDialog
          open={authModalOpen}
          redirectPath="/create"
          onClose={() => setAuthModalOpen(false)}
          title="Sign in to create your split"
        />
      ) : null}
    </>
  );
}
