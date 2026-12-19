import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  narrateCsoSafeTxError,
  sanitizeInvisibleChainLeak,
  scanInvisibleChainViolations,
} from "@/lib/invisibleChainAudit";
import { runScientificHciGate } from "../../../scripts/hci_scientific_gate.mjs";

describe("CSO Scientific HCI 4-Step Gate & Invisible-Chain Leak Sanitizer", () => {
  it("scrubs RPC URLs, API keys, raw 0x hex calldata, and EVM jargon from unknown tx errors", () => {
    const leakedProviderError =
      "JSON-RPC error at https://worldchain-mainnet.g.alchemy.com/v2/secretApiKey999: execution reverted 0x08c379a0000000000000000000000020 max fee per gas 42 gwei nonce too low on smart contract 0x71C7656EC7ab88b098defB751B7401B5f6d8976F";

    const narrated = narrateCsoSafeTxError(leakedProviderError);
    expect(narrated).not.toContain("alchemy.com");
    expect(narrated).not.toContain("secretApiKey999");
    expect(narrated).not.toMatch(/0x[0-9a-fA-F]{6,}/);
    expect(scanInvisibleChainViolations(narrated)).toEqual([]);

    // Golden pin preserved: plain non-chain diagnostic strings & known stages pass cleanly
    expect(narrateCsoSafeTxError("panic 42")).toContain("panic 42");
    expect(
      narrateCsoSafeTxError("Stuck at relayer: eternal pending"),
    ).toBe("Stuck at relayer: eternal pending");
    expect(sanitizeInvisibleChainLeak("0xdeadbeefcafebabe")).toMatch(
      /nothing was sent/i,
    );
    expect(sanitizeInvisibleChainLeak("")).toMatch(/nothing was sent/i);
  });

  it("detects every Invisible-Chain violation category in standard user UI copy", () => {
    expect(
      scanInvisibleChainViolations("Rpc endpoint https://rpc.world.org reverted at 0x12345678 with 12 gwei nonce 7"),
    ).toEqual(
      expect.arrayContaining(["raw_url", "raw_hex", "gwei", "nonce", "rpc", "revert"]),
    );
    expect(
      scanInvisibleChainViolations("Split $24.00 evenly across 3 friends; Fee: $0.00"),
    ).toEqual([]);
  });

  it("rejects synthetic float/trademark/$TANDA/Fitts violations in runScientificHciGate", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hci-gate-test-"));
    try {
      fs.mkdirSync(path.join(tmpDir, "scripts"), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, "src/lib"), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, "src/components/HoldToConfirmButton"), { recursive: true });

      fs.writeFileSync(
        path.join(tmpDir, "scripts/ssot.json"),
        JSON.stringify({ banned_terms: ["synthetic_banned_phrase"] }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmpDir, "src/lib/invisibleChainAudit.ts"),
        "export function sanitizeInvisibleChainLeak(){} export function narrateCsoSafeTxError(){} export function scanInvisibleChainViolations(){}",
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmpDir, "src/lib/inboundAirlock.ts"),
        "export const BANNED_TRADEMARKS = ['FICO'];",
        "utf8",
      );

      // Clean baseline passes
      const cleanRes = runScientificHciGate(tmpDir);
      expect(cleanRes.ok).toBe(true);

      // Inject floating-point split helper + non-48px div button -> gate fails closed
      fs.writeFileSync(
        path.join(tmpDir, "src/lib/scientificSplitEngine.ts"),
        "export const bad = (x: number) => parseFloat(x.toFixed(2)); // $TANDA Equifax",
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmpDir, "src/components/HoldToConfirmButton/index.tsx"),
        "<div role=\"button\" className=\"touch-none h-8\">Hold</div>",
        "utf8",
      );
      const dirtyRes = runScientificHciGate(tmpDir);
      expect(dirtyRes.ok).toBe(false);
      expect(dirtyRes.failures.join("\n")).toContain("floating-point math helper detected");
      expect(dirtyRes.failures.join("\n")).toContain("Equifax");
      expect(dirtyRes.failures.join("\n")).toContain("$TANDA");
      expect(dirtyRes.failures.join("\n")).toContain("Fitts >= 48px");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("passes the standalone 4-Step Scientific HCI Pre-Commit Gate CLI on tanda-miniapp", () => {
    const scriptPath = path.resolve(
      process.cwd(),
      "scripts/hci_scientific_gate.mjs",
    );
    const out = execFileSync(process.execPath, [scriptPath], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    expect(out).toContain("RUBRIC v3.0 GATE PASS");
    expect(out).toContain("SCIENTIFIC HCI");
  });
});
