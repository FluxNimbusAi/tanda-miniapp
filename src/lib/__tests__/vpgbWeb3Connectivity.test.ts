// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
import { parseWeb3AddressInput } from "@/lib/web3Address";
import { parseCreateUrlPrefill } from "@/lib/createUrlPrefill";
import { parseSeatTokens } from "@/lib/worldUsernames";
import { classifyTxError, narrateTxError } from "@/lib/txErrorNarrator";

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

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    data: { user: { walletAddress: "0x31509269cFD3c227f5a7b2640bc03Bd1dA44084F" } },
    status: "authenticated",
  }),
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

  it("parseWeb3AddressInput validates EIP-55 checksums non-throwing, decodes World ERC-3770/CAIP-10/EIP-681, and blocks cross-chain Safe prefixes", () => {
    const validLower = OWNER.toLowerCase();
    const typoMixed = OWNER.slice(0, -1) + (OWNER.endsWith("F") ? "f" : "F");

    expect(parseWeb3AddressInput(OWNER, 480)).toEqual({
      ok: true,
      address: OWNER,
      format: "hex",
    });
    expect(parseWeb3AddressInput(validLower, 480)).toEqual({
      ok: true,
      address: OWNER,
      format: "hex",
    });
    expect(parseWeb3AddressInput(typoMixed, 480)).toEqual({
      ok: false,
      reason: "bad_checksum",
    });

    // World Chain Safe ERC-3770, CAIP-10, and EIP-681 recipient/transfer URIs
    expect(parseWeb3AddressInput(`wld:${validLower}`, 480)).toEqual({
      ok: true,
      address: OWNER,
      format: "erc3770",
    });
    expect(parseWeb3AddressInput(`eip155:480:${OWNER}`, 480)).toEqual({
      ok: true,
      address: OWNER,
      format: "caip10",
    });
    expect(parseWeb3AddressInput(`ethereum:${OWNER}@480`, 480)).toEqual({
      ok: true,
      address: OWNER,
      format: "eip681",
    });
    expect(
      parseWeb3AddressInput(
        `ethereum:${USDC}@480/transfer?address=${validLower}&uint256=1000000`,
        480,
      ),
    ).toEqual({
      ok: true,
      address: OWNER,
      format: "eip681",
    });

    // Foreign-chain Safe / CAIP-10 / EIP-681 prefixes & arbitrary contract calls
    expect(parseWeb3AddressInput(`eth:${OWNER}`, 480)).toEqual({
      ok: false,
      reason: "wrong_chain",
    });
    expect(parseWeb3AddressInput(`arb1:${OWNER}`, 480)).toEqual({
      ok: false,
      reason: "wrong_chain",
    });
    expect(parseWeb3AddressInput(`eip155:8453:${OWNER}`, 480)).toEqual({
      ok: false,
      reason: "wrong_chain",
    });
    expect(parseWeb3AddressInput(`ethereum:${OWNER}@10`, 480)).toEqual({
      ok: false,
      reason: "wrong_chain",
    });
    expect(parseWeb3AddressInput(`ethereum:${USDC}/approve?spender=${ROUTER}`, 480)).toEqual({
      ok: false,
      reason: "not_address",
    });

    // Rehearsal prefix works only on non-480 lane and stays blocked on 480
    expect(parseWeb3AddressInput(`wcs:${OWNER}`, 480)).toEqual({
      ok: false,
      reason: "wrong_chain",
    });
    expect(parseWeb3AddressInput(`wcs:${OWNER}`, 9999)).toEqual({
      ok: true,
      address: OWNER,
      format: "erc3770",
    });
  });

  it("wires web3Address security guards into parseCreateUrlPrefill and parseSeatTokens", () => {
    const typoMixed = OWNER.slice(0, -1) + (OWNER.endsWith("F") ? "f" : "F");

    expect(parseCreateUrlPrefill(`?to=wld:${OWNER}&amount=5.50`, 480)).toEqual({
      to: OWNER,
      amount: "5.50",
      presetMicroPersona: undefined,
      hasDraft: false,
    });
    expect(parseCreateUrlPrefill(`?to=eth:${OWNER}&amount=5.50`, 480)).toEqual({
      to: undefined,
      amount: "5.50",
      presetMicroPersona: undefined,
      hasDraft: false,
    });
    expect(parseCreateUrlPrefill(`?to=${typoMixed}&amount=5.50`, 480)).toEqual({
      to: undefined,
      amount: "5.50",
      presetMicroPersona: undefined,
      hasDraft: false,
    });

    const parsedSeats = parseSeatTokens(
      `wld:${OWNER.toLowerCase()}, eth:${BILL}, ${typoMixed}, @alice`,
      480,
    );
    expect(parsedSeats.addresses).toEqual([OWNER]);
    expect(parsedSeats.handles).toEqual(["alice"]);
    expect(parsedSeats.invalid).toEqual([`eth:${BILL}`, typoMixed]);
  });

  it("maps internal browser & MiniKit error codes cleanly in txErrorNarrator without raw key leaks", () => {
    const cases: Array<[string, ReturnType<typeof classifyTxError>]> = [
      ["insufficient_balance: Need 10 USDC", "insufficient_funds"],
      ["wrong_network: provider_4902", "wrong_network"],
      ["daily_limit: daily_tx_limit_reached", "daily_limit"],
      ["not_signed_in: no_account", "wallet_locked"],
      ["not_ready: no_wallet", "wallet_unreachable"],
      ["contract_not_allowed: Not on Portal allowlist", "invalid_contract"],
    ];
    for (const [raw, expectedKind] of cases) {
      expect(classifyTxError(raw)).toBe(expectedKind);
      const sentence = narrateTxError(raw);
      expect(sentence).not.toMatch(/wrong_network|not_ready|not_signed_in|insufficient_balance|contract_not_allowed|daily_limit/);
      expect(sentence.length).toBeGreaterThan(20);
    }
  });

  it("executes ClaimSweep batches through sendOps -> EIP-5792 browser wallet without calling MiniKit", async () => {
    const { ClaimSweep } = await import("@/components/ClaimSweep");
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/claims")) {
        return new Response(
          JSON.stringify({
            claims: [
              { bill: BILL, settlement_id: 0, unclaimed_units: 2500000, settled_at: 1800000000 },
              {
                bill: "0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe",
                settlement_id: 0,
                unclaimed_units: 1200000,
                settled_at: 1800000100,
              },
            ],
            indexed: true,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ status: "pending" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const callsSent: Array<{ calls?: Array<{ to: string; data: string }> }> = [];
    (window as { ethereum?: unknown }).ethereum = {
      request: vi.fn(async ({ method, params }: { method: string; params?: unknown }) => {
        if (method === "eth_accounts") return [OWNER];
        if (method === "eth_chainId") return TARGET_CHAIN.hex;
        if (method === "wallet_getCapabilities") {
          return { [TARGET_CHAIN.hex]: { atomic: { status: "supported" } } };
        }
        if (method === "wallet_sendCalls") {
          callsSent.push((params as Array<{ calls?: Array<{ to: string; data: string }> }>)[0]);
          return { id: "sweep-batch-1" };
        }
        if (method === "wallet_getCallsStatus") {
          return {
            status: 200,
            receipts: [{ status: "0x1", transactionHash: TX1 }],
          };
        }
        throw new Error(`unexpected ${method}`);
      }),
    };

    try {
      const { createElement } = await import("react");
      render(createElement(ClaimSweep));
      const sweepBtn = await screen.findByTestId("claim-sweep-cta");
      fireEvent.click(sweepBtn);
      const confirmBtn = await screen.findByTestId("confirm-sign");
      fireEvent.click(confirmBtn);
      await waitFor(() => {
        expect(screen.getByTestId("claim-sweep-status")).toHaveTextContent(
          "Sweep submitted (2 claims).",
        );
      });
      expect(miniKitSendMock).not.toHaveBeenCalled();
      expect(callsSent).toHaveLength(1);
      expect(callsSent[0].calls).toHaveLength(2);
    } finally {
      cleanup();
    }
  });
});

describe("VPGB Wave-3: Web3 UX dominance & wallet identity telemetry", () => {
  it("persists named EIP-6963 wallet identity across mounts and clears it cleanly", async () => {
    const { rememberPreferredRdns, readPreferredWalletName, clearPreferredRdns } = await import(
      "@/lib/preferredWallet"
    );
    clearPreferredRdns();
    expect(readPreferredWalletName()).toBeNull();
    rememberPreferredRdns("io.rabby", "Rabby Wallet");
    expect(readPreferredWalletName()).toBe("Rabby Wallet");
    clearPreferredRdns();
    expect(readPreferredWalletName()).toBeNull();
  });

  it("derives human TTL and spender role pills and renders them in GuardianVisionCard", async () => {
    const { deriveWitnessCard, formatTtlHuman } = await import("@/lib/guardianCard");
    const { GuardianVisionCard } = await import("@/components/GuardianVision");
    const { createElement } = await import("react");

    expect(formatTtlHuman(300)).toBe("5m 00s");
    expect(formatTtlHuman(45)).toBe("45s");

    const usdcAddr = "0x79a02482a880bce3f13e09da970dc34db4cd24d1";
    const routerAddr = "0x720febe8d0856ac74f2c191e4a3ee6130faea0b6";
    const card = deriveWitnessCard(
      {
        billId: "0x1111111111111111111111111111111111111111",
        intentHash: `0x${"ab".repeat(32)}`,
        payers: 2,
        mOfN: 2,
        shareMinor: BigInt(10_000_000),
        decimals: 6,
        asset: usdcAddr,
        windowEndSec: 1_800_003_600,
      },
      {
        token: usdcAddr,
        amountMinor: BigInt(10_000_000),
        expirationSec: 1_800_000_300,
        spender: routerAddr,
      },
      1_800_000_000,
      (addr) => (addr.toLowerCase() === usdcAddr ? "USDC" : undefined),
    );
    expect(card.block).toBeNull();
    expect(card.eip712?.ttlSec).toBe(300);
    expect(card.eip712?.spenderRole).toBe("Official Settlement Router");

    try {
      render(
        createElement(GuardianVisionCard, {
          card,
          onSign: () => {},
          onDismiss: () => {},
        }),
      );
      const pills = screen.getByTestId("guardian-human-pills");
      expect(pills).toHaveTextContent("Approval expires in 5m 00s");
      expect(pills).toHaveTextContent("Spender: Official Settlement Router");
      expect(pills).toHaveTextContent("$0.00 protocol fee");

      cleanup();

      const sameTxCard = deriveWitnessCard(
        {
          billId: "0x1111111111111111111111111111111111111111",
          intentHash: `0x${"ab".repeat(32)}`,
          payers: 2,
          mOfN: 2,
          shareMinor: BigInt(10_000_000),
          decimals: 6,
          asset: usdcAddr,
          windowEndSec: 1_800_003_600,
        },
        {
          token: usdcAddr,
          amountMinor: BigInt(10_000_000),
          sameTxOnly: true,
          spender: routerAddr,
        },
        1_800_000_000,
        (addr) => (addr.toLowerCase() === usdcAddr ? "USDC" : undefined),
      );
      render(
        createElement(GuardianVisionCard, {
          card: sameTxCard,
          onSign: () => {},
          onDismiss: () => {},
        }),
      );
      expect(screen.getByTestId("guardian-human-pills")).toHaveTextContent(
        "Same-tx fuse · 0s replay window",
      );
    } finally {
      cleanup();
    }
  });

  it("explains zero wallet outflow on settlement/rescue actions without polluting unknown ops in ConfirmPreview", async () => {
    const { ConfirmPreview } = await import("@/components/ConfirmPreview");
    const { createElement } = await import("react");
    const target = "0x2222222222222222222222222222222222222222";

    try {
      render(
        createElement(ConfirmPreview, {
          summary: { fn: "claimSettlement", target },
          onConfirm: () => {},
          onCancel: () => {},
        }),
      );
      expect(screen.getByTestId("confirm-zero-outflow")).toHaveTextContent(
        "Wallet spend: 0.00 · Pulls settled payout into your wallet",
      );
      cleanup();

      render(
        createElement(ConfirmPreview, {
          summary: { fn: "refundExpired", target },
          onConfirm: () => {},
          onCancel: () => {},
        }),
      );
      expect(screen.getByTestId("confirm-zero-outflow")).toHaveTextContent(
        "Wallet spend: 0.00 · 72h self-rescue back to funders (0 penalty)",
      );
      cleanup();

      render(
        createElement(ConfirmPreview, {
          summary: { fn: "mysteryOp", target },
          onConfirm: () => {},
          onCancel: () => {},
        }),
      );
      expect(screen.queryByTestId("confirm-zero-outflow")).toBeNull();
      expect(screen.queryByText(/USDC/)).toBeNull();
    } finally {
      cleanup();
    }
  });

  it("renders 3-step TxFlightStrip milestones, exact stageCaption, and Worldscan explorer proof", async () => {
    const { TxFlightStrip } = await import("@/components/TxFlightStrip");
    const { IDLE_SNAPSHOT, stageCaption } = await import("@/lib/userOpStatus");
    const { createElement } = await import("react");

    const txHash = `0x${"cd".repeat(32)}`;
    const snapshot = {
      ...IDLE_SNAPSHOT,
      stage: "mined" as const,
      userOpHash: `0x${"ef".repeat(32)}`,
      txHash,
      indexedNa: false,
    };

    try {
      render(
        createElement(TxFlightStrip, {
          snapshot,
          captionTestId: "create-lifecycle",
        }),
      );
      const strip = screen.getByTestId("tx-flight-strip");
      expect(strip).toHaveTextContent("1. Signed");
      expect(strip).toHaveTextContent(/2\. On /);
      expect(strip).toHaveTextContent("3. Locked in");
      expect(strip).toHaveTextContent("$0.00 protocol fee · Non-custodial");
      expect(screen.getByTestId("create-lifecycle")).toHaveTextContent(stageCaption(snapshot));
      const explorerLink = screen.getByTestId("tx-flight-explorer");
      expect(explorerLink).toHaveAttribute("href", expect.stringMatching(new RegExp(`/tx/${txHash}$`)));
    } finally {
      cleanup();
    }
  });
});

