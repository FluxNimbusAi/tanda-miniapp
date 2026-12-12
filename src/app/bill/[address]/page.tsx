// ENGINE-52 (t_8e034a78) — the W2.5-4 invite shell FOLDED INTO the C4 public
// page. History: the shell lived in (protected)/bill/[address]/page.tsx
// (d44ada2), was zeroed by the 1dbcebf Data-API amputation, and Flux ruling
// 57876 (PR #57) keeps the protected route deleted — the single PUBLIC page
// owns /bill/[address]. So the invite path
// https://world.org/mini-app?app_id=…&path=/bill/{address} must again open the
// FULL TandaBill shell with the read-only auto-probe (initialBill), while
// every C4 law (PR #56) holds on the same path:
//   - public page, NO auth wall: session chrome is OPTIONAL (null-safe like
//     the #52 root-layout session-budget discipline — signed-out users get
//     the same trail + shell, minus the name/marble adornment);
//   - chain chip on EVERY render (UX-3 #7: this page NEVER implies real
//     funds unless the profile says so);
//   - generateMetadata + ADDRESS_RE validation + honest empty state.
// W2.5-4 parse pattern preserved: World App may hand the path through pre- or
// post-decoding — accept both; malformed escapes fall back to the raw value.
// No new state-machine surface: the component is unchanged apart from the
// optional initialBill it already accepts (TandaBill/index.tsx auto-probe
// lane, L380-381/L507-513).
// KAIZEN-1 (t_2eefc765, finding H1): the invite link now also carries
// ?amount/who/redirect; this page reads them through the fail-closed lane
// (parseInviteParams) and shows a pre-indexer invite banner. A crafted link
// can at worst paint sanitized display text; the redirect is never
// auto-followed — it only retargets the same-origin "Open TandaBill" link.
import Image from "next/image";
import { CHAIN } from "@/config/chainProfile";
import { FooterTagline } from "@/components/FooterTagline";
import { auth } from "@/auth";
import Link from "next/link";
import type { Metadata } from "next";
import { Page } from "@/components/PageLayout";
import { TandaBill } from "@/components/TandaBill";
import { Navigation } from "@/components/Navigation";
import { SettlementTimeline } from "@/components/SettlementTimeline";
import { TrailPending } from "@/components/TrailPending";
import { parseInviteParams } from "@/lib/inviteLink";
import { isKnownTerminalProofBill, resolveCanonicalBillAlias } from "@/lib/canonicalBills";
import { Marble, TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { isAddress, type Address } from "viem";

export const dynamic = "force-dynamic";

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

export function generateMetadata(): Metadata {
  return {
    title: "Tanda — bill invite & public settlement trail",
    description:
      "Open an invited bill in the Tanda shell or read one wallet's on-chain settlement history. " + CHAIN.fundsNote + ".",
  };
}

export default async function BillProfile({
  params,
  // KAIZEN-1: invite context (amount/who/redirect). OPTIONAL by contract —
  // direct visits carry nothing and render the byte-identical ENGINE-52 page.
  searchParams,
}: {
  params: Promise<{ address: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { address } = await params;
  // World App may hand the path through pre- or post-decoding; accept both.
  let raw = address;
  try {
    raw = decodeURIComponent(address);
  } catch {
    /* already decoded (or malformed escapes — fall through to the raw value) */
  }
  raw = resolveCanonicalBillAlias(raw) ?? raw;
  const valid = ADDRESS_RE.test(raw);
  // KZ-003 Part 2 (A1 two-tier, CoS RULING 4): the read-only trail tier
  // normalizes shape-valid any-casing addresses (broken EIP-55 -> lowercase)
  // so /api/settlements serves the trail instead of double false-blaming a
  // healthy one. The viem strict EIP-55 shell gate (W2.5-4) stays
  // byte-identical and feeds ONLY TandaBill initialBill — no new casing
  // reaches any write surface.
  const bill: string | null = valid
    ? (isAddress(raw) ? raw : raw.toLowerCase())
    : null;
  const shellBill: Address | null = isAddress(raw) ? (raw as Address) : null;
  // Session is an enhancement, never a gate (public page — signed-out renders
  // the identical trail + shell). auth() failing open is acceptable: the
  // chrome simply stays hidden.
  const session = await auth().catch(() => null);
  // KAIZEN-1 (H1) read lane — untrusted until sanitized (see inviteLink).
  const ctx = parseInviteParams(searchParams ? await searchParams : {});

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          startAdornment={
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />
          }
          title="Bill"
          endAdornment={
            <div className="flex items-center gap-2">
              {session?.user ? (
                <>
                  <p className="text-sm font-semibold">
                    {session.user.username}
                  </p>
                  <Marble
                    src={session.user.profilePictureUrl}
                    className="w-12"
                  />
                </>
              ) : (
                <p className="text-sm text-slate-400">Sign in to save your seat</p>
              )}
            </div>
          }
        />
      </Page.Header>
      <Page.Main className="flex flex-col items-center justify-start gap-4 mb-16 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
        <div className="grid w-full max-w-xl gap-4" data-testid="bill-profile">
          <header className="flex flex-col gap-2">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-500">
              Tanda
            </p>
            <h1 className="text-xl font-semibold">
              Bill invite &amp; public settlement trail
            </h1>
            <span
              className="w-fit rounded-full border border-amber-400/60 px-3 py-0.5 text-xs font-semibold text-amber-300"
              data-testid="chain-chip"
            >
              {CHAIN.chipName} — {CHAIN.fundsNote}
            </span>
          </header>
          {!valid ? (
            // KZ-003 Part 2 (A2): shape-fail copy is typo-framed, never
            // checksum-framed (shape-fail is not a checksum failure).
            <p className="text-sm opacity-80" data-testid="invalid-address">
              That address doesn&apos;t look right — check for typos.
            </p>
          ) : (
            <>
              {/* WORLD-CLASS AUDIT (owner 12-04): short display, full address
                  in a details fold — same convention as BillScreen #365. */}
              <p className="font-mono text-sm tabular-nums opacity-90" data-testid="bill-addr-short">
                {raw.slice(0, 10)}…{raw.slice(-6)}
              </p>
              {ctx.who !== null || ctx.amount !== null ? (
                <p
                  className="text-sm font-semibold rounded border border-sky-400/40 px-3 py-1.5 text-sky-300"
                  data-testid="invite-context"
                >
                  {ctx.who !== null
                    ? `@${ctx.who} invited you`
                    : "You were invited"}
                  {ctx.amount !== null ? ` — ${ctx.amount} USDC in escrow` : ""}{" "}
                  (link preview before indexing — contract state is the source
                  of truth)
                </p>
              ) : null}
              <div aria-live="polite" data-testid="trail-region">
                <TrailPending resolved={bill !== null} />
              </div>
              {bill ? (
                <>
                  {(() => {
                    const isProofTerminal = isKnownTerminalProofBill(bill);
                    const receiptHref = `/bills/${bill}${ctx.amount || ctx.who ? `?${new URLSearchParams({ ...(ctx.amount ? { amount: ctx.amount } : {}), ...(ctx.who ? { who: ctx.who } : {}) }).toString()}` : ""}`;
                    return isProofTerminal ? (
                      <Link
                        href={receiptHref}
                        data-testid="open-interactive-bill"
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-card-edge bg-[#171C2B] px-4 py-2.5 text-sm font-semibold text-sky-400 hover:border-sky-400"
                      >
                        Open verified Living Receipt →
                      </Link>
                    ) : (
                      <Link
                        href={receiptHref}
                        data-cta
                        data-testid="open-interactive-bill"
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-rose-500 px-4 py-2.5 text-sm font-bold text-[#090B10] hover:bg-rose-600"
                      >
                        Open bill receipt →
                      </Link>
                    );
                  })()}
                  {/* KZ-003 Part 2 (A2): the malformed-invite/owner-blame copy
                      is REMOVED from the shape-valid path — a client-side
                      casing issue never blames the bill owner. Shell probe
                      stays strict: only a true EIP-55 address mounts TandaBill
                      (W2.5-4: every write still requires the in-app gates). */}
                  {shellBill ? <TandaBill initialBill={shellBill} hidePromo /> : null}
                  {/* ui-t1 P2: lifecycle timeline - pure function of indexer reads */}
                  <SettlementTimeline bill={bill} />
                </>
              ) : null}
            </>
          )}
          <Link
            href={ctx.redirect ?? "/"}
            data-testid="open-tandabill"
            className="inline-flex min-h-[44px] items-center self-start text-sm text-sky-500 underline"
          >
            Open in app
          </Link>
        </div>
      </Page.Main>
      <FooterTagline />
      <Navigation />
    </Page>
  );
}
