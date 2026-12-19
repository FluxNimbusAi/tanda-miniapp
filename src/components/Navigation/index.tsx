"use client";

import { TabItem, Tabs } from "@worldcoin/mini-apps-ui-kit-react";
import { Home, PiggyBank, Plus, User, OpenBook } from "iconoir-react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Bottom navigation — U5-P0 (owner directive 2026-12-13, gm_20261213_flux_2251):
 * FIVE tabs Home | Save | New | Learn | Profile — Save rides on tab 2.
 * /bills is folded into New's "My Splits" view (/bills deep links redirect to
 * /create?view=my-splits server-side), so the old Bills tab is gone and
 * /bills + /bill/0x.. deep links highlight NEW. M5 LAW preserved: five
 * distinct tabs, each mapped 1-to-1 to its own route; no shared-tab alias
 * (the old home->"/bills" 2x-tap flip bug stays dead).
 */
const TAB_ROUTES: Record<string, string> = {
  home: "/",
  save: "/save",
  new: "/create",
  learn: "/learn",
  profile: "/profile",
};

// Exact 1-to-1 highlight derivation: longest owned prefix wins. The bills
// world (/bills, /bill/0x..) now lives under NEW (My Splits). /proofs and
// the /explorer alias are subpages, not tabs — they fall through to Home.
export function tabFor(rawPathname: string): string {
  const pathname = (rawPathname || "/").split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (pathname === "/" || pathname === "/home") return "home";
  if (pathname === "/save" || pathname.startsWith("/save/")) return "save";
  if (
    pathname === "/create" ||
    pathname.startsWith("/create/") ||
    pathname === "/bills" ||
    pathname.startsWith("/bills/") ||
    pathname.startsWith("/bill/")
  )
    return "new";
  if (pathname === "/profile" || pathname.startsWith("/profile/") || pathname === "/guide" || pathname.startsWith("/guide/"))
    return "profile";
  if (pathname === "/learn" || pathname.startsWith("/learn/")) return "learn";
  return "home";
}

export const Navigation = () => {
  const pathname = usePathname() || (typeof window !== "undefined" ? window.location.pathname : "/");
  const router = useRouter();
  const value = tabFor(pathname);

  // BATON-C-3 [t_6fcccd4a]: min-h-12 (48px) per tab stays, 5 tabs at 360px
  // = 72px each, labels Home/Save/New/Learn/Profile fit one line.
  return (
    // C-9 (t_cbc01a11): bottom-nav-tabs is the CSS hook the globals.css
    // active-accent rule keys on.
    <Tabs
      value={value}
      className="bottom-nav-tabs"
      onValueChange={(v: string) => {
        if (v && TAB_ROUTES[v]) router.push(TAB_ROUTES[v]);
      }}
    >
      <TabItem value="home" icon={<Home />} label="Home" className="min-h-12" />
      <TabItem value="save" icon={<PiggyBank />} label="Save" className="min-h-12" />
      <TabItem value="new" icon={<Plus />} label="New" className="min-h-12" />
      <TabItem value="learn" icon={<OpenBook />} label="Learn" className="min-h-12" />
      <TabItem value="profile" icon={<User />} label="Profile" className="min-h-12" />
    </Tabs>
  );
};
