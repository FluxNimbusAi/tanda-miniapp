"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS: ReadonlyArray<{
  id: string;
  label: string;
  href: string;
  matches: (pathname: string) => boolean;
}> = [
  {
    id: "overview",
    label: "Overview",
    href: "/",
    matches: (p) => p === "/" || p === "/home",
  },
  {
    id: "split",
    label: "Split Bill",
    href: "/create",
    matches: (p) => p.startsWith("/create") || p.startsWith("/bills") || p.startsWith("/bill/"),
  },
  {
    id: "reserves",
    label: "Reserves",
    href: "/save",
    matches: (p) => p.startsWith("/save"),
  },
  {
    id: "trust",
    label: "Trust Scan",
    href: "/#wallet-trust-showcase",
    matches: (p) => p.startsWith("/trust"),
  },
  {
    id: "learn",
    label: "Learn",
    href: "/learn",
    matches: (p) => p.startsWith("/learn"),
  },
  {
    id: "profile",
    label: "Profile",
    href: "/profile",
    matches: (p) => p.startsWith("/profile"),
  },
];

export function DesktopTopNav() {
  const pathname = usePathname() ?? "/";

  return (
    <nav
      aria-label="Primary desktop navigation"
      data-testid="desktop-top-nav"
      className="tb-desktop-top-nav min-[960px]:flex items-center gap-1.5 border-t border-slate-800/60 py-2"
    >
      {NAV_ITEMS.map((item) => {
        const active = item.matches(pathname);
        return (
          <Link
            key={item.id}
            href={item.href}
            data-testid={`desktop-nav-${item.id}`}
            aria-current={active ? "page" : undefined}
            className={`inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition ${
              active
                ? "bg-slate-800/90 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                : "text-slate-400 hover:bg-slate-900/70 hover:text-slate-100"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export default DesktopTopNav;
