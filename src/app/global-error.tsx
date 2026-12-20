"use client";
import { useEffect } from "react";
import { reportClientBoundaryCrash } from "@/lib/clientCrashReporter";

/** Root boundary: last-resort honest fallback (never a blank screen). */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[tanda-bill:global-error]", error?.message, error?.digest);
    reportClientBoundaryCrash(error, "app/global-error");
  }, [error]);
  return (
    <html lang="en">
      <body style={{ background: "#090B10", color: "#F1F5F9", font: "15px/1.5 system-ui", padding: "3rem 1.5rem", textAlign: "center" }}>
        <p style={{ fontWeight: 600 }}>Something went wrong: your funds are on-chain and untouched.</p>
        <p style={{ color: "#94A3B8", fontSize: 12, marginTop: 6 }}>Reload to return to TandaBill.</p>
        <button type="button" onClick={reset} style={{ marginTop: 16, background: "#FF3B9A", color: "#090B10", border: 0, borderRadius: 12, padding: "10px 20px", fontWeight: 600 }}>
          Reload
        </button>
      </body>
    </html>
  );
}
