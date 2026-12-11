// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { WalletTrustShowcase } from "@/components/WalletTrustShowcase";

const FULL_ADDRESS = "0x2cF606F6cA5a5159816AC3C55eed64c672e54a1b";

function stubStandingFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(
        JSON.stringify({
          schema: "test/v1",
          address: FULL_ADDRESS,
          worldUsername: null,
          worldHandle: "@samaltman",
          verified: false,
          band: { id: "B1", label: "first trust", humanCapUsdc: 50, guestCapUsdc: 25 },
        }),
        { status: 200 },
      ),
    ),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("WalletTrustShowcase example labeling + full-address truth (t_b33e73db)", () => {
  it("labels the default showcase scan as an example and renders the FULL subject address (no mid-word truncation)", async () => {
    stubStandingFetch();
    render(<WalletTrustShowcase signedIn={false} walletAddress={null} />);

    // Visible example labeling above the preset cluster
    expect(screen.getByTestId("showcase-example-label").textContent).toContain("Example targets");
    expect(screen.getByTestId("showcase-example-label").textContent).toContain("illustrative");

    await waitFor(() => {
      expect(screen.getByTestId("showcase-independent-score")).toBeInTheDocument();
    });

    // Example badge inside the report hero — never impersonates a live result
    const badge = screen.getByTestId("showcase-example-badge");
    expect(badge.textContent).toContain("Example scan");
    expect(badge.textContent).toContain("illustrative only");

    // Full address rendered verbatim — zero mid-word ellipses on the trust surface
    const addr = screen.getByTestId("showcase-subject-address");
    expect(addr.textContent).toBe(FULL_ADDRESS);
    expect(addr.textContent).not.toMatch(/…|\.\.\./);
    expect(screen.getByTestId("showcase-copy-address")).toBeInTheDocument();
  });

  it("keeps the example badge on preset scans and drops it for user-typed live scans", async () => {
    stubStandingFetch();
    render(<WalletTrustShowcase signedIn={false} walletAddress={null} />);

    await waitFor(() => {
      expect(screen.getByTestId("showcase-independent-score")).toBeInTheDocument();
    });
    expect(screen.getByTestId("showcase-example-badge")).toBeInTheDocument();

    // Preset scan of a real handle stays unmistakably labeled as an example
    fireEvent.click(screen.getByRole("button", { name: "World Handle (@samaltman)" }));
    expect((screen.getByTestId("showcase-query-input") as HTMLInputElement).value).toBe("@samaltman");
    await waitFor(() => {
      expect(screen.getByTestId("showcase-example-badge")).toBeInTheDocument();
    });

    // User-typed query is a live scan: the example badge must disappear
    fireEvent.change(screen.getByTestId("showcase-query-input"), { target: { value: "@someone-else" } });
    fireEvent.click(screen.getByTestId("showcase-scan-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("showcase-example-badge")).toBeNull();
    });

    // Subject still shows the full scanned address, never a mid-word fragment
    const addr = screen.getByTestId("showcase-subject-address");
    expect(addr.textContent).toBe(FULL_ADDRESS);
  });
});