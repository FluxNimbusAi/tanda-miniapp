"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { resolveClientDocumentTitle } from "@/lib/routeTitleMatrix";

export function RouteTitleSync() {
  const pathname = usePathname() ?? "/";

  useEffect(() => {
    const apply = () => {
      const search = typeof window !== "undefined" ? window.location.search : "";
      const hash = typeof window !== "undefined" ? window.location.hash : "";
      const targetPath =
        typeof window !== "undefined" && window.location.pathname
          ? window.location.pathname
          : pathname;
      const nextTitle = resolveClientDocumentTitle(targetPath, search, hash)
        ?? resolveClientDocumentTitle(pathname, search, hash);
      if (nextTitle && document.title !== nextTitle) {
        document.title = nextTitle;
      }
    };

    apply();
    window.addEventListener("popstate", apply);
    window.addEventListener("hashchange", apply);
    return () => {
      window.removeEventListener("popstate", apply);
      window.removeEventListener("hashchange", apply);
    };
  }, [pathname]);

  return null;
}

export default RouteTitleSync;
