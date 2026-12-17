import Image from "next/image";
import Link from "next/link";
import { auth } from "@/auth";
import { Page } from "@/components/PageLayout";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import { WorldCircleStudio } from "@/components/WorldCircleStudio";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";

export default async function CirclesPage() {
  const session = await auth().catch(() => null);
  const walletAddress =
    (session?.user as { walletAddress?: string } | undefined)?.walletAddress ?? null;

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          title="Circles & Trust"
          className="max-phone:gap-4!"
          startAdornment={
            <Image
              src="/brand/navbar-mark.png"
              alt="TandaBill brand mark"
              width={36}
              height={36}
              unoptimized
              className="object-contain"
              data-testid="navbar-brand-mark"
            />
          }
          endAdornment={
            <div className="flex items-center gap-1.5">
              <HeaderAccountPill />
              <UnifiedAuthDock variant="topbar" redirectPath="/circles" compact />
            </div>
          }
        />
      </Page.Header>
      <Page.Main
        className="flex w-full max-w-md flex-col items-center justify-start gap-3 mb-20 px-4 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] overscroll-none"
        data-testid="tab-circles"
      >
        <h1 className="sr-only">World Circles, Crypto Proofs, and Agent Guardrails</h1>
        <nav
          aria-label="Breadcrumbs"
          data-testid="circles-breadcrumbs"
          className="flex w-full items-center justify-between gap-2 text-xs"
        >
          <Link
            href="/"
            data-testid="circles-back-home"
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-line bg-surface px-3 font-semibold text-sky-400 hover:border-sky-500/50"
          >
            ← Back to Home
          </Link>
          <Link
            href="/#wallet-trust-showcase"
            data-testid="circles-to-trust"
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-line bg-surface px-3 font-medium text-sky-300 hover:border-sky-500/50"
          >
            Trust Scan →
          </Link>
        </nav>
        <WorldCircleStudio
          signedIn={!!session}
          walletAddress={walletAddress}
        />
        <p data-testid="circles-weights-note" className="w-full text-center text-[11px] opacity-70">
          Proprietary weights protected server-side.{" "}
          <a href="https://fluxnimbusai.com/tandabill/trust/" className="text-sky-400 hover:underline">Learn how →</a>
        </p>
      </Page.Main>
    </Page>
  );
}


