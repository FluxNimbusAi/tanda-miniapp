import { redirect } from "next/navigation";

// U5-P0 (owner directive 2026-12-13): /bills folds into the New tab's
// "My Splits" view. Old deep links (bookmarks, shared links) land on
// /create?view=my-splits — the dashboard content moved there intact
// (BillsDashboard + StewardshipCloseoutCard render in that view). The
// /bills/[id] and /bill/[address] deep links are unchanged.
export default function BillsPage() {
  redirect("/create?view=my-splits");
}