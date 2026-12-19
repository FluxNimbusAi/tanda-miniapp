"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS: ReadonlyArray<{
  id: string;
  label: string;
  href: string;
  activeClass: string;
  matches: (pathname: string) => boolean;
}> = [
  {
    id: "home",
    label: "Home",
    href: "/",
    activeClass: "bg-[#F7931A]/15 text-[#F7931A]",
    matches: (p) => p === "/" || p === "/home",
  },
  {
    id: "save",
    label: "Save",
    href: "/save",
    activeClass: "bg-[#38BDF8]/15 text-[#38BDF8]",
    matches: (p) => p === "/save" || p.startsWith("/save/"),
  },
  {
    id: "new",
    label: "New",
    href: "/create",
    activeClass: "bg-[#EC4899]/15 text-[#EC4899]",
    matches: (p) =>
      p === "/create" ||
      p.startsWith("/create/") ||
      p === "/bills" ||
      p.startsWith("/bills/") ||
      p.startsWith("/bill/"),
  },
  {
    id: "learn",
    label: "Learn",
    href: "/learn",
    activeClass: "bg-slate-800/90 text-[#FFFFFF]",
    matches: (p) => p === "/learn" || p.startsWith("/learn/"),
  },
  {
    id: "profile",
    label: "Profile",
    href: "/profile",
    activeClass: "bg-slate-800/90 text-[#FFFFFF]",
    matches: (p) => p === "/profile" || p.startsWith("/profile/"),
  },
];

export function DesktopTopNav() {
  const rawPathname = usePathname() ?? "/";
  const pathname = rawPathname.split(/[?#]/)[0].replace(/\/+$/, "") || "/";

  return (
    <nav
      aria-label="Primary desktop navigation"
      data-testid="desktop-top-nav"
      className="tb-desktop-top-nav min-[960px]:flex items-center gap-1.5 border-t border-slate-800/60 py-2 min-[960px]:border-t-0 min-[960px]:py-0"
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
                ? `${item.activeClass} shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]`
                : "text-[#94A3B8] hover:bg-slate-900/70 hover:text-[#F1F5F9]"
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
