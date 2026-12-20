"use client";
import { useEffect } from "react";
import { reportClientBoundaryCrash } from "@/lib/clientCrashReporter";

/**
 * GATE-UX (t_e2e1f9a1): a crashed route used to render nothing (hydration
 * failure looked like success). This boundary names the failure, offers a
 * retry, and reports to console.error for log-catch visibility.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[tanda-bill:route-error]", error?.message, error?.digest);
    reportClientBoundaryCrash(error, "app/(protected)/error");
  }, [error]);
  return (
    <main className="flex min-h-[60dvh] flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-base font-semibold text-neutral-100">
        This section hit a snag: your money is untouched.
      </p>
      <p className="text-xs text-neutral-500">
        Bills are secured on World Chain; nothing here moved funds.
        {error?.digest ? ` Ref: ${String(error.digest).slice(0, 8)}` : ""}
      </p>
      <button
        type="button"
        onClick={reset}
        data-cta
        data-testid="route-error-retry"
        className="mt-1 rounded-xl bg-rose-500 px-5 py-2.5 text-sm font-semibold text-[#090b10] min-h-[44px]"
      >
        Try again
      </button>
    </main>
  );
}
