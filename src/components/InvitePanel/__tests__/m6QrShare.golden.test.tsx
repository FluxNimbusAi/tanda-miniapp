// @vitest-environment jsdom
// M6-QR-AND-1TAP-SHARE (t_b6e1d2f4) close bar.
// RECEIPT TRIPLE — Route: /bills/[id] (this panel is mounted inside BillScreen;
// m6SplitAgain.golden pins the surface render) · Viewport: jsdom 1024×768,
// mobile-first utility classes untouched · Element identity:
// [data-testid="share-url"] + [data-testid="invite-qr"] +
// [data-testid="invite-status"].
// Pinned here: G1 byte-identity (copy-link value === string handed to the QR
// encoder), G2 client-only QR (zero server modules import qrcode), G7 share
// order (abort => NO fall-through), and the payout-authority guard: no
// signature/payment module reads the `invite` param.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { InvitePanel } from "@/components/InvitePanel";
import { parseInviteParams } from "@/lib/inviteLink";
import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Capture every string handed to the QR encoder, delegating to the REAL
// implementation so the svg bytes still render (no fabricated output).
const qr = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock("qrcode", async (importOriginal) => {
  const mod = await importOriginal<typeof import("qrcode")>();
  const real = (mod as { default?: unknown }).default ?? mod;
  const realToString = (real as { toString: (...a: unknown[]) => Promise<string> })
    .toString;
  return {
    ...mod,
    default: {
      ...(real as object),
      toString: (...args: unknown[]) => {
        qr.calls.push(args);
        return realToString(...args);
      },
    },
  };
});

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: { share: vi.fn(), sendHapticFeedback: vi.fn() },
}));
vi.mock("@worldcoin/mini-apps-ui-kit-react", () => ({
  Button: ({
    onClick,
    children,
  }: {
    onClick: () => void;
    children: React.ReactNode;
  }) => <button onClick={onClick}>{children}</button>,
}));

afterEach(cleanup);

const VITALIK_EIP55 = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const CANONICAL = `https://app.tandabill.world/bills/${VITALIK_EIP55}`;
const CANONICAL_T = `${CANONICAL}?invite=Ab3-xYZ_99`;
const writeText = vi.fn();

beforeEach(() => {
  qr.calls.length = 0;
  writeText.mockReset();
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(window, "WorldApp");
});

const panel = (extra?: { inviteToken?: string | null }) =>
  render(
    <InvitePanel
      bill={VITALIK_EIP55 as `0x${string}`}
      ownerUsername="walters"
      usdc="12.5"
      {...extra}
    />,
  );

describe("t_b6e1d2f4 G1/G2 — QR and copy-link are byte-identical", () => {
  it("the string handed to the QR encoder === the copy-link value, byte-for-byte", async () => {
    panel();
    // G2: QR renders (client-side effect) from the canonical string only.
    const qrEl = await screen.findByTestId("invite-qr");
    expect(qrEl.innerHTML).toContain("<svg");
    expect(qr.calls.length).toBeGreaterThan(0);
    const last = qr.calls[qr.calls.length - 1];
    expect(last[0]).toBe(CANONICAL);
    expect(last[1]).toMatchObject({ type: "svg" });
    expect(screen.getByTestId("share-url")).toHaveValue(String(last[0]));
  });

  it("short opaque token rides BOTH lanes identically; malformed tokens omit the param entirely", async () => {
    panel({ inviteToken: "Ab3-xYZ_99" });
    await screen.findByTestId("invite-qr");
    expect(screen.getByTestId("share-url")).toHaveValue(CANONICAL_T);
    expect(qr.calls[qr.calls.length - 1][0]).toBe(CANONICAL_T);
    cleanup();
    qr.calls.length = 0;
    // too-short / charset-illegal tokens fail CLOSED to no param (never emptied)
    panel({ inviteToken: "bad token!" });
    await screen.findByTestId("invite-qr");
    expect(screen.getByTestId("share-url")).toHaveValue(CANONICAL);
    expect(qr.calls[qr.calls.length - 1][0]).toBe(CANONICAL);
  });

  it("opaque id is the EIP-55 checksum form: pasted lowercase canonicalizes", () => {
    render(
      <InvitePanel
        bill={"0xd8da6bf26964af9d7eed9e03e53415d37aa96045" as `0x${string}`}
      />,
    );
    expect(screen.getByTestId("share-url")).toHaveValue(CANONICAL);
  });
});

describe("t_b6e1d2f4 G7 — share order state machine", () => {
  it("AbortError from the sheet: no clipboard write, no toast — nothing follows", async () => {
    Object.defineProperty(navigator, "share", {
      value: vi
        .fn()
        .mockRejectedValue(new DOMException("User cancelled", "AbortError")),
      configurable: true,
    });
    panel();
    fireEvent.click(screen.getByText("Share invite"));
    await waitFor(() => expect(writeText).not.toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByTestId("invite-status")).toBeNull();
  });

  it("clipboard failure reveals the read-only input with the URL selected", async () => {
    writeText.mockRejectedValue(new Error("blocked"));
    panel();
    fireEvent.click(screen.getByText("Share invite"));
    const input = (await screen.findByTestId("share-url")) as HTMLInputElement;
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(input.readOnly).toBe(true);
    expect(input.selectionEnd).toBe(CANONICAL.length);
    expect(screen.getByTestId("invite-status")).toHaveTextContent(
      "share failed — copy the link instead",
    );
  });
});

describe("t_b6e1d2f4 — payout authority is never granted by the invite token", () => {
  const SIGNING_FILES = [
    "components/TxLane/index.ts",
    "components/BillScreen/index.tsx",
    "components/CreateBillForm/index.tsx",
    "components/ConfirmPreview/index.tsx",
    "lib/chainBill.ts",
    "lib/seatJoin.ts",
    "lib/rpSignatureGuard.ts",
    "lib/settlementVector.ts",
    "lib/seatVerification.ts",
  ];
  it("no signing/payment module reads the invite param", () => {
    for (const rel of SIGNING_FILES) {
      const text = readFileSync(resolve(process.cwd(), "src", rel), "utf8");
      expect(text, `${rel} must never read the invite param`).not.toMatch(
        /["']invite["']/,
      );
    }
  });
  it("parseInviteParams answers only who/amount/redirect — invite is invisible to the read lane", () => {
    expect(parseInviteParams({ invite: "Ab3-xYZ_99" })).toEqual({
      who: null,
      amount: null,
      redirect: null,
    });
  });
});

describe("t_b6e1d2f4 G2 — QR is client-render only", () => {
  it("zero server modules (api routes, auth, middleware) import qrcode", () => {
    const walk = (dir: string): string[] => {
      try {
        return readdirSync(dir).flatMap((name) => {
          const p = join(dir, name);
          return statSync(p).isDirectory() ? walk(p) : p;
        });
      } catch {
        return [];
      }
    };
    const serverFiles = [
      ...walk(resolve(process.cwd(), "src/app/api")),
      ...walk(resolve(process.cwd(), "src/auth")),
      resolve(process.cwd(), "src/middleware.ts"),
    ].filter((f) => /\.ts$/.test(f));
    expect(serverFiles.length).toBeGreaterThan(0);
    for (const f of serverFiles) {
      let text: string;
      try {
        text = readFileSync(f, "utf8");
      } catch {
        continue; // middleware optional
      }
      expect(
        text,
        `${f} must not encode QR server-side`,
      ).not.toMatch(/from ["']qrcode|require\(["']qrcode|QRCode/);
    }
  });
});
