import type { Metadata } from "next";
import { clampOpenTableSeats } from "@/lib/openTableLink";
import { buildCreateRouteMetadata } from "@/lib/routeTitleMatrix";
import { V3SplitComposer } from "@/components/CreateBillForm/V3SplitComposer";
import { AppTabShell } from "@/components/v3/V3Primitives";

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const sp = (searchParams ? await searchParams : {}) ?? {};
  const rawView = typeof sp.view === "string" ? sp.view : undefined;
  return buildCreateRouteMetadata(rawView);
}

/**
 * HBS_Pass3.12b: /new routes directly to the bill creation surface (zero 404)
 * with identical cold Open Table QR toggle and pre-hydration link fallback.
 */
export default async function NewSplitPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = (searchParams ? await searchParams : {}) ?? {};
  const openTable = sp.openTable === "1";
  const openTableSeats = openTable
    ? (clampOpenTableSeats(typeof sp.seats === "string" ? sp.seats : null) ?? 3)
    : 3;

  return (
    <AppTabShell
      title="TandaBill"
      subtitle="Non-custodial group split"
      mainTestId="tab-create"
    >
      <V3SplitComposer
        basePath="/new"
        initialTableMode={openTable ? "opentable" : "usernames"}
        initialOpenTableSeats={openTableSeats}
      />
    </AppTabShell>
  );
}
