import { redirect } from "next/navigation";

// UX-TRUST P0 (owner brief 2026-12-03) — the split-home bug dies here: "/" is
// the ONE canonical Home (src/app/page.tsx), this legacy route only folds
// into it. Every old affordance that deep-linked "/home" (auth defaults,
// invite shells, portal entrypoints mid-Track-C) lands on the same pixels
// instead of a second homepage variant. No content, no capsule, no pill.
export default async function LegacyHome() {
  redirect("/");
}
