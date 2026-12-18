import Image from "next/image";
import { auth } from "@/auth";
import { loadSnapshot } from "@/lib/snapshot";
import { billsForPayee, settlementRows } from "@/lib/snapshot-view";
import { newestFirst } from "@/lib/feedSelector";
import { Page } from "@/components/PageLayout";
import { HomeLive } from "@/components/HomeLive";
import { HomeProofBar } from "@/components/HomeLive/proofBar";
import { HomeHero } from "@/components/Home/Hero";
import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";
import { HowItWorks } from "@/components/Home/HowItWorks";
import { BottomStrip } from "@/components/BottomStrip";
import { HeaderAccountPill } from "@/components/HeaderAccountPill";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";

// UX-TRUST P0: ONE canonical Home (superseding retired ModeGate) structured into
// 4 alternating Obsidian Chapters (01 Non-Custodial Escrow Hero, 02 TandaHBS
// Trust Oracle, 03 Escrow Mechanics, 04 Deep FAQ & Verification Directory) uncaged
// to 1080px on desktop (>=960px).
export default async function Home({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth().catch(() => null);
  const user = session?.user as { username?: string; walletAddress?: string } | undefined;
  const greeting = user?.username ?? null;
  const sp = (await searchParams) ?? {};
  const rawScan = typeof sp.scan === "string" ? sp.scan : "";
  const scanTarget = rawScan.length > 0 ? rawScan : null;
  const rawTo = typeof sp.to === "string" ? sp.to : "";
  const groupSeeds = Array.from(
    new Set(
      rawTo
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ).slice(0, 8);
  const snap = await loadSnapshot().catch(() => null);
  const openBills =
    greeting && snap
      ? billsForPayee(snap, (user?.walletAddress ?? "").toLowerCase()).length
      : 0;
  const settledTop = snap
    ? (newestFirst(settlementRows(snap))[0] as { bill_id?: string } | undefined)
    : undefined;
  const liveBillHref = settledTop?.bill_id ? `/bills/${settledTop.bill_id}` : "/proofs";

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          title="Home"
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
          endAdornment={
            <div className="flex min-w-0 max-w-full items-center gap-1 sm:gap-1.5">
              <HeaderAccountPill hideUsername={Boolean(greeting)} />
              <UnifiedAuthDock variant="topbar" redirectPath="/" compact />
            </div>
          }
        />
      </Page.Header>
      <Page.Main className="tb-page-main-bleed flex w-full flex-col gap-0 p-0 min-[960px]:max-w-none min-[960px]:px-0 overscroll-none">
        {/* Chapter 01: Obsidian Canvas */}
        <div
          data-testid="home-chapter-01"
          className="obsidian-chapter-obsidian py-3 min-[640px]:py-8 min-[960px]:py-12"
        >
          <div className="tb-chapter-inner mx-auto flex w-full max-w-[1080px] flex-col gap-2.5 px-4 min-[640px]:gap-5 min-[640px]:px-5 min-[960px]:gap-6 min-[960px]:px-8">
            {session && greeting && (
              <div className="flex w-full flex-nowrap items-center justify-between gap-2">
                <p data-testid="home-greeting" className="min-w-0 truncate text-sm font-medium text-slate-300">
                  @{greeting} ✓
                </p>
              </div>
            )}
            <HomeLive />
            <HomeHero signedIn={!!session} liveBillHref={liveBillHref} />
          </div>
        </div>

        {/* Chapter 02: Full-Bleed Midnight Band */}
        <div
          data-testid="home-chapter-02"
          className="obsidian-chapter-midnight py-3.5 pb-10 min-[640px]:py-10 min-[960px]:py-16"
        >
          <div className="tb-chapter-inner mx-auto flex w-full max-w-[1080px] flex-col gap-4 px-4 min-[640px]:gap-6 min-[640px]:px-5 min-[960px]:px-8">
            <WalletTrustShowcase
              signedIn={!!session}
              walletAddress={user?.walletAddress ?? null}
              compactOnHome
              scanTarget={scanTarget}
              groupSeeds={groupSeeds}
            />
            {openBills === 0 && <HomeProofBar />}
            <a
              href="#how-it-works"
              data-testid="home-scroll-cue"
              className="obsidian-tonal-well inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-5 py-2 text-xs font-semibold text-slate-200 transition hover:text-sky-200 min-[960px]:w-auto min-[960px]:self-start"
            >
              03 · How escrow protects every seat{"\u00A0"}↓
            </a>
          </div>
        </div>

        {/* Chapters 03 & 04 */}
        <HowItWorks />
      </Page.Main>
      <BottomStrip />
    </Page>
  );
}
