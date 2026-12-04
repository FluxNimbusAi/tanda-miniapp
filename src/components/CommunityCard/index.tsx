"use client";
import { CONFIG } from "@/lib/config";
import { probeCapability } from "@/lib/capability";
import { useEffect, useState } from "react";

/**
 * GATE-UX (t_e2e1f9a1): quiet community + $TANDA footer card for /profile.
 * 85/15 discipline: neutral surface, ONE sky accent family, the shield-rim
 * gradient only as a 1px hairline. $TANDA is engagement-only (product law) —
 * the copy says so and never links it to settlement.
 * P2A-DEVICE-3 (owner phone catch 12-15) — V1 STORE-REVIEW PROTECTION: the
 * loyalty token must NOT be visible inside World App. When the capability
 * probe says 'worldapp' (MiniKit installed — same one-probe-after-mount
 * pattern as FooterTagline, SSR stays visible, no hydration race), the
 * $TANDA blurb sentence and the $TANDA-on-Fusion row hide; social links
 * stay, unfrozen lanes untouched. Outside World App the card renders fully.
 */
export const CommunityCard = () => {
  const [inWorldApp, setInWorldApp] = useState(false);
  useEffect(() => {
    setInWorldApp(probeCapability() === "worldapp");
  }, []);
  return (
    <section
      data-testid="profile-community"
      className="shield-rim rounded-2xl bg-neutral-900/60 p-4"
    >
      <p className="text-sm font-medium text-neutral-200">Community &amp; rewards</p>
      {!inWorldApp && (
        <p className="mt-1 text-xs leading-relaxed text-neutral-500">
          Follow the ledger, join the group chat, or peek at $TANDA — the
          World ID-gated loyalty token for streaks and share rewards.
          Bill settlement stays USDC & $WLD; $TANDA never touches checkout.
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <a
          href={CONFIG.social.x}
          target="_blank"
          rel="noreferrer"
          data-testid="community-x"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-3.5 font-medium text-sky-300 active:bg-sky-500/20"
        >
          <span aria-hidden>𝕏</span> Twitter
        </a>
        <a
          href={CONFIG.social.telegram}
          target="_blank"
          rel="noreferrer"
          data-testid="community-telegram"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-3.5 font-medium text-sky-300 active:bg-sky-500/20"
        >
          <span aria-hidden>✈</span> Telegram
        </a>
        <a
          href={`mailto:${CONFIG.social.email}`}
          data-testid="community-email"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-3.5 font-medium text-sky-300 active:bg-sky-500/20"
        >
          <span aria-hidden>✉</span> Email
        </a>
        {/* P2A-DEVICE-3: the $TANDA loyalty row is the store-review surface —
            renders ONLY outside World App (frozen lane, never promoted in-app). */}
        {!inWorldApp && (
          <a
            href={CONFIG.tanda.fusionUrl}
            target="_blank"
            rel="noreferrer"
            data-testid="community-tanda"
            className="ml-auto rounded-full border border-sky-500/40 px-3 py-1 text-xs font-medium text-sky-500 min-h-[44px] inline-flex items-center"
          >
            {CONFIG.tanda.symbol} on Fusion
          </a>
        )}
      </div>
    </section>
  );
};
