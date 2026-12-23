// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RouteError from "@/app/error";
import GlobalError from "@/app/global-error";
import ProtectedRouteError from "@/app/(protected)/error";
import { POST as monitoringPost } from "@/app/api/monitoring/route";
import { resetCrashReporterForTests } from "@/lib/clientCrashReporter";

const SAMPLE_ADDR = "0xF76b2c6eA85C30ef3562b471A1E33C8d57786D5F";

describe("client error boundary monitoring hook (TBv3.2_Pass2.12b)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    resetCrashReporterForTests();
    fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("adds zero @sentry/* dependencies to package.json", () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
    expect(Object.keys(allDeps).filter((k) => k.startsWith("@sentry/"))).toEqual([]);
  });

  it("forwards sanitized envelopes from app/error, app/global-error, and (protected)/error to POST /api/monitoring", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const crashErr = Object.assign(
        new Error(`Crash for ${SAMPLE_ADDR} by @alice_test signature=0xdeadbeef`),
        { digest: "DIGEST123" },
      );

      render(<RouteError error={crashErr} reset={() => {}} />);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url1, init1] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url1).toBe("/api/monitoring");
      expect(new Headers(init1.headers).get("content-type")).toBe("application/x-sentry-envelope");
      const env1 = String(init1.body);
      expect(env1.split("\n")).toHaveLength(3);
      expect(env1).not.toContain(SAMPLE_ADDR);
      expect(env1).not.toContain("@alice_test");
      expect(env1).toContain("[REDACTED]");
      expect(env1).toContain("app/error");
      expect(env1).toContain("DIGEST123");

      // Re-rendering the same boundary+error deduplicates instead of spamming
      render(<RouteError error={crashErr} reset={() => {}} />);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      render(<GlobalError error={crashErr} reset={() => {}} />);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body)).toContain("app/global-error");

      render(<ProtectedRouteError error={crashErr} reset={() => {}} />);
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(String((fetchMock.mock.calls[2] as [string, RequestInit])[1].body)).toContain("app/(protected)/error");

      // End-to-end tunnel verification: 204 when SENTRY_DSN unset
      vi.stubEnv("SENTRY_DSN", "");
      const resUnset = await monitoringPost(
        new Request("https://app.tandabill.world/api/monitoring", {
          method: "POST",
          headers: { "content-type": "application/x-sentry-envelope" },
          body: env1,
        }),
      );
      expect(resUnset.status).toBe(204);

      // End-to-end tunnel verification: forwards cleanly when SENTRY_DSN is set
      vi.stubEnv("SENTRY_DSN", "https://public@ingest.example.com/42");
      const upstreamFetch = vi.fn(async () => new Response("ok", { status: 200 }));
      vi.stubGlobal("fetch", upstreamFetch);
      const resSet = await monitoringPost(
        new Request("https://app.tandabill.world/api/monitoring", {
          method: "POST",
          headers: { "content-type": "application/x-sentry-envelope" },
          body: env1,
        }),
      );
      expect(resSet.status).toBe(200);
      expect(resSet.headers.get("x-tunnel")).toBe("forwarded");
      expect(upstreamFetch).toHaveBeenCalledTimes(1);
      const [target, fwdInit] = upstreamFetch.mock.calls[0] as unknown as [string, RequestInit];
      expect(target).toBe("https://ingest.example.com/api/42/envelope/");
      expect(JSON.parse(String(fwdInit.body).split("\n")[0] as string).dsn).toBe(
        "https://public@ingest.example.com/42",
      );
      expect(new Headers(fwdInit.headers).get("x-sentry-auth")).toContain("sentry_key=public");
      expect(String(fwdInit.body)).not.toContain("0xdeadbeef");
    } finally {
      consoleSpy.mockRestore();
    }
  });
});
