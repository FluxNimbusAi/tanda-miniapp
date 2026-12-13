"use client";

import { TabItem, Tabs } from "@worldcoin/mini-apps-ui-kit-react";
import { Home, List, PiggyBank, Plus, User } from "iconoir-react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Bottom navigation — M5 LAW (owner directive 2026-12-02, phone walk):
 * FIVE distinct tabs, each mapped 1-to-1 to its own route. The old
 * home->"/bills" alias IS the 2x-tap flip bug: Home and Bills shared one
 * tab, so tapping Home from Home bounced between / and /bills. Dead now.
 * (supersedes t_ux2_audit 4-tab map and the M2 root-toggle derivation)
 */
const TAB_ROUTES: Record<string, string> = {
  home: "/",
  bills: "/bills",
  new: "/create",
  save: "/save",
  profile: "/profile",
};

// Exact 1-to-1 highlight derivation: longest owned prefix wins; bill
// detail deep-links (/bill/0x..) belong to the Bills world, not Home.
// Wave U2 (owner 2026-12-13): /proofs and the /explorer alias are subpages,
// not tabs — they fall through to Home.
export function tabFor(pathname: string): string {
  if (pathname === "/" || pathname === "/home") return "home";
  if (pathname.startsWith("/bills") || pathname.startsWith("/bill/")) return "bills";
  if (pathname.startsWith("/create")) return "new";
  if (pathname.startsWith("/save")) return "save";
  if (pathname.startsWith("/profile") || pathname.startsWith("/guide")) return "profile";
  return "home";
}

export const Navigation = () => {
  const pathname = usePathname();
  const router = useRouter();
  const value = tabFor(pathname);

  // BATON-C-3 [t_6fcccd4a]: min-h-12 (48px) per tab stays — 5 tabs at 360px
  // = 72px each, labels Home/Bills/New/Save/Profile fit one line.
  return (
    // C-9 (t_cbc01a11): bottom-nav-tabs is the CSS hook the globals.css
    // active-accent rule keys on.
    <Tabs
      value={value}
      className="bottom-nav-tabs"
      onValueChange={(v: string) => router.push(TAB_ROUTES[v] ?? "/")}
    >
      <TabItem value="home" icon={<Home />} label="Home" className="min-h-12" />
      <TabItem value="bills" icon={<List />} label="Bills" className="min-h-12" />
      <TabItem value="new" icon={<Plus />} label="New" className="min-h-12" />
      <TabItem value="save" icon={<PiggyBank />} label="Save" className="min-h-12" />
      <TabItem value="profile" icon={<User />} label="Profile" className="min-h-12" />
    </Tabs>
  );
};
