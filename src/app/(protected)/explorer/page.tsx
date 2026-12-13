import { redirect } from "next/navigation";

// Wave U2 (owner dispatch 2026-12-13): the Explorer tab is retired — the
// 5-tab bar is Home | Bills | New | Save | Profile, and the live ledger
// lives on /proofs. /explorer stays as a permanent alias so old links, QR
// codes and the not-found lane land on /proofs instead of 404ing.
export default function ExplorerPage() {
  redirect("/proofs");
}
