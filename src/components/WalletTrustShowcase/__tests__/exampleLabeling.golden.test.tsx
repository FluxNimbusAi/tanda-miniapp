// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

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
// KZ-001 (Gate A, Owner IHITL directive): tap-feedback matrix for the Trust Scan
// form — binary acceptance P1–P3 from the approved spec.
describe("KZ-001 tap feedback matrix", () => {
  const SCAN_BTN = () => screen.getByTestId("showcase-scan-btn");
  const INPUT = () => screen.getByTestId("showcase-query-input") as HTMLInputElement;

  it("P1: invalid tap shows error + aria-invalid instantly and never sticks loading", async () => {
    stubStandingFetch();
    render(<WalletTrustShowcase signedIn={false} walletAddress={null} />);
    await waitFor(() => {
      expect(screen.getByTestId("showcase-independent-score")).toBeInTheDocument();
    });
    fireEvent.change(INPUT(), { target: { value: "!!not-a-handle!!" } });
    fireEvent.click(SCAN_BTN());
    const err = await screen.findByRole("alert");
    expect(err).toHaveTextContent(/valid World @username or 42-character 0x address/i);
    expect(INPUT()).toHaveAttribute("aria-invalid", "true");
    expect(INPUT()).toHaveAttribute("aria-describedby", "showcase-query-error");
    expect(err.id).toBe("showcase-query-error");
    // button must not be stuck in loading after the invalid path
    expect(SCAN_BTN()).not.toBeDisabled();
  });

  it("P2: valid tap disables the button and shows the scanning label during fetch", async () => {
    const resolvers: Array<(r: Response) => void> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolvers.push(resolve);
          }),
      ),
    );
    render(<WalletTrustShowcase signedIn={false} walletAddress={null} />);
    // mount-time scan is pending: button reacts immediately
    await waitFor(() => {
      expect(SCAN_BTN()).toBeDisabled();
    });
    expect(SCAN_BTN()).toHaveTextContent("Scanning 6 Chains...");
    const payload = {
      schema: "test/v1",
      address: FULL_ADDRESS,
      worldUsername: null,
      worldHandle: "@samaltman",
      verified: false,
      band: { id: "B1", label: "first trust", humanCapUsdc: 50, guestCapUsdc: 25 },
    };
    resolvers[0](new Response(JSON.stringify(payload), { status: 200 }));
    await waitFor(() => {
      expect(SCAN_BTN()).not.toBeDisabled();
    });
    expect(screen.getByTestId("showcase-updated-stamp")).toBeInTheDocument();
  });

  it("P3: re-scan re-stamps the Updated HH:MM line", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 0, 1, 10, 0, 0));
      stubStandingFetch();
      render(<WalletTrustShowcase signedIn={false} walletAddress={null} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
      const stamp1 = screen.getByTestId("showcase-updated-stamp").textContent;
      expect(stamp1).toMatch(/^Updated \d{2}:\d{2}$/);
      vi.setSystemTime(new Date(2026, 0, 1, 10, 2, 0));
      fireEvent.change(INPUT(), { target: { value: "@someone-else" } });
      fireEvent.click(SCAN_BTN());
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
      const stamp2 = screen.getByTestId("showcase-updated-stamp").textContent;
      expect(stamp2).not.toBe(stamp1);
      expect(stamp2).toMatch(/^Updated \d{2}:\d{2}$/);
    } finally {
      vi.useRealTimers();
    }
  });
});
