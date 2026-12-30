import { CHAIN } from "@/config/chainProfile";
import Link from "next/link";
import Image from "next/image";
import { Page } from "@/components/PageLayout";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";

const BACK_ARROW_SVG = (<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="inline-block shrink-0"><path d="M13 8H3M7 4l-4 4 4 4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /></svg>);
const NE_ARROW_SVG = (<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="inline-block shrink-0"><path d="M3 3h6v6M3 9l6-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>);

// COMPLIANCE surface #2 (World review §User Support + §Legal). Terms kept
// short and true: what the contract does, what it does not promise. The
// R1 network-status sentence (Flux ruling 2026-11-27) appears verbatim.
export const metadata = {
  title: "Tanda · Terms",
  description: "The rules the contract enforces, in plain words.",
};

export default function Terms() {
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          title="Terms"
          className="max-phone:gap-4!"
          startAdornment={
            <Image
              src="/brand/navbar-mark.png"
              alt="TandaBill brand mark"
              width={40}
              height={40}
              unoptimized
              className="object-contain"
              data-testid="navbar-brand-mark"
            />
          }
          endAdornment={null}
        />
      </Page.Header>
      <Page.Main className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-6 py-10 text-sm leading-relaxed">
      <h1 className="text-xl font-semibold">Terms</h1>
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-500">
        {CHAIN.termsLine}
      </p>
      <section>
        <h2 className="mb-1 font-semibold">What Tanda does</h2>
        <p className="opacity-90">
          Every seat in a bill is one verified human (World ID). Money enters
          non-custodial TandaBillFactory / TandaRouter pull-claim escrow on
          World Chain Mainnet (480) at a $0.00 fee, and each payout is a
          pull-claim the recipient executes. Expired claims self-rescue via
          refundExpired() after 72h. Optional balance placement uses
          third-party non-custodial Morpho Re7 vaults; variable rates carry
          third-party smart-contract risk. TandaHBS v5.4.1 scores standing
          read-only from public on-chain data. No custody, no fees taken by
          us, no admin override of escrow.
        </p>
      </section>
      <section>
        <h2 className="mb-1 font-semibold">What you accept</h2>
        <ul className="list-disc pl-5 opacity-90">
          <li>
            On-chain settlement is final once executed; disputes before
            execution follow the bill&apos;s confirm window.
          </li>
          <li>
            {CHAIN.balanceBullet}
          </li>
          <li>
            You are responsible for the accuracy of bills you create.
          </li>
        </ul>
      </section>
      <section>
        <h2 className="mb-1 font-semibold">Contact</h2>
        <p className="opacity-90">
          Support and data requests:{" "}
          <a
            className="text-sky-500 underline"
            href="mailto:tandabill-support@agentmail.to"
          >
            tandabill-support@agentmail.to
          </a>
          . We answer in the order received.
        </p>
      </section>
      <div role="group"
        aria-label="Legal navigation"
        data-testid="legal-nav"
        className="flex flex-wrap items-center gap-3 border-t border-line pt-4"
      >
        <Link
          href="/"
          data-testid="legal-back-home"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold text-sky-400 hover:border-sky-500/50 gap-1"
        >
          {BACK_ARROW_SVG} Back to Home
        </Link>
        <Link
          href="/privacy"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-surface px-3.5 text-xs font-medium text-slate-300 hover:border-sky-500/40"
        >
          Privacy
        </Link>
        <Link
          href="/terms"
          aria-current="page"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 text-xs font-semibold text-sky-400"
        >
          Terms
        </Link>
        <a
          href="https://tandabill.world/support/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-surface px-3.5 text-xs font-medium text-slate-300 hover:border-sky-500/40 gap-1"
        >
          Support Center {NE_ARROW_SVG}
        </a>
      </div>
      </Page.Main>
      </Page>
  );
}
