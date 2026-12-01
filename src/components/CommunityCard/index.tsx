"use client";
import { CONFIG } from "@/lib/config";

/**
 * GATE-UX (t_e2e1f9a1): quiet community + $TANDA footer card for /profile.
 * 85/15 discipline: neutral surface, ONE sky accent family, the shield-rim
 * gradient only as a 1px hairline. $TANDA is engagement-only (product law) —
 * the copy says so and never links it to settlement.
 */
export const CommunityCard = () => (
  <section
    data-testid="profile-community"
    className="shield-rim rounded-2xl bg-neutral-900/60 p-4"
  >
    <p className="text-sm font-medium text-neutral-200">Community &amp; rewards</p>
    <p className="mt-1 text-xs leading-relaxed text-neutral-500">
      Follow the ledger, join the group chat, or peek at $TANDA — the
      World ID-gated loyalty token for streaks and share rewards.
      Bill settlement stays 100% USDC; $TANDA never touches checkout.
    </p>
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <a
        href={CONFIG.social.x}
        target="_blank"
        rel="noreferrer"
        data-testid="community-x"
        className="text-sky-500 hover:underline min-h-[44px] inline-flex items-center"
      >
        X / Twitter
      </a>
      <a
        href={CONFIG.social.telegram}
        target="_blank"
        rel="noreferrer"
        data-testid="community-telegram"
        className="text-sky-500 hover:underline min-h-[44px] inline-flex items-center"
      >
        Telegram
      </a>
      <a
        href={`mailto:${CONFIG.social.email}`}
        data-testid="community-email"
        className="text-sky-500 hover:underline min-h-[44px] inline-flex items-center"
      >
        Email
      </a>
      <a
        href={CONFIG.tanda.fusionUrl}
        target="_blank"
        rel="noreferrer"
        data-testid="community-tanda"
        className="ml-auto rounded-full border border-sky-500/40 px-3 py-1 text-xs font-medium text-sky-500 min-h-[44px] inline-flex items-center"
      >
        {CONFIG.tanda.symbol} on Fusion
      </a>
    </div>
  </section>
);
