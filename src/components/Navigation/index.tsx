"use client";

import { useEffect } from "react";
import Link from "next/link";
import { TabItem, Tabs } from "@worldcoin/mini-apps-ui-kit-react";
import { Home, PiggyBank, Plus, User, OpenBook } from "iconoir-react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Bottom navigation (U5-P0 owner directive):
 * FIVE tabs Home | Save | New | Learn | Profile. Save rides on tab 2.
 * /bills is folded into New's "My Splits" view (/bills deep links redirect to
 * /create?view=my-splits server-side), so /bills + /bill/0x.. deep links
 * highlight NEW. Five distinct tabs mapped 1-to-1 to their own routes.
 */
const TAB_ROUTES: Record<string, string> = {
  home: "/",
  save: "/save",
  new: "/create",
  learn: "/learn",
  profile: "/profile",
};

const PREFETCH_ROUTES = Object.values(TAB_ROUTES);

// Exact 1-to-1 highlight derivation: longest owned prefix wins. The bills
// world (/bills, /bill/0x..) lives under NEW (My Splits). /proofs and
// the /explorer alias are subpages, not tabs, so they fall through to Home.
export function tabFor(rawPathname: string): string {
  const pathname = (rawPathname || "/").split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (pathname === "/" || pathname === "/home") return "home";
  if (pathname === "/save" || pathname.startsWith("/save/")) return "save";
  if (
    pathname === "/create" ||
    pathname.startsWith("/create/") ||
    pathname === "/new" ||
    pathname.startsWith("/new/") ||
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
  const pathname = usePathname() || "/";
  const router = useRouter();
  const value = tabFor(pathname);

  useEffect(() => {
    if (typeof router?.prefetch !== "function") return;
    for (const route of PREFETCH_ROUTES) {
      try {
        router.prefetch(route);
      } catch {
        // Ignore unavailable prefetch in static/test environments.
      }
    }
  }, [router]);

  // BATON-C-3: min-h-12 (48px) per tab stays; 5 tabs at 360px = 72px each.
  // Keep hidden prefetch Links outside .bottom-nav-tabs so C-9/C-18 selectors stay exact.
  return (
    <>
      <div className="sr-only" aria-hidden="true" data-testid="bottom-nav-prefetch-rail">
        {PREFETCH_ROUTES.map((route) => (
          <Link
            key={route}
            href={route}
            prefetch={true}
            tabIndex={-1}
            aria-hidden="true"
            data-testid={`nav-prefetch-${route === "/" ? "home" : route.slice(1)}`}
          />
        ))}
      </div>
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
    </>
  );
};
