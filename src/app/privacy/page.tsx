import { CHAIN } from "@/config/chainProfile";
import Link from "next/link";
import Image from "next/image";
import { Page } from "@/components/PageLayout";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";

const BACK_ARROW_SVG = (<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="inline-block shrink-0"><path d="M13 8H3M7 4l-4 4 4 4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /></svg>);
const NE_ARROW_SVG = (<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="inline-block shrink-0"><path d="M3 3h6v6M3 9l6-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>);

// COMPLIANCE (docs.world.org/mini-apps/guidelines/policy §Legal, fetched
// 2026-11-27): "All apps that collect and store data from the user must
// request access and gain approval from the user" + data minimization.
// This page is the required disclosure surface. Content law: every claim
// here is TRUE OF THE CODE · read src/app/api/* before writing a line there.
export const metadata = {
  title: "Tanda · Privacy",
  description: "What Tanda stores, why, and how to get it removed.",
};

export default function Privacy() {
  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          title="Privacy"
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
      <h1 className="text-xl font-semibold">Privacy</h1>
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-500">
        {CHAIN.privacyLine}
      </p>
      <section>
        <h2 className="mb-1 font-semibold">What we store</h2>
        <ul className="list-disc pl-5 opacity-90">
          <li>
            Your wallet address and World ID username when you sign in · used
            to show your bills. No email, no phone, no device fingerprint.
          </li>
          <li>
            Bill data you create: participants&apos; addresses, amounts, and
            settlement events. These are also visible on-chain, which is the
            point of the product.
          </li>
          <li>
            Notification tokens only if you explicitly enable them
            (in-app consent gate). Disable any time.
          </li>
        </ul>
      </section>
      <section>
        <h2 className="mb-1 font-semibold">What we never do</h2>
        <p className="opacity-90">
          No third-party trackers, no advertising IDs, no sale of data. We
          request the minimum World ID fields needed to prove one-human-one-seat; nullifier proofs are verified and not retained beyond the
          settlement record.
        </p>
      </section>
      <section>
        <h2 className="mb-1 font-semibold">How settlement works</h2>
        <p className="opacity-90">
          Bills settle on World Chain Mainnet (480) through non-custodial
          TandaBillFactory / TandaRouter pull-claim escrow at a $0.00 fee, and
          expired claims self-rescue via refundExpired() after 72h. Optional
          balance placement uses third-party non-custodial Morpho Re7 vaults;
          variable rates carry third-party smart-contract risk.
          TandaHBS v5.4.1 scores standing from public on-chain data, read-only.
        </p>
      </section>
      <section>
        <h2 className="mb-1 font-semibold">Your control</h2>
        <p className="opacity-90">
          On-chain entries are immutable by design; the off-chain index
          (read-only views) can be purged for your address on request. Email
          {" "}
          <a
            className="text-sky-500 underline"
            href="mailto:tandabill-support@agentmail.to"
          >
            tandabill-support@agentmail.to
          </a>{" "}
          with your address and we will confirm removal.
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
          aria-current="page"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 text-xs font-semibold text-sky-400"
        >
          Privacy
        </Link>
        <Link
          href="/terms"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-surface px-3.5 text-xs font-medium text-slate-300 hover:border-sky-500/40"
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
