// S-29B-2 (ranks 5+6) — the /create encoding + MiniKit 2.0.3 result-shape
// goldens. createBillData is DECODED with viem against the canonical factory
// ABI (independent encoder cross-check, not a string echo); sendOps is
// mocked at the SDK boundary with the exact 2.0.3 payloads.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { decodeFunctionData } from "viem";
import { MiniKit } from "@worldcoin/minikit-js";
import { createBillData, sendOps } from "@/lib/world/hooks";
import { DEPLOY_STATE } from "@/config/deployState";
import factoryAbi from "@/abi/TandaBillFactory.json";

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: { sendTransaction: vi.fn() },
}));

const PAYEE = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const sendMock = vi.mocked(MiniKit.sendTransaction);
const createBillFrag = (factoryAbi as object[]).filter(
  (e) =>
    (e as { type?: string; name?: string }).type === "function" &&
    (e as { name?: string }).name === "createBill",
);

beforeEach(() => sendMock.mockReset());

describe("createBillData (rank 5)", () => {
  it("targets the factory singleton", () => {
    expect(createBillData(PAYEE as `0x${string}`).to.toLowerCase()).toBe(
      DEPLOY_STATE.factory.toLowerCase(),
    );
  });

  it("ABI-decodes to token=USDC, seats=[payee] — payee-as-token is the regression", () => {
    const { data } = createBillData(PAYEE as `0x${string}`);
    const decoded = decodeFunctionData({
      abi: createBillFrag as never,
      data: data as `0x${string}`,
    });
    expect(decoded.functionName).toBe("createBill");
    const [token, seats] = decoded.args as [string, string[]];
    expect(token.toLowerCase()).toBe(DEPLOY_STATE.usdc.toLowerCase());
    expect(token.toLowerCase()).not.toBe(PAYEE.toLowerCase());
    expect(seats).toEqual([PAYEE]); // viem decode normalizes to EIP-55
  });

  it("accepts an explicit seat roster", () => {
    const second = "0xABaBaBaBABabABabAbAbABAbABabababaBaBABaB"; // getAddress("0xabab...")
    const { data } = createBillData(PAYEE as `0x${string}`, [
      PAYEE as `0x${string}`,
      second as `0x${string}`,
    ]);
    const decoded = decodeFunctionData({
      abi: createBillFrag as never,
      data: data as `0x${string}`,
    });
    expect((decoded.args as [string, string[]])[1]).toEqual([
      PAYEE,
      second,
    ]);
  });
});

describe("sendOps (rank 6) — MiniKit 2.0.3 shape", () => {
  const UOP = "0x" + "cd".repeat(32);
  const op = [{ to: "0x" + "00".repeat(20), data: "0x1234" }];

  it("success + userOpHash -> { ok, hash: userOpHash }", async () => {
    sendMock.mockResolvedValue({
      executedWith: "minikit",
      data: { status: "success", userOpHash: UOP },
    } as never);
    expect(await sendOps(op)).toEqual({ ok: true, hash: UOP });
  });
  it("legacy txHash-only payload is NOT success (rank-6 fail-closed)", async () => {
    sendMock.mockResolvedValue({
      executedWith: "minikit",
      data: { status: "success", txHash: "0x" + "ee".repeat(32) },
    } as never);
    expect(await sendOps(op)).toEqual({
      ok: false,
      reason: "not_ready",
      detail: "success payload carried no userOpHash",
    });
  });
  it("failed status -> structured { ok:false, reason:'failed' }", async () => {
    sendMock.mockResolvedValue({
      executedWith: "minikit",
      data: { status: "failed", userOpHash: UOP },
    } as never);
    expect(await sendOps(op)).toEqual({
      ok: false,
      reason: "failed",
      detail: "MiniKit status=failed",
    });
  });
  it("missing data / throw -> structured not_ready (rank 11)", async () => {
    sendMock.mockResolvedValue({ executedWith: "minikit" } as never);
    expect(await sendOps(op)).toEqual({
      ok: false,
      reason: "not_ready",
      detail: "MiniKit answered with no result payload",
    });
    sendMock.mockImplementationOnce(async () => {
      throw new Error("CommandUnavailable");
    });
    expect(await sendOps(op)).toEqual({
      ok: false,
      reason: "not_ready",
      detail: "CommandUnavailable",
    });
  });
});
