"use client";

import { usePathname, useRouter } from "next/navigation";

/**
 * U5-P0b (owner directive 2026-12-13): the New tab's segmented control —
 * "Create | My Splits | Live Receipts". One route (/create) with a ?view=
 * discriminator; each segment is 36px (h-9 + data-tap-tight, owner V1-C 12-14).
 * Reviewer-safe: pure client-side routing, zero fetch on mount.
 */
const VIEWS = [
  { key: "create", label: "Create" },
  { key: "my-splits", label: "My Splits" },
  { key: "live-receipts", label: "Live Receipts" },
] as const;

export function CreateSegmentedTabs({ active }: { active: string }) {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <div
      role="group"
      aria-label="New bill views"
      className="flex w-full gap-1 rounded-xl border border-white/10 bg-white/5 p-1"
    >
      {VIEWS.map((v) => {
        const on = v.key === active;
        return (
          <button
            key={v.key}
            type="button"
            data-tap-tight
            aria-pressed={on}
            data-state={on ? "on" : "off"}
            data-testid={`create-seg-${v.key}`}
            className={`h-9 flex-1 rounded-lg px-1 text-center text-2xs font-semibold transition-colors ${
              on
                ? "bg-[#38BDF8]/15 text-[#38BDF8]"
                : "text-slate-400"
            }`}
            onClick={() => router.push(`${pathname}?view=${v.key}`)}
          >
            {v.label}
          </button>
        );
      })}
    </div>
  );
}