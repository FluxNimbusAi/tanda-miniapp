import { permanentRedirect } from "next/navigation";

// UX-TRUST P0 (owner brief 12-03) /guide rewrite: the old page shipped stale
// pre-cutover rehearsal-chain copy AND stripped the 5-tab shell behind a
// back-link header. The consumer walkthrough it carried now lives INSIDE the
// canonical Home scroll section (#how-it-works, the sole copy source), so the
// route redirects (308) instead of rendering any HTML of its own: there is no
// /guide DOM left to go stale. Deep links survive; the tab shell never
// breaks. C6 note: this header stays free of banned identifiers on purpose,
// the gate scans raw source including comments.
// Golden: src/app/__tests__/guideFalsifiable.golden.test.ts.
export default function GuidePage() {
  permanentRedirect("/#how-it-works");
}
