// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeFunctionData, getAddress, type Abi, type Address } from "viem";
import RouterABI from "@/abi/TandaRouter.json";
import { buildDepositBundle, routedActionLeg } from "@/lib/routerBundle";
import { sendBrowserOps } from "@/lib/browserWrite";
import {
  clearPreferredRdns,
  rememberPreferredRdns,
  resolveBrowserProvider,
} from "@/lib/preferredWallet";
import { TARGET_CHAIN } from "@/lib/wallet";

const { miniKitSendMock, isInstalledMock } = vi.hoisted(() => ({
  miniKitSendMock: vi.fn(),
  isInstalledMock: vi.fn(() => false),
}));

vi.mock("@worldcoin/minikit-js", () => ({
  MiniKit: {
    sendTransaction: miniKitSendMock,
    isInstalled: isInstalledMock,
  },
}));

const OWNER = getAddress("0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F");
const ROUTER = getAddress("0x720febe8D0856AC74f2c191e4a3Ee6130fAea0b6");
const BILL = getAddress("0xc0901cFD785c31DCB7c4f93620f46EAd11910222");
const USDC = getAddress("0x79A02482A880bCE3F13e09Da970dC34db4CD24d1");
const PERMIT2 = getAddress("0x000000000022D473030F116dDEE9F6B43aC78BA3");
const TX1 = `0x${"11".repeat(32)}`;
const TX2 = `0x${"22".repeat(32)}`;
const TX3 = `0x${"33".repeat(32)}`;
const UOP = `0x${"aa".repeat(32)}`;

const WORD_ZERO = `0x${"0".repeat(64)}`;
const WORD_LARGE_BAL = `0x${BigInt("1000000000").toString(16).padStart(64, "0")}`;
const WORD_SMALL_BAL = `0x${BigInt("500").toString(16).padStart(64, "0")}`;

function registerEip6963(
  providers: Array<{ rdns: string; name: string; uuid: string; provider: { request: ReturnType<typeof vi.fn> } }>,
) {
  const onReq = () => {
    for (const p of providers) {
      window.dispatchEvent(
        Object.assign(new Event("eip6963:announceProvider"), {
          detail: { info: { rdns: p.rdns, name: p.name, uuid: p.uuid }, provider: p.provider },
        }),
      );
    }
  };
  window.addEventListener("eip6963:requestProvider", onReq);
  return () => window.removeEventListener("eip6963:requestProvider", onReq);
}

beforeEach(() => {
  clearPreferredRdns();
  miniKitSendMock.mockReset();
  isInstalledMock.mockReset();
  isInstalledMock.mockReturnValue(false);
  delete (window as { WorldApp?: unknown }).WorldApp;
  delete (window as { ethereum?: unknown }).ethereum;
});

afterEach(() => {
  clearPreferredRdns();
  delete (window as { WorldApp?: unknown }).WorldApp;
  delete (window as { ethereum?: unknown }).ethereum;
  vi.restoreAllMocks();
});

describe("VPGB multi-rail Web3 connectivity & security guards", () => {
  it("routes sendOps to MiniKit inside World App / plain browser, and to sendBrowserOps on external EIP-1193 wallets", async () => {
    const { sendOps } = await import("@/lib/world/hooks");
    const op = [{ to: ROUTER, data: "0x1234" }];

    // 1. Inside World App (even if window.ethereum also exists)
    (window as { WorldApp?: unknown }).WorldApp = {};
    (window as { ethereum?: unknown }).ethereum = { request: vi.fn() };
    miniKitSendMock.mockResolvedValueOnce({
      executedWith: "minikit",
      data: { status: "success", userOpHash: UOP },
    });
    expect(await sendOps(op)).toEqual({ ok: true, hash: UOP });
    expect(miniKitSendMock).toHaveBeenCalledTimes(1);

    // 2. Plain browser (no WorldApp, no ethereum) -> MiniKit fallback path
    delete (window as { WorldApp?: unknown }).WorldApp;
    delete (window as { ethereum?: unknown }).ethereum;
    miniKitSendMock.mockResolvedValueOnce({
      executedWith: "minikit",
      data: { status: "success", userOpHash: UOP },
    });
    expect(await sendOps(op)).toEqual({ ok: true, hash: UOP });
    expect(miniKitSendMock).toHaveBeenCalledTimes(2);

    // 3. External EIP-1193 browser wallet -> routes to sendBrowserOps
    const browserReq = vi.fn(async ({ method }: { method: string }) => {
      if (method === "eth_accounts") return [OWNER];
      if (method === "eth_chainId") return TARGET_CHAIN.hex;
      if (method === "eth_call") return "0x";
      if (method === "eth_sendTransaction") return TX1;
      throw new Error(`unexpected method ${method}`);
    });
    (window as { ethereum?: unknown }).ethereum = { request: browserReq };
    const res = await sendOps(op);
    expect(res).toEqual({ ok: true, hash: TX1 });
    expect(miniKitSendMock).toHaveBeenCalledTimes(2);
  });

  it("resolveBrowserProvider respects RDNS pinning and active eth_accounts across multiple EIP-6963 wallets", async () => {
    const metamask = {
      request: vi.fn(async ({ method }: { method: string }) =>
        method === "eth_accounts" ? [] : null,
      ),
    };
    const rabby = {
      request: vi.fn(async ({ method }: { method: string }) =>
        method === "eth_accounts" ? [OWNER] : null,
      ),
    };
    const cleanup = registerEip6963([
      { rdns: "io.metamask", name: "MetaMask", uuid: "mm-1", provider: metamask },
      { rdns: "io.rabby", name: "Rabby", uuid: "rb-1", provider: rabby },
    ]);
    try {
      // Without pinning, picks the wallet that already holds an authorized account
      const active = await resolveBrowserProvider(window);
      expect(active?.rdns).toBe("io.rabby");

      // With explicit RDNS pinning, honors user's pinned wallet even when accounts empty
      rememberPreferredRdns("io.metamask");
      const pinned = await resolveBrowserProvider(window);
      expect(pinned?.rdns).toBe("io.metamask");
    } finally {
      cleanup();
    }
  });

  it("enforces zero blind chain switching when wallet stays on wrong chain after 4001 switch rejection", async () => {
    const calls: string[] = [];
    (window as { ethereum?: unknown }).ethereum = {
      request: vi.fn(async ({ method }: { method: string }) => {
        calls.push(method);
        if (method === "eth_accounts") return [OWNER];
        if (method === "eth_chainId") return "0x1";
        if (method === "wallet_switchEthereumChain") {
          throw Object.assign(new Error("user rejected switch"), { code: 4001 });
        }
        throw new Error(`unexpected ${method}`);
      }),
    };

    const res = await sendBrowserOps([{ to: ROUTER, data: "0x1234" }], TARGET_CHAIN.id);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("wrong_network");
    expect(calls).not.toContain("eth_sendTransaction");
  });

  it("catches ERC-20 balance shortfall and single-leg contract revert via preflight before opening signature prompts", async () => {
    const bundle = buildDepositBundle({
      router: ROUTER,
      bill: BILL,
      token: USDC,
      amount: BigInt(25000000),
      needsTokenApprove: true,
      nowSec: 1_800_000_000,
    });

    const depositCalls: string[] = [];
    (window as { ethereum?: unknown }).ethereum = {
      request: vi.fn(async ({ method }: { method: string }) => {
        depositCalls.push(method);
        if (method === "eth_accounts") return [OWNER];
        if (method === "eth_chainId") return TARGET_CHAIN.hex;
        if (method === "eth_call") return WORD_SMALL_BAL;
        throw new Error(`unexpected ${method}`);
      }),
    };
    const balFail = await sendBrowserOps(bundle.legs, TARGET_CHAIN.id);
    expect(balFail.ok).toBe(false);
    if (!balFail.ok) expect(balFail.reason).toBe("insufficient_balance");
    expect(depositCalls).not.toContain("wallet_sendCalls");
    expect(depositCalls).not.toContain("eth_sendTransaction");

    const singleCalls: string[] = [];
    (window as { ethereum?: unknown }).ethereum = {
      request: vi.fn(async ({ method }: { method: string }) => {
        singleCalls.push(method);
        if (method === "eth_accounts") return [OWNER];
        if (method === "eth_chainId") return TARGET_CHAIN.hex;
        if (method === "eth_call") {
          throw Object.assign(new Error("execution reverted: NotOwner"), { code: 3 });
        }
        throw new Error(`unexpected ${method}`);
      }),
    };
    const simFail = await sendBrowserOps(
      [routedActionLeg(ROUTER, BILL, "confirm", BigInt(0))],
      TARGET_CHAIN.id,
    );
    expect(simFail.ok).toBe(false);
    if (!simFail.ok) expect(simFail.reason).toBe("simulation_failed");
    expect(singleCalls).not.toContain("eth_sendTransaction");
  });

  it("executes multi-leg Permit2 deposits atomically via EIP-5792 wallet_sendCalls + wallet_getCallsStatus", async () => {
    const bundle = buildDepositBundle({
      router: ROUTER,
      bill: BILL,
      token: USDC,
      amount: BigInt(25000000),
      needsTokenApprove: true,
      nowSec: 1_800_000_000,
    });

    let statusPolls = 0;
    const sentMethods: string[] = [];
    (window as { ethereum?: unknown }).ethereum = {
      request: vi.fn(async ({ method }: { method: string }) => {
        sentMethods.push(method);
        if (method === "eth_accounts") return [OWNER];
        if (method === "eth_chainId") return TARGET_CHAIN.hex;
        if (method === "eth_call") return WORD_LARGE_BAL;
        if (method === "wallet_getCapabilities") {
          return { [TARGET_CHAIN.hex]: { atomic: { status: "supported" } } };
        }
        if (method === "wallet_sendCalls") return { id: "batch-123" };
        if (method === "wallet_getCallsStatus") {
          statusPolls += 1;
          if (statusPolls === 1) return { status: 100 };
          return {
            status: 200,
            receipts: [
              { status: "0x1", to: USDC, transactionHash: TX1 },
              { status: "0x1", to: PERMIT2, transactionHash: TX1 },
              { status: "0x1", to: ROUTER, transactionHash: TX2 },
            ],
          };
        }
        throw new Error(`unexpected ${method}`);
      }),
    };

    const res = await sendBrowserOps(bundle.legs, TARGET_CHAIN.id, {
      pollIntervalMs: 1,
      maxCallsPolls: 5,
    });
    expect(res).toEqual({ ok: true, hash: TX2 });
    expect(sentMethods).not.toContain("eth_sendTransaction");
  });

  it("falls back to sequential eth_sendTransaction when wallet_sendCalls is unsupported and skips redundant 4th clear leg when Permit2 allowance is already 0", async () => {
    const bundle = buildDepositBundle({
      router: ROUTER,
      bill: BILL,
      token: USDC,
      amount: BigInt(25000000),
      needsTokenApprove: true,
      nowSec: 1_800_000_000,
    });

    const txTargets: Address[] = [];
    let txCount = 0;
    (window as { ethereum?: unknown }).ethereum = {
      request: vi.fn(async ({ method, params }: { method: string; params?: unknown }) => {
        if (method === "eth_accounts") return [OWNER];
        if (method === "eth_chainId") return TARGET_CHAIN.hex;
        if (method === "wallet_getCapabilities" || method === "wallet_sendCalls") {
          throw Object.assign(new Error("Method not found"), { code: -32601 });
        }
        if (method === "eth_call") {
          const callObj = (params as [{ to?: string; data?: string }])[0];
          if (callObj?.to?.toLowerCase() === USDC.toLowerCase()) return WORD_LARGE_BAL;
          if (callObj?.to?.toLowerCase() === PERMIT2.toLowerCase()) return WORD_ZERO;
          return WORD_ZERO;
        }
        if (method === "eth_sendTransaction") {
          const tx = (params as [{ to: Address }])[0];
          txTargets.push(getAddress(tx.to));
          txCount += 1;
          return txCount === 1 ? TX1 : txCount === 2 ? TX2 : TX3;
        }
        if (method === "eth_getTransactionReceipt") return { status: "0x1" };
        throw new Error(`unexpected ${method}`);
      }),
    };

    const res = await sendBrowserOps(bundle.legs, TARGET_CHAIN.id, {
      pollIntervalMs: 1,
      maxReceiptPolls: 3,
    });
    expect(res).toEqual({ ok: true, hash: TX3 });
    expect(txTargets).toEqual([USDC, PERMIT2, ROUTER]);
  });

  it("aborts sequential fallback immediately if an intermediate approval leg reverts on-chain", async () => {
    const bundle = buildDepositBundle({
      router: ROUTER,
      bill: BILL,
      token: USDC,
      amount: BigInt(25000000),
      needsTokenApprove: true,
      nowSec: 1_800_000_000,
    });

    let sentCount = 0;
    (window as { ethereum?: unknown }).ethereum = {
      request: vi.fn(async ({ method, params }: { method: string; params?: unknown }) => {
        if (method === "eth_accounts") return [OWNER];
        if (method === "eth_chainId") return TARGET_CHAIN.hex;
        if (method === "wallet_getCapabilities" || method === "wallet_sendCalls") {
          throw Object.assign(new Error("Method not found"), { code: -32601 });
        }
        if (method === "eth_call") {
          const callObj = (params as [{ to?: string }])[0];
          return callObj?.to?.toLowerCase() === USDC.toLowerCase() ? WORD_LARGE_BAL : WORD_ZERO;
        }
        if (method === "eth_sendTransaction") {
          sentCount += 1;
          return TX1;
        }
        if (method === "eth_getTransactionReceipt") return { status: "0x0" };
        throw new Error(`unexpected ${method}`);
      }),
    };

    const res = await sendBrowserOps(bundle.legs, TARGET_CHAIN.id, {
      pollIntervalMs: 1,
      maxReceiptPolls: 3,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("failed");
    expect(sentCount).toBe(1);
  });

  it("laneDeposit outside World App on factory clones uses bounded TTL and honors sufficient Permit2 allowance", async () => {
    const { laneDeposit } = await import("@/lib/routerWrite");
    const PERMIT2_ABI = (await import("@/abi/IPermit2.json")).default;
    const { decodeFunctionData } = await import("viem");

    const now = 1_800_000_000;
    const dep = laneDeposit({
      bill: BILL,
      token: USDC,
      amount: BigInt(100000),
      permit2Allowance: BigInt(500000),
      nowSec: now,
      billRouter: "0x0000000000000000000000000000000000000000",
      inWorldApp: false,
    });
    expect(dep.lane).toBe("factory");
    // Leg 1 skipped because 500000 >= 100000 -> [PERMIT2.approve, factory.callBill]
    expect(dep.ops).toHaveLength(2);
    const dec = decodeFunctionData({
      abi: PERMIT2_ABI as unknown as Abi,
      data: dep.ops[0].data as `0x${string}`,
    });
    expect(Number(dec.args?.[3])).toBe(now + 120);

    // Ensure router ABI import stays valid
    const encoded = encodeFunctionData({
      abi: RouterABI as unknown as Abi,
      functionName: "claim",
      args: [BILL, BigInt(0)],
    });
    expect(encoded.startsWith("0xaad3ec96")).toBe(true);
  });
});
