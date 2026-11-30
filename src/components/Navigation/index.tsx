"use client";

import Image from "next/image";
import { TabItem, Tabs } from "@worldcoin/mini-apps-ui-kit-react";
import { Bank, Home, Plus, User } from "iconoir-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Bottom navigation (mobile-first, World mini-app guidelines) — but the
 * tabs are ROUTES, not decoration (t_ux2_audit defect 1: the shipped TODO
 * "these currently don't link anywhere" is dead). Active tab derives from
 * the pathname so deep links (/bill/0x…) still highlight Home; tapping a
 * tab pushes its real route.
 */
const TAB_ROUTES: Record<string, string> = {
  home: "/bills",
  new: "/create",
  wallet: "/proofs",
  profile: "/profile",
};

export const Navigation = () => {
  const pathname = usePathname();
  const router = useRouter();
  const sp = useSearchParams();
  const isNew = sp.get("intent") === "create";
  const value =
    Object.entries(TAB_ROUTES).find(([, route]) =>
      route === "/home"
        ? (pathname === "/home" || pathname.startsWith("/bill")) && !isNew
        : route.startsWith("/home")
          ? pathname.startsWith("/home") && isNew
          : pathname.startsWith(route),
    )?.[0] ?? "home";

  // BATON-C-3 [t_6fcccd4a]: the ui-kit TabItem box is intrinsic-height
  // (icon 26px + gap 4px + label 11px = 41px) — below the WCAG 44px and
  // Material 48px touch floors measured live on app.tandabill.world at
  // 360/390px. min-h-12 (48px) is passed via TabItem's own className slot
  // (merged last through cn()), so no vendor fork is needed. The safe-area
  // home-indicator inset lives on the <nav> wrapper in (protected)/layout.tsx.
  return (
    <Tabs
      value={value}
      onValueChange={(v: string) => router.push(TAB_ROUTES[v] ?? "/home")}
    >
      {/* BATON-B-FINISH (t_39691418): compact brand mark at the top of the nav —
          shield crop (90,108,1206,1224) in 1295^2, pinned bytes
          21008931c9d8e562354710bd4d6796081b1bf6d41531e15ea6df8e55ef2f85d7 (9,480 B). */}
      <Image
        src="/brand/navbar-mark.png"
        alt="TandaBill brand mark"
        width={40}
        height={40}
        unoptimized
        className="rounded-full mx-6 mt-3"
        data-testid="navbar-brand-mark"
      />
      <TabItem value="home" icon={<Home />} label="Home" className="min-h-12" />
      <TabItem value="new" icon={<Plus />} label="New" className="min-h-12" />
      <TabItem value="wallet" icon={<Bank />} label="Explorer" className="min-h-12" />
      <TabItem value="profile" icon={<User />} label="Profile" className="min-h-12" />
    </Tabs>
  );
};
