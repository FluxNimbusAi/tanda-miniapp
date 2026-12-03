"use client";
import Image from "next/image";
// W2.5-3 dual-mode gate. useMiniKit().isInstalled is the live view of
// MiniKit.isInstalled() that MiniKitProvider resolves on mount; until it
// resolves (SSR + first paint) the gate renders the browser lane, so the
// public route never flashes the wallet wall. Full-app lane is byte-identical
// to the old landing hero (W2.5-3 moved it here; nothing else changed).
import { Page } from "@/components/PageLayout";
import { AuthButton } from "@/components/AuthButton";
import { EmptyState } from "@/components/EmptyState";
import { ProofBarClient } from "@/components/HomeLive/proofBarClient";
import { BottomStrip } from "@/components/BottomStrip";
import { useMiniKit } from "@worldcoin/minikit-js/minikit-provider";
import { useRouter } from "next/navigation";

export const ModeGate = () => {
  const { isInstalled } = useMiniKit();
  const router = useRouter();

  // APP-1 (t_f16cf60b): null = MiniKit still resolving. Falling through to
  // LiveExplorer here FLASHED the browser mode at World App users for a
  // beat — a splash-first entry is the native-app cue and kills the flash.
  if (isInstalled !== true && isInstalled !== false) {
    return (
      <Page>
        <Page.Header className="p-0">
          <div className="flex items-center gap-2 px-4 py-2">
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />
            <span className="text-sm font-semibold">TandaBill</span>
          </div>
        </Page.Header>
        <Page.Main className="flex flex-col items-center justify-center gap-3 px-6 text-center">
          <p
            className="text-xs font-bold uppercase tracking-[0.2em] text-sky-500"
            data-testid="app-splash-kicker"
          >
            TandaBill
          </p>
          <p className="font-semibold" style={{ fontSize: "clamp(1.2rem, 5vw, 1.6rem)" }}>
            Funded means funded.
          </p>
        </Page.Main>
        <BottomStrip />
      </Page>
    );
  }

  if (isInstalled === true) {
    return (
      <Page>
        <Page.Main className="flex flex-col items-center justify-center gap-8 px-6 text-center">
          <div className="grid gap-2">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-500">
              TandaBill
            </p>
            <h1
              className="font-semibold"
              style={{
                fontSize: "clamp(1.5rem, 6vw, 2.1rem)",
                lineHeight: 1.15,
              }}
            >
              Funded means funded.
            </h1>
            <p className="text-sm opacity-85">
              USDC sits in escrow from day one. When everyone confirms, money
              moves — nobody can ghost your payout.
            </p>
          </div>
          <AuthButton />
          <footer className="mt-10 flex items-center justify-center gap-4 text-xs opacity-70" data-testid="compliance-links">
            <a href="/privacy" className="underline">Privacy</a>
            <a href="/terms" className="underline">Terms</a>
            <a href="mailto:tandabill-support@agentmail.to" className="underline">Support</a>
          </footer>
        </Page.Main>
        <BottomStrip />
      </Page>
    );
  }

  // M2 UNIFIED HOME (t_a68861ea, owner directive 2026-12-02): root / renders
  // the Home world for every visitor — same pitch, same buttons, same tab
  // truth. The old lane (LiveExplorer content under a lit Home tab) created
  // the double-tap ghost: highlight said Home, pixels said Explorer. The
  // public proof feed now lives where its tab points (/proofs), never here.
  return (
    <>
      <Page>
        <Page.Header className="p-0">
          <div className="flex items-center gap-2 px-4 py-2">
            <Image src="/brand/navbar-mark.png" alt="TandaBill brand mark" width={36} height={36} unoptimized className="object-contain" data-testid="navbar-brand-mark" />
            <span className="text-sm font-semibold">TandaBill</span>
          </div>
        </Page.Header>
        <Page.Main className="flex flex-col gap-4 px-6 pt-6 justify-center">
          <EmptyState onCreate={() => router.push("/create")} />
          <ProofBarClient />
        </Page.Main>
      </Page>
      <BottomStrip />
    </>
  );
};
