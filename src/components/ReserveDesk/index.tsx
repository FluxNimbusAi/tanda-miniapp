"use client";

// Category 3 (vpg_web3): Non-custodial Chain-480 Morpho Re7 USDC/WLD ERC-4626 +
// Merkl v4 TandaSave Dashboard + Sovereign Cash Out & Sweep Drawer.
//
// Laws:
//   * NEVER hardcode 15%/18%/any APY — rates come from /api/morpho-save and fail
//     closed to "Live rate syncing" when upstream is null.
//   * Strict client-side pinned vault allowlist (Re7 USDC & Re7 WLD on 480) —
//     never an arbitrary unpinned vault address.
//   * Exact-amount ERC20.approve(vault, exactAssets) + ERC4626.deposit — NEVER
//     MAX_UINT256.
//   * Distinguishes RPC/network failure ("Unavailable — tap Retry") from real "0.00".
//   * Distinguishes immediately Liquid withdrawable liquidity from Queued
//     (utilized by borrowers) + honest ETA note.
//   * Live on-chain Morpho deposit/withdraw/claim writes gated behind
//     NEXT_PUBLIC_SAVE_WRITES_LIVE === "true" (default false until Harley U6E +
//     Owner GO); interactive PREVIEW receipts work in both modes with zero
//     /create?view=save-* redirect stubs.
//   * Sovereign Exit Drawer enforces EXIT_TRUST_GATE_EXEMPT = true (zero trust gate).

import { useCallback, useEffect, useRef, useState } from "react";
import { isAddress } from "viem";
import { InAppAuthDialog } from "@/components/UnifiedAuthDock";
import { probeCapability } from "@/lib/capability";
import { extractMorphoRates } from "@/lib/morphoRateSsot";
import { signInAtIntent } from "@/lib/signInIntent";
import {
  PINNED_SAVE_VAULTS_480,
  buildMerklClaimOps,
  buildMorphoDepositOps,
  buildMorphoRedeemOps,
  buildMorphoWithdrawOps,
  executeSaveOpsViaBrowserWallet,
  fetchMerklRewardsViaProxy,
  findPinnedSaveVault,
  isBrowserWritesReady,
  isSaveWritesLive,
  readSaveVaultPositions,
  resolveBrowserWalletAccount,
  saveVaultExplorerUrl,
  type MerklClaimItem,
  type SaveAssetSymbol,
  type SaveVaultPosition,
  readChain480Erc20Allowance,
  USDC_480,
  WLD_480,
} from "@/lib/morphoSaveWrite";
import {
  executeCashOutSweep,
  formatMaturationCountdown,
  scanCashOutSweep,
  type CashOutSweepPlan,
} from "@/lib/cashOutSweep";
import { narrateTxError } from "@/lib/txErrorNarrator";
import {
  billDecimals,
  billTokenLabel,
  fixedAmount,
  parseTokenAmount,
  trimmedAmount,
} from "@/lib/tokenFormat";
import { sendOps } from "@/lib/world/hooks";
import { resolveBenchmarkHandle } from "@/lib/benchmarkHandles";

const WRITES_LIVE = isSaveWritesLive();

// Brand palette: Obsidian Black surface, Neon Pink accent, Baby Blue secondary, Bitcoin Orange tertiary.
const PINK = "#FF3B9A";
const BABY_BLUE = "#8FD0FF";
const ORANGE = "#F7931A";
// V1-C (t_9d121052): Zima Blue action system + dark-blue outbound links +
// Neutral Slate inactive chrome.
const ZIMA = "#38BDF8";
const DARK_BLUE_FILL = "#172554";
const DARK_BLUE_BORDER = "#60A5FA";
const DARK_BLUE_TEXT = "#93C5FD";
const SLATE_BORDER = "#26262e";
const SLATE_BG = "#141419";
const SLATE_TEXT = "#8a8a93";

type AutoEscrowBill = {
  bill_id: string;
  status: string;
  amount_units: string | number | null;
  token?: string | null;
};

type MorphoVault = {
  id?: string;
  chainId?: number;
  assetSymbol?: string | null;
  assetAddress?: string | null;
  decimals?: number | null;
  totalAssetsUsd?: number | null;
  apy?: number | null;
  openApy?: number | null;
  pohBoostedApy?: number | null;
  pohBoostDelta?: number;
  pohCapUnits?: number;
  pohCampaignLive?: boolean;
};
export type MorphoResp = {
  ok: boolean;
  degraded?: boolean;
  rate?: string;
  asOfUtc?: string | null;
  vaults?: MorphoVault[];
  reason?: string;
  freshnessWatermark?: {
    asOfIso: string;
    worldChainHeadBlock: number | null;
    maxReorgDepthBlocks: 64;
    finalizedSafeBlock: number | null;
    degradedUpstream: string[];
  };
};

function fmt(raw: bigint | null, decimals: number): string {
  if (raw === null) return "Pending";
  return fixedAmount(raw, decimals, 2, "0.00");
}

function estimateYearlyYieldText(
  amountRaw: string,
  decimals: number,
  apyPct: number | null,
  blend?: {
    isPohVerified: boolean;
    pohCampaignLive: boolean;
    capUnits: number;
    boostedApy: number | null;
  },
): string {
  if (!amountRaw || (apyPct === null && !blend?.boostedApy)) {
    return "Enter an amount to preview your variable return";
  }
  const units = parseTokenAmount(amountRaw, decimals);
  if (units === null || units <= BigInt(0)) {
    return "Enter an amount to preview your variable return";
  }
  const openBps = BigInt(Math.max(0, Math.round((apyPct ?? 0) * 100)));
  let yearlyUnits: bigint;
  let rateLabel: string;
  if (blend?.isPohVerified && blend.pohCampaignLive && blend.boostedApy !== null) {
    const capMinor = BigInt(blend.capUnits) * BigInt(10) ** BigInt(decimals);
    const capped = units < capMinor ? units : capMinor;
    const rest = units > capMinor ? units - capMinor : BigInt(0);
    const boostBps = BigInt(Math.max(0, Math.round(blend.boostedApy * 100)));
    yearlyUnits = (capped * boostBps) / BigInt(10000) + (rest * openBps) / BigInt(10000);
    rateLabel = `first ${blend.capUnits} at ${blend.boostedApy.toFixed(2)}%, above at ${(apyPct ?? 0).toFixed(2)}%`;
  } else {
    yearlyUnits = (units * openBps) / BigInt(10000);
    rateLabel = `${(apyPct ?? 0).toFixed(2)}%`;
  }
  return `Est. variable return at ${rateLabel}: +${fixedAmount(yearlyUnits, decimals, 2, "0.00")}/yr + $TANDA stewardship`;
}

export function ReserveDesk({ address, initialMorpho }: { address?: string | null; initialMorpho?: MorphoResp | null }) {
  const [tab, setTab] = useState<"deposit" | "withdraw" | "claim">("deposit");
  const [morpho, setMorpho] = useState<MorphoResp | null>(initialMorpho ?? null);
  const [lookup, setLookup] = useState("");
  const [lookupAddr, setLookupAddr] = useState<string | null>(null);
  const [isPohVerified, setIsPohVerified] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!address) return;
      try {
        const data = `0x30783262${address.slice(2).padStart(64, "0")}`;
        const res = await fetch("/api/chain-read", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            method: "eth_call",
            params: [{ to: "0x57b930D551e677CC36e2fA036Ae2fe8FdaE0330D", data }, "latest"],
          }),
        });
        if (!res.ok) return;
        const body = (await res.json()) as { result?: string };
        const raw = body.result ? BigInt(body.result) : BigInt(0);
        if (!cancelled) setIsPohVerified(Number(raw) > Math.floor(Date.now() / 1000));
      } catch {
        // fail-open: deposits & withdrawals remain 100% permissionless for all wallets
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [address]);
  const [lookupErr, setLookupErr] = useState<string | null>(null);

  const [readState, setReadState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [readErr, setReadErr] = useState<string | null>(null);
  const [positions, setPositions] = useState<{
    usdc: SaveVaultPosition;
    wld: SaveVaultPosition;
  } | null>(null);

  const [apyOpen, setApyOpen] = useState(false);

  // Deposit tab state
  const [selectedToken, setSelectedToken] = useState<SaveAssetSymbol>("USDC");
  const [amount, setAmount] = useState("");
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [depositMsg, setDepositMsg] = useState<string | null>(null);
  const [depositPending, setDepositPending] = useState(false);

  // Withdraw tab state
  const [withdrawToken, setWithdrawToken] = useState<SaveAssetSymbol>("USDC");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawUseMaxShares, setWithdrawUseMaxShares] = useState(false);
  const [withdrawPreviewOpen, setWithdrawPreviewOpen] = useState(false);
  const [withdrawMsg, setWithdrawMsg] = useState<string | null>(null);
  const [withdrawPending, setWithdrawPending] = useState(false);

  // Claim Rewards (Merkl v4) tab state
  const [merklState, setMerklState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [merklErr, setMerklErr] = useState<string | null>(null);
  const [merklRewards, setMerklRewards] = useState<MerklClaimItem[]>([]);
  const [claimPreviewOpen, setClaimPreviewOpen] = useState(false);
  const [claimMsg, setClaimMsg] = useState<string | null>(null);
  const [claimPending, setClaimPending] = useState(false);

  // Sovereign Exit / Cash Out & Sweep Drawer state
  const [sweepBillsInput, setSweepBillsInput] = useState("");
  const [sweepIncludeLegacy, setSweepIncludeLegacy] = useState(false);
  const [sweepScanning, setSweepScanning] = useState(false);
  const [sweepPlan, setSweepPlan] = useState<CashOutSweepPlan | null>(null);
  const [sweepMsg, setSweepMsg] = useState<string | null>(null);
  const [sweepExecuting, setSweepExecuting] = useState(false);

  // V1-C (t_9d121052): browser-writes capability (post-mount probe) +
  // Sovereign Exit auto-populated bill checklist.
  const [browserWritesReady, setBrowserWritesReady] = useState(false);
  const [vaultConnectBusy, setVaultConnectBusy] = useState(false);
  const [vaultQrOpen, setVaultQrOpen] = useState(false);
  const [autoBills, setAutoBills] = useState<AutoEscrowBill[]>([]);
  const [autoBillsState, setAutoBillsState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [selectedAutoBills, setSelectedAutoBills] = useState<Record<string, boolean>>({});

  const activeAddress =
    address && isAddress(address)
      ? address
      : lookupAddr && isAddress(lookupAddr)
        ? lookupAddr
        : null;

  const reqIdRef = useRef(0);
  const loadBalancesAndPositions = useCallback(async (addr: string) => {
    const reqId = ++reqIdRef.current;
    setReadState("loading");
    setReadErr(null);
    const res = await readSaveVaultPositions(addr);
    if (reqId !== reqIdRef.current) return; // mid-flight lookup race guard
    if (res.ok) {
      setPositions({ usdc: res.usdc, wld: res.wld });
      setReadState("ok");
      setReadErr(null);
    } else {
      setPositions(null);
      setReadState("error");
      setReadErr(res.error);
    }
  }, []);

  const loadMerkl = useCallback(async (addr: string) => {
    setMerklState("loading");
    setMerklErr(null);
    const res = await fetchMerklRewardsViaProxy(addr);
    if (res.ok) {
      setMerklRewards(res.rewards);
      setMerklState("ok");
      setMerklErr(null);
    } else {
      setMerklRewards([]);
      setMerklState("error");
      setMerklErr(res.error);
    }
  }, []);

  useEffect(() => {
    if (address && isAddress(address)) {
      void loadBalancesAndPositions(address);
      void loadMerkl(address);
    }
  }, [address, loadBalancesAndPositions, loadMerkl]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const r = await fetch("/api/morpho-save", { cache: "no-store" });
        const j = (await r.json()) as MorphoResp;
        if (!cancelled) setMorpho(j);
      } catch {
        if (!cancelled) {
          setMorpho({ ok: false, degraded: true, rate: "Live rate syncing", reason: "fetch_error" });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // V1-C: browser-writes capability is a post-mount probe — first render stays
  // hydration-stable (false); handlers re-probe directly before any value move.
  useEffect(() => {
    setBrowserWritesReady(isBrowserWritesReady());
  }, []);

  // V1-C Sovereign Exit auto-fill: claimable / refundable-candidate bills for
  // the active address come from the same-origin /api/bills-for trail; the
  // on-chain sweep still verifies settled status + >=72h expiry per bill.
  useEffect(() => {
    if (!activeAddress) {
      setAutoBills([]);
      setAutoBillsState("idle");
      return;
    }
    let cancelled = false;
    void (async () => {
      setAutoBillsState("loading");
      try {
        const r = await fetch(
          `/api/bills-for?address=${encodeURIComponent(activeAddress)}&live=1`,
          { cache: "no-store" },
        );
        const payload = (await r.json()) as { bills?: AutoEscrowBill[] } | AutoEscrowBill[];
        const bills = Array.isArray(payload) ? payload : (payload.bills ?? []);
        if (cancelled) return;
        // executed/fully_confirmed = settled & claimable; initiated = refundable
        // candidate (the sweep verifies the >=72h expiry on-chain). refunded /
        // created / joined are excluded — nothing to claim or rescue there.
        const candidates = bills.filter((b) =>
          ["executed", "fully_confirmed", "initiated"].includes(b.status),
        );
        setAutoBills(candidates);
        setSelectedAutoBills(Object.fromEntries(candidates.map((b) => [b.bill_id, true])));
        setAutoBillsState("ok");
      } catch {
        if (!cancelled) {
          setAutoBills([]);
          setAutoBillsState("error");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeAddress]);

  const usdcVaultMeta = morpho?.vaults?.find((v) =>
    (v.assetSymbol ?? "").toUpperCase().includes("USDC"),
  );
  const wldVaultMeta = morpho?.vaults?.find((v) =>
    (v.assetSymbol ?? "").toUpperCase().includes("WLD"),
  );

  // Pin every vault target strictly against the audited Chain-480 Re7 allowlist.
  const pinnedDepositVault =
    (selectedToken === "USDC"
      ? findPinnedSaveVault(usdcVaultMeta?.id, "USDC")
      : findPinnedSaveVault(wldVaultMeta?.id, "WLD")) ??
    PINNED_SAVE_VAULTS_480[selectedToken];

  const pinnedWithdrawVault = PINNED_SAVE_VAULTS_480[withdrawToken];

  const upstreamDepositUnpinned = Boolean(
    (selectedToken === "USDC" ? usdcVaultMeta?.id : wldVaultMeta?.id) &&
      !findPinnedSaveVault(
        selectedToken === "USDC" ? usdcVaultMeta?.id : wldVaultMeta?.id,
        selectedToken,
      ),
  );

  const {
    usdcApy,
    wldApy,
    utcStamp: morphoUtcStamp,
  } = extractMorphoRates(morpho);
  const pohVault =
    morpho?.vaults?.find((v) => v.pohCampaignLive) ?? morpho?.vaults?.[0] ?? null;
  const selectedApy = selectedToken === "USDC" ? usdcApy : wldApy;
  const rateLabel = (apy: number | null) =>
    apy === null ? "Live rate syncing" : `${apy.toFixed(2)}%`;

  // Anti-False-Quarantine: upstream degradation flag for the degraded banner (#451 sync with #450).
  const isUpstreamDegraded = morpho !== null && (!morpho.ok || morpho.degraded === true);

  const usdcWalletBal = positions?.usdc.walletBalance ?? null;
  const wldWalletBal = positions?.wld.walletBalance ?? null;
  const usdcVaultAssets = positions?.usdc.totalPositionAssets ?? null;
  const wldVaultAssets = positions?.wld.totalPositionAssets ?? null;
  const activeWithdrawPos =
    withdrawToken === "USDC" ? positions?.usdc ?? null : positions?.wld ?? null;
  const withdrawDec = pinnedWithdrawVault.decimals;
  const depositDec = pinnedDepositVault.decimals;

  const handleLookupGo = async () => {
    const cleaned = lookup.trim();
    if (!cleaned) return;
    if (isAddress(cleaned)) {
      setLookupErr(null);
      setLookupAddr(cleaned);
      void loadBalancesAndPositions(cleaned);
      void loadMerkl(cleaned);
      return;
    }
    // WAVE V1-B (slice 3-2): signed-out handle lookup. Benchmark handles
    // (vitalik.eth) resolve from the U4 map; @username / name.eth resolve
    // through the read-only hbs-standing service. Invalid queries get crisp
    // inline help — never a silent dead end.
    const bench = resolveBenchmarkHandle(cleaned);
    if (bench && isAddress(bench.lower)) {
      setLookupErr(null);
      setLookupAddr(bench.lower);
      void loadBalancesAndPositions(bench.lower);
      void loadMerkl(bench.lower);
      return;
    }
    try {
      const res = await fetch(`/api/hbs-standing?q=${encodeURIComponent(cleaned)}`, { cache: "no-store" });
      if (res.ok) {
        const payload = (await res.json()) as { address?: unknown };
        if (typeof payload.address === "string" && isAddress(payload.address)) {
          setLookupErr(null);
          setLookupAddr(payload.address);
          void loadBalancesAndPositions(payload.address);
          void loadMerkl(payload.address);
          return;
        }
      }
    } catch {
      // fall through to inline help
    }
    setLookupErr("Unrecognized: try a full 0x address, a World @username (e.g. @samaltman), or name.eth (e.g. vitalik.eth).");
  };

  const handleDepositAction = async () => {
    setDepositMsg(null);
    if (!WRITES_LIVE && !isBrowserWritesReady() && !amount.trim()) {
      setAmount("100");
      setReceiptOpen(true);
      return;
    }
    const parsed = parseTokenAmount(amount, depositDec);
    if (parsed === null || parsed <= BigInt(0)) {
      setDepositMsg(`Enter a valid ${selectedToken} amount above zero.`);
      return;
    }
    if (!WRITES_LIVE && !isBrowserWritesReady()) {
      setReceiptOpen(true);
      return;
    }
    setDepositPending(true);
    try {
      if (WRITES_LIVE) {
        // MiniKit lane (World App): portal-review protection holds — env-gated
        // live writes only, sendOps path unchanged.
        if (!activeAddress) {
          setDepositMsg("Connect your wallet to sign this vault deposit.");
          return;
        }
        const currentAllowance =
          selectedToken === "USDC"
            ? positions?.usdc.vaultAllowance ?? null
            : positions?.wld.vaultAllowance ?? null;
        const built = buildMorphoDepositOps({
          asset: selectedToken,
          vault: pinnedDepositVault.id,
          exactAssets: parsed,
          receiver: activeAddress,
          currentAllowance,
        });
        const res = await sendOps(built.ops, 480);
        if (res.ok) {
          setDepositMsg(
            `Deposited ${amount.trim()} ${selectedToken} into ${pinnedDepositVault.name}. Nothing left pending.`,
          );
          void loadBalancesAndPositions(activeAddress);
        } else {
          setDepositMsg(narrateTxError(`${res.reason}: ${res.detail}`));
        }
      } else {
        // V1-C browser lane (outside MiniKit): sign from the connected EIP-1193
        // account itself — exact-amount approve always re-sent (the allowance
        // read belongs to the looked-up address, not necessarily the signer).
        const acct = await resolveBrowserWalletAccount();
        if (!acct.ok) {
          setDepositMsg(acct.detail ?? "Connect a browser wallet to sign this deposit.");
          return;
        }
        let currentAllowance: bigint | null = null;
        try {
          currentAllowance = await readChain480Erc20Allowance({
            token: selectedToken === "WLD" ? WLD_480 : USDC_480,
            owner: acct.address,
            spender: pinnedDepositVault.id,
          });
        } catch {
          currentAllowance = null;
        }
        const built = buildMorphoDepositOps({
          asset: selectedToken,
          vault: pinnedDepositVault.id,
          exactAssets: parsed,
          receiver: acct.address,
          currentAllowance,
        });
        const res = await executeSaveOpsViaBrowserWallet({
          ops: built.ops,
          from: acct.address,
          onStep: (step, _total, phase) => {
            if (phase === "confirming" && step === 1) {
              setDepositMsg("Step 1/2: Confirming exact approval…");
            }
            if (phase === "signing" && step === 2) {
              setDepositMsg("Step 2/2: Depositing into Morpho vault…");
            }
          },
        });
        if (res.ok) {
          setDepositMsg(
            `Deposited ${amount.trim()} ${selectedToken} into ${built.vault.name} via your browser wallet.`,
          );
          if (activeAddress) void loadBalancesAndPositions(activeAddress);
        } else {
          setDepositMsg(narrateTxError(`${res.reason}: ${res.detail ?? ""}`));
        }
      }
    } catch (err) {
      setDepositMsg(
        err instanceof Error ? err.message : "Could not prepare vault deposit.",
      );
    } finally {
      setDepositPending(false);
    }
  };

  const handleWithdrawUseMax = () => {
    setWithdrawPreviewOpen(false);
    setWithdrawMsg(null);
    if (!activeWithdrawPos) return;
    if (activeWithdrawPos.maxWithdrawAssets <= BigInt(0)) {
      setWithdrawAmount("0.00");
      setWithdrawUseMaxShares(false);
      return;
    }
    setWithdrawAmount(
      trimmedAmount(activeWithdrawPos.maxWithdrawAssets, withdrawDec, "0.00"),
    );
    setWithdrawUseMaxShares(true);
  };

  const handleWithdrawAction = async () => {
    setWithdrawMsg(null);
    if (activeWithdrawPos && activeWithdrawPos.liquidityStatus === "queued") {
      setWithdrawMsg(
        `Your ${withdrawToken} reserve is temporarily utilized by borrowers (Queued: ETA variable). Try again once liquidity returns.`,
      );
      return;
    }
    const parsed = parseTokenAmount(withdrawAmount, withdrawDec);
    if (parsed === null || parsed <= BigInt(0)) {
      setWithdrawMsg(`Enter a valid ${withdrawToken} withdrawal amount above zero.`);
      return;
    }
    if (
      activeWithdrawPos &&
      parsed > activeWithdrawPos.maxWithdrawAssets
    ) {
      setWithdrawMsg(
        `Only ${trimmedAmount(activeWithdrawPos.maxWithdrawAssets, withdrawDec, "0.00")} ${withdrawToken} is liquid right now; the rest is queued.`,
      );
      return;
    }
    if (!WRITES_LIVE && !isBrowserWritesReady()) {
      setWithdrawPreviewOpen(true);
      return;
    }
    setWithdrawPending(true);
    try {
      if (WRITES_LIVE) {
        // MiniKit lane (World App): env-gated live writes, sendOps unchanged.
        if (!activeAddress) {
          setWithdrawMsg("Connect your wallet to sign this vault withdrawal.");
          return;
        }
        const built =
          withdrawUseMaxShares &&
          activeWithdrawPos &&
          activeWithdrawPos.maxRedeemShares > BigInt(0)
            ? buildMorphoRedeemOps({
                asset: withdrawToken,
                vault: pinnedWithdrawVault.id,
                shares: activeWithdrawPos.maxRedeemShares,
                owner: activeAddress,
                receiver: activeAddress,
                maxRedeemShares: activeWithdrawPos.maxRedeemShares,
              })
            : buildMorphoWithdrawOps({
                asset: withdrawToken,
                vault: pinnedWithdrawVault.id,
                assets: parsed,
                owner: activeAddress,
                receiver: activeAddress,
                maxWithdrawAssets: activeWithdrawPos?.maxWithdrawAssets ?? null,
              });
        const res = await sendOps(built.ops, 480);
        if (res.ok) {
          setWithdrawMsg(
            `Withdrew ${withdrawAmount.trim()} ${withdrawToken} back to your wallet.`,
          );
          void loadBalancesAndPositions(activeAddress);
        } else {
          setWithdrawMsg(narrateTxError(`${res.reason}: ${res.detail}`));
        }
      } else {
        // V1-C browser lane (outside MiniKit): owner + receiver are the
        // connected EIP-1193 account; liquidity pre-check stays best-effort
        // against the looked-up position — the chain is the final arbiter.
        const acct = await resolveBrowserWalletAccount();
        if (!acct.ok) {
          setWithdrawMsg(acct.detail ?? "Connect a browser wallet to sign this withdrawal.");
          return;
        }
        const built =
          withdrawUseMaxShares &&
          activeWithdrawPos &&
          activeWithdrawPos.maxRedeemShares > BigInt(0)
            ? buildMorphoRedeemOps({
                asset: withdrawToken,
                vault: pinnedWithdrawVault.id,
                shares: activeWithdrawPos.maxRedeemShares,
                owner: acct.address,
                receiver: acct.address,
                maxRedeemShares: activeWithdrawPos.maxRedeemShares,
              })
            : buildMorphoWithdrawOps({
                asset: withdrawToken,
                vault: pinnedWithdrawVault.id,
                assets: parsed,
                owner: acct.address,
                receiver: acct.address,
                maxWithdrawAssets: activeWithdrawPos?.maxWithdrawAssets ?? null,
              });
        const res = await executeSaveOpsViaBrowserWallet({ ops: built.ops, from: acct.address });
        if (res.ok) {
          setWithdrawMsg(
            `Withdrew ${withdrawAmount.trim()} ${withdrawToken} back to your wallet via your browser wallet.`,
          );
          if (activeAddress) void loadBalancesAndPositions(activeAddress);
        } else {
          setWithdrawMsg(narrateTxError(`${res.reason}: ${res.detail ?? ""}`));
        }
      }
    } catch (err) {
      setWithdrawMsg(
        err instanceof Error ? err.message : "Could not prepare withdrawal.",
      );
    } finally {
      setWithdrawPending(false);
    }
  };

  const handleClaimAction = async () => {
    setClaimMsg(null);
    if (!WRITES_LIVE) {
      setClaimPreviewOpen(true);
      return;
    }
    if (!activeAddress) {
      setClaimMsg("Connect your wallet to claim rewards.");
      return;
    }
    if (merklRewards.length === 0) {
      setClaimMsg("No claimable Merkl rewards are waiting right now.");
      return;
    }
    setClaimPending(true);
    try {
      const ops = buildMerklClaimOps({
        user: activeAddress,
        rewards: merklRewards,
      });
      const res = await sendOps(ops, 480);
      if (res.ok) {
        setClaimMsg("Merkl rewards claimed directly to your wallet.");
        void loadMerkl(activeAddress);
      } else {
        setClaimMsg(narrateTxError(`${res.reason}: ${res.detail}`));
      }
    } catch (err) {
      setClaimMsg(
        err instanceof Error ? err.message : "Could not prepare Merkl claim.",
      );
    } finally {
      setClaimPending(false);
    }
  };

  const handleSweepScan = async () => {
    if (!activeAddress) {
      setSweepMsg("Connect or look up a 0x wallet address first.");
      return;
    }
    setSweepScanning(true);
    setSweepMsg(null);
    try {
      // V1-C: sovereign sweep bills = auto-populated checked bills (from
      // /api/bills-for) UNION the manual custom-0x input, deduped.
      const autoSelected = autoBills
        .filter((b) => selectedAutoBills[b.bill_id] ?? true)
        .map((b) => b.bill_id);
      const manual = sweepBillsInput
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter((s) => isAddress(s));
      const billAddresses = Array.from(new Set([...autoSelected, ...manual])).filter(
        (s) => isAddress(s),
      );
      const plan = await scanCashOutSweep({
        wallet: activeAddress,
        billAddresses,
        includeLegacyErc20Revoke: sweepIncludeLegacy,
        includeMorphoOps: WRITES_LIVE,
      });
      setSweepPlan(plan);
    } catch (err) {
      setSweepMsg(
        err instanceof Error ? err.message : "Unable to scan exit positions right now.",
      );
    } finally {
      setSweepScanning(false);
    }
  };

  const handleSweepExecute = async () => {
    if (!sweepPlan || sweepPlan.directOps.length === 0) return;
    setSweepExecuting(true);
    setSweepMsg(null);
    try {
      const res = await executeCashOutSweep(sweepPlan);
      if (res.ok) {
        setSweepMsg("Sovereign sweep confirmed on World Chain.");
        if (activeAddress) void loadBalancesAndPositions(activeAddress);
        void handleSweepScan();
      } else {
        const firstFail = res.results.find((r) => !r.ok);
        setSweepMsg(
          firstFail && !firstFail.ok
            ? narrateTxError(`${firstFail.reason}: ${firstFail.detail}`)
            : "Sweep could not complete right now: nothing was lost.",
        );
      }
    } catch (err) {
      setSweepMsg(
        err instanceof Error ? err.message : "Unable to run sovereign sweep.",
      );
    } finally {
      setSweepExecuting(false);
    }
  };

  const depositParsed = parseTokenAmount(amount, depositDec);
  const merklSummaryText =
    merklState === "error"
      ? merklErr ?? "Rewards check unavailable"
      : merklState === "loading"
        ? "Syncing Merkl rewards…"
        : merklRewards.length === 0
          ? "0 claimable WLD rewards ready"
          : merklRewards
              .map(
                (r) =>
                  `${trimmedAmount(r.claimableAmount, r.decimals, "0")} ${r.symbol}`,
              )
              .join(" · ");

  return (
    <section
      data-testid="save-dashboard"
      className="mt-1 rounded-2xl border border-line p-3 min-[640px]:mt-3 min-[640px]:p-4"
      style={{ background: "#0B0B0F" }}
      aria-label="TandaSave Reserves Dashboard"
    >
      {/* ===== Portfolio Header ===== */}
      <div data-testid="save-portfolio-header" className="space-y-2.5 min-[640px]:space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold" style={{ color: "#F5F5F7" }}>
              TandaSave · Reserves
            </h2>
            {(morpho === null || readState === "loading") && (
              <span
                role="status"
                data-testid="save-syncing-pill"
                className="obsidian-tonal-well inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 font-mono text-[10px] text-sky-300"
              >
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-400" aria-hidden="true" />
                Syncing live chain...
              </span>
            )}
          </div>
          {readState === "error" && activeAddress && (
            <button
              type="button"
              data-testid="save-retry-read"
              onClick={() => void loadBalancesAndPositions(activeAddress)}
              className="min-h-[36px] rounded-lg px-2.5 text-xs font-bold"
              style={{ border: `1px solid ${ORANGE}`, color: ORANGE }}
            >
              Retry sync
            </button>
          )}
        </div>

        {isUpstreamDegraded && (
          <div
            role="status"
            data-testid="save-degraded-upstream-banner"
            className="obsidian-tonal-well rounded-xl p-2.5 text-xs min-[640px]:p-3"
            style={{ color: "#f6d8ae" }}
          >
            <p className="font-semibold">
              {!morpho?.ok
                ? "Morpho rate feed temporarily syncing: vault principal remains 100% non-custodial"
                : "Using fallback Morpho vault feed while primary rate oracle syncs"}
            </p>
            <p className="mt-0.5 text-[11px]" style={{ color: "#d5bfa0" }}>
              Rates display &ldquo;Live rate syncing&rdquo; rather than estimates during upstream lag. Your World Chain vault shares and withdrawals stay unaffected.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 min-[960px]:grid-cols-12">
          <div
            data-testid="save-total-balance"
            className="obsidian-tonal-well rounded-xl p-3 min-[640px]:p-4 min-[960px]:col-span-6"
          >
            <p
              className="text-[10px] uppercase tracking-wide"
              style={{ color: "#8a8a93" }}
            >
              Wallet Available
            </p>
            {activeAddress ? (
              readState === "error" ? (
                <p
                  data-testid="save-wallet-error"
                  className="mt-1 text-xs font-semibold"
                  style={{ color: ORANGE }}
                >
                  Unavailable: tap Retry sync
                </p>
              ) : readState === "loading" && !positions ? (
                <p className="mt-1 text-xs font-semibold" style={{ color: "#8a8a93" }}>
                  Syncing on-chain…
                </p>
              ) : (
                <div className="mt-1 space-y-0.5 tabular-nums">
                  <p className="text-base font-bold" style={{ color: ORANGE }}>
                    {fmt(usdcWalletBal, 6)}{" "}
                    <span className="text-[10px] font-semibold" style={{ color: SLATE_TEXT }}>
                      USDC
                    </span>
                  </p>
                  <p className="text-base font-bold" style={{ color: ORANGE }}>
                    {fmt(wldWalletBal, 18)}{" "}
                    <span className="text-[10px] font-semibold" style={{ color: SLATE_TEXT }}>
                      WLD
                    </span>
                  </p>
                </div>
              )
            ) : (
              <div className="mt-1.5 space-y-1.5">
                <div className="flex items-center gap-2">
                  <input
                    data-testid="save-lookup-input"
                    inputMode="text"
                    value={lookup}
                    onChange={(e) => setLookup(e.target.value)}
                    placeholder="0x · @username · name.eth"
                    aria-label="Balance lookup (0x address, @username or name.eth)"
                    className="tb-input min-h-[44px] min-w-0 flex-1 px-3 text-xs text-slate-100"
                  />
                  <button
                    type="button"
                    data-testid="save-lookup-go"
                    data-tap-tight="true"
                    disabled={!lookup}
                    onClick={handleLookupGo}
                    className="obsidian-btn-quiet min-h-[44px] shrink-0 rounded-full px-4 text-xs font-semibold disabled:opacity-50"
                  >
                    Check
                  </button>
                </div>
                {lookupErr && (
                  <p className="text-[10px]" style={{ color: ORANGE }}>
                    {lookupErr}
                  </p>
                )}
              </div>
            )}
          </div>

          <div
            data-testid="save-total-apy"
            className="obsidian-tonal-well rounded-xl p-3 min-[640px]:p-4 min-[960px]:col-span-6"
          >
            <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wide text-[#8a8a93]">
              <span>
                {isPohVerified && pohVault?.pohCampaignLive
                  ? `Verified Human Rate ✓: ${(pohVault.pohBoostedApy ?? usdcApy ?? 0).toFixed(2)}%`
                  : "Open Rate"}
              </span>
              <button
                type="button"
                data-testid="save-apy-info"
                data-tap-tight=""
                aria-expanded={apyOpen}
                aria-label="Explain the variable vault reported rate"
                onClick={() => setApyOpen((v) => !v)}
                className="-my-3 -mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0"
                style={{
                  background: "transparent",
                  border: 0,
                  padding: 0,
                }}
              >
                <span
                  aria-hidden="true"
                  className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px] font-bold leading-none"
                  style={{
                    border: `1px solid ${ZIMA}`,
                    color: ZIMA,
                    background: "rgba(56,189,248,0.08)",
                  }}
                >
                  i
                </span>
              </button>
            </div>
            <p className="mt-0.5 text-[10px] font-normal leading-snug text-[#8a8a93]">
              {isPohVerified && pohVault?.pohCampaignLive
                ? `first 1,000 · ${(usdcApy ?? 0).toFixed(2)}% Open rate above 1,000`
                : "Available now · No World ID required · No cap"}
            </p>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-0.5 tabular-nums">
              <p className="text-base font-bold" style={{ color: ZIMA }}>
                {rateLabel(usdcApy)}{" "}
                <span className="text-[10px] font-semibold" style={{ color: SLATE_TEXT }}>
                  USDC rate
                </span>
              </p>
              <p className="text-base font-bold" style={{ color: ZIMA }}>
                {rateLabel(wldApy)}{" "}
                <span className="text-[10px] font-semibold" style={{ color: SLATE_TEXT }}>
                  WLD rate
                </span>
              </p>
            </div>
            <p
              data-testid="save-apy-utc-stamp"
              className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums"
            >
              {morphoUtcStamp}
            </p>
            {apyOpen && (
              <p
                data-testid="save-apy-tooltip"
                className="mt-1 text-[10px]"
                style={{ color: "#8a8a93" }}
              >
                Variable rate from live Morpho vaults on World Chain. Rates fluctuate; not a guarantee.
              </p>
            )}
          </div>
        </div>
        {pohVault?.pohCampaignLive && !isPohVerified ? (
          <p
            data-testid="save-poh-rate-teaser"
            className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-snug"
            style={{ color: "#F5F5F7" }}
          >
            Verified Human Rate: USDC up to{" "}
            {pohVault.pohBoostedApy == null ? "Pending" : pohVault.pohBoostedApy.toFixed(2)}% (+
            {(pohVault.pohBoostDelta ?? 0).toFixed(2)}% on first 1,000 USDC/WLD) →{" "}
            <a href="/profile#worldid-verify" className="underline" style={{ color: "#38BDF8" }}>
              Verify World ID
            </a>
          </p>
        ) : null}

        <div data-testid="save-lifetime-earnings" className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2 sm:gap-3">
          <div className="obsidian-tonal-well rounded-xl p-2.5 min-[640px]:p-4">
            <p
              className="text-[10px] uppercase tracking-wide"
              style={{ color: "#8a8a93" }}
            >
              Vault Position (Morpho)
            </p>
            <p className="mt-0.5 hidden text-[10px] text-[#8a8a93] min-[640px]:block">
              Live Chain-480 Re7 vault balance
            </p>
            <div className="mt-1.5 tabular-nums min-[640px]:mt-2" data-testid="save-morpho-earnings">
              {readState === "error" ? (
                <p className="text-sm font-bold" style={{ color: ORANGE }}>
                  {readErr ?? "Network read failed: tap Retry sync"}
                </p>
              ) : readState === "loading" && !positions ? (
                <p className="text-sm font-bold" style={{ color: SLATE_TEXT }}>
                  Syncing vault shares…
                </p>
              ) : activeAddress && positions ? (
                <div className="space-y-0.5">
                  <p className="text-sm font-bold" style={{ color: ORANGE }}>
                    {fmt(usdcVaultAssets, 6)}{" "}
                    <span className="text-[10px] font-semibold" style={{ color: SLATE_TEXT }}>
                      USDC
                    </span>
                  </p>
                  <p className="text-sm font-bold" style={{ color: ORANGE }}>
                    {fmt(wldVaultAssets, 18)}{" "}
                    <span className="text-[10px] font-semibold" style={{ color: SLATE_TEXT }}>
                      WLD
                    </span>
                  </p>
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    data-testid="save-connect-vaults-btn"
                    data-tap-tight="true"
                    disabled={vaultConnectBusy}
                    onClick={() => {
                      if (probeCapability() === "worldapp") {
                        setVaultConnectBusy(true);
                        void signInAtIntent("/save").finally(() => setVaultConnectBusy(false));
                        return;
                      }
                      setVaultQrOpen(true);
                    }}
                    className="obsidian-btn-quiet inline-flex min-h-[44px] w-full items-center justify-between gap-1.5 rounded-xl px-2.5 py-1.5 text-left text-[11px] font-semibold leading-tight text-sky-200 disabled:opacity-60 min-[640px]:px-4 min-[640px]:py-2 min-[640px]:text-xs"
                  >
                    <span>{vaultConnectBusy ? "Connecting wallet…" : "Connect wallet to read vaults"}</span>
                    <span aria-hidden="true">→</span>
                  </button>
                  {vaultQrOpen && (
                    <InAppAuthDialog
                      open={vaultQrOpen}
                      redirectPath="/save"
                      onClose={() => setVaultQrOpen(false)}
                      title="Connect wallet to TandaSave"
                    />
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="obsidian-tonal-well rounded-xl p-2.5 min-[640px]:p-4">
            <p
              className="text-[10px] uppercase tracking-wide"
              style={{ color: "#8a8a93" }}
            >
              $TANDA Earned (stewardship)
            </p>
            <p
              className="mt-1.5 text-sm font-bold min-[640px]:mt-2"
              style={{ color: "#34D399" }}
              data-testid="save-tanda-earnings"
            >
              0 $TANDA
            </p>
          </div>
        </div>
      </div>

      {/* ===== Action Tabs / Drawers ===== */}
      <div role="tablist" aria-label="Save actions" className="mt-4 grid grid-cols-3 gap-1.5">
        {(
          [
            ["deposit", "Deposit"],
            ["withdraw", "Withdraw"],
            ["claim", "Rewards"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            data-testid={`save-tab-${k}`}
            data-tap-tight=""
            onClick={() => setTab(k)}
            className="min-h-[36px] h-auto py-1 px-1.5 text-[11px] leading-tight whitespace-nowrap rounded-lg"
            style={
              tab === k
                ? {
                    background: "rgba(56,189,248,0.16)",
                    border: `1px solid ${ZIMA}`,
                    color: ZIMA,
                    boxShadow: "0 0 0 1px rgba(56,189,248,0.22)",
                  }
                : {
                    border: `1px solid ${SLATE_BORDER}`,
                    background: SLATE_BG,
                    color: SLATE_TEXT,
                  }
            }
          >
            {label}
          </button>
        ))}
      </div>

      <div
        data-testid={`save-action-${tab}`}
        className="mt-3 rounded-xl p-3"
        style={{ border: "1px solid #26262e", background: "#141419" }}
      >
        {tab === "deposit" && (
          <div className="space-y-2">
            <p className="text-xs" style={{ color: "#c9c9d1" }}>
              Deposit into a non-custodial Morpho vault on World Chain. Exact-amount approval only.
            </p>
            <div className="flex gap-1" role="group" aria-label="Deposit token">
              {(["USDC", "WLD"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  data-testid={`save-token-${t.toLowerCase()}`}
                  data-tap-tight=""
                  aria-pressed={selectedToken === t}
                  onClick={() => {
                    setSelectedToken(t);
                    setReceiptOpen(false);
                    setDepositMsg(null);
                  }}
                  className="h-[34px] flex-1 rounded-lg text-xs font-bold"
                  style={
                    selectedToken === t
                      ? {
                          background: "rgba(56,189,248,0.16)",
                          border: `1px solid ${ZIMA}`,
                          color: ZIMA,
                          boxShadow: "0 0 0 1px rgba(56,189,248,0.22)",
                        }
                      : {
                          border: `1px solid ${SLATE_BORDER}`,
                          background: SLATE_BG,
                          color: SLATE_TEXT,
                        }
                  }
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                data-testid="save-amount-input"
                inputMode="decimal"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setReceiptOpen(false);
                  setDepositMsg(null);
                }}
                placeholder="e.g. 25.00"
                aria-label="Deposit amount"
                className="min-h-[44px] flex-1 rounded-lg px-3 text-sm"
                style={{
                  border: "1px solid #26262e",
                  background: "#0B0B0F",
                  color: "#F5F5F7",
                }}
              />
              <button
                type="button"
                data-testid="save-use-max"
                data-tap-tight=""
                onClick={() => {
                  const bal =
                    selectedToken === "USDC" ? usdcWalletBal : wldWalletBal;
                  setAmount(
                    bal !== null ? trimmedAmount(bal, depositDec, "0.00") : "",
                  );
                  setReceiptOpen(false);
                  setDepositMsg(null);
                }}
                className="shrink-0 whitespace-nowrap h-auto min-h-[45px] px-3 rounded-xl inline-flex items-center justify-center leading-none text-xs font-bold"
                style={{ border: "1px solid #475569", background: "#334155", color: "#E2E8F0" }}
              >
                Use Max
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick principal amounts">
              {["25", "100", "500", "1000"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  data-tap-tight=""
                  data-testid={`save-calc-preset-${preset}`}
                  aria-pressed={amount.trim() === preset}
                  onClick={() => {
                    setAmount(preset);
                    setReceiptOpen(false);
                    setDepositMsg(null);
                  }}
                  className="min-h-[34px] rounded-lg px-2.5 text-[11px] font-semibold tabular-nums transition"
                  style={
                    amount.trim() === preset
                      ? {
                          background: "rgba(56,189,248,0.16)",
                          border: `1px solid ${ZIMA}`,
                          color: ZIMA,
                        }
                      : {
                          border: `1px solid ${SLATE_BORDER}`,
                          background: SLATE_BG,
                          color: SLATE_TEXT,
                        }
                  }
                >
                  {selectedToken === "USDC" ? `$${preset}` : `${preset} WLD`}
                </button>
              ))}
              {!WRITES_LIVE && (
                <span
                  data-testid="save-v11-rollout-badge"
                  className="ml-auto rounded-full border border-sky-400/35 bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300"
                >
                  V1.1 Vault Write Rollout
                </span>
              )}
            </div>
            <div
              data-testid="save-rate-calculator-panel"
              className="obsidian-tonal-well grid grid-cols-2 gap-2 rounded-lg p-2.5 text-[11px]"
            >
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Open Tier Projection
                </span>
                <span className="font-mono font-semibold text-slate-100 tabular-nums">
                  {selectedApy !== null
                    ? `${selectedApy.toFixed(2)}% var · ${((Number(amount || "100") || 100) * selectedApy / 100 / 12).toFixed(2)}/mo`
                    : "Syncing live rate"}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Verified Human (World ID)
                </span>
                <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                  {pohVault?.pohCampaignLive && typeof pohVault.pohBoostedApy === "number"
                    ? `${pohVault.pohBoostedApy.toFixed(2)}% up to ${pohVault.pohCapUnits ?? 1000}`
                    : selectedApy !== null
                      ? `${selectedApy.toFixed(2)}% var · 0% fee`
                      : "Same base rate"}
                </span>
              </div>
              <p className="col-span-2 text-[10px] text-slate-400">
                0% principal fee · $0 checkout fee · ERC-4626 non-custodial vault on World Chain 480.
              </p>
            </div>
            <p
              data-testid="save-projected-earnings"
              className="text-[11px]"
              style={{ color: "#8a8a93" }}
            >
              {estimateYearlyYieldText(amount, depositDec, selectedApy, {
                isPohVerified,
                pohCampaignLive: Boolean(pohVault?.pohCampaignLive),
                capUnits: pohVault?.pohCapUnits ?? 1000,
                boostedApy: pohVault?.pohBoostedApy ?? null,
              })}
            </p>
            {upstreamDepositUnpinned && (
              <p className="text-[11px]" style={{ color: ORANGE }}>
                Safety check: unrecognized upstream vault ignored; pinned Re7 {selectedToken} vault enforced.
              </p>
            )}
            <button
              type="button"
              data-testid="save-deposit-cta"
              disabled={
                depositPending ||
                ((WRITES_LIVE || browserWritesReady) &&
                  (!amount.trim() || !(Number(amount) > 0)))
              }
              onClick={() => void handleDepositAction()}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl text-sm font-bold disabled:opacity-50"
              style={{ background: PINK, color: "#0B0B0F" }}
            >
              {depositPending
                ? "Submitting Deposit…"
                : WRITES_LIVE || browserWritesReady
                  ? `Deposit ${selectedToken}`
                  : !amount.trim()
                    ? `Calculate 100 ${selectedToken} Reserve Projection`
                    : "Preview Vault Deposit"}
            </button>
            {!WRITES_LIVE && (
              <p className="mt-1 h-auto min-h-fit whitespace-normal leading-relaxed text-[11px]" style={{ color: SLATE_TEXT }}>
                Interactive World Chain Reserve &amp; Rate Calculator active during V1.1 Vault Write Rollout. World Chain 480 escrow splits are live today at $0 checkout fee.
              </p>
            )}
            {depositMsg && (
              <p
                role="status"
                data-testid="save-deposit-status"
                className="text-[11px]"
                style={{ color: ORANGE }}
              >
                {depositMsg}
              </p>
            )}
            {receiptOpen && !WRITES_LIVE && (
              <div
                data-testid="save-preview-receipt"
                className="space-y-0.5 rounded-lg p-2 text-[11px]"
                style={{
                  border: "1px solid #26262e",
                  background: "#0B0B0F",
                  color: "#c9c9d1",
                }}
              >
                <p>
                  Pinned Vault: {pinnedDepositVault.name} ({pinnedDepositVault.id})
                </p>
                <p>
                  Asset: {depositParsed !== null ? amount.trim() : "0"} {selectedToken} · Approval: exact amount only (never unlimited) · TandaBill fee: $0.00
                </p>
                <p style={{ color: "#6a6a73" }}>
                  Live deposits unlock post-audit. This is a preview: nothing has been sent.
                </p>
              </div>
            )}
          </div>
        )}

        {tab === "withdraw" && (
          <div className="space-y-2">
            <p className="text-xs" style={{ color: "#c9c9d1" }}>
              Withdraw your reserve directly from the pinned World Chain vault. No exit lock or trust gate.
            </p>
            <div className="flex gap-1" role="group" aria-label="Withdraw token">
              {(["USDC", "WLD"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  data-testid={`save-withdraw-token-${t.toLowerCase()}`}
                  data-tap-tight=""
                  aria-pressed={withdrawToken === t}
                  onClick={() => {
                    setWithdrawToken(t);
                    setWithdrawAmount("");
                    setWithdrawUseMaxShares(false);
                    setWithdrawPreviewOpen(false);
                    setWithdrawMsg(null);
                  }}
                  className="h-[34px] flex-1 rounded-lg text-xs font-bold"
                  style={
                    withdrawToken === t
                      ? {
                          background: "rgba(56,189,248,0.16)",
                          border: `1px solid ${ZIMA}`,
                          color: ZIMA,
                          boxShadow: "0 0 0 1px rgba(56,189,248,0.22)",
                        }
                      : {
                          border: `1px solid ${SLATE_BORDER}`,
                          background: SLATE_BG,
                          color: SLATE_TEXT,
                        }
                  }
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                data-testid="save-withdraw-amount-input"
                inputMode="decimal"
                value={withdrawAmount}
                onChange={(e) => {
                  setWithdrawAmount(e.target.value);
                  setWithdrawUseMaxShares(false);
                  setWithdrawPreviewOpen(false);
                  setWithdrawMsg(null);
                }}
                placeholder={`Withdraw ${withdrawToken} amount`}
                aria-label="Withdraw amount"
                className="min-h-[44px] flex-1 rounded-lg px-3 text-sm"
                style={{
                  border: "1px solid #26262e",
                  background: "#0B0B0F",
                  color: "#F5F5F7",
                }}
              />
              <button
                type="button"
                data-testid="save-withdraw-max"
                data-tap-tight=""
                disabled={readState !== "ok"}
                onClick={handleWithdrawUseMax}
                className="shrink-0 whitespace-nowrap h-auto min-h-[45px] px-3 rounded-xl inline-flex items-center justify-center leading-none text-xs font-bold disabled:opacity-40"
                style={
                  readState === "ok"
                    ? { border: "1px solid #475569", background: "#334155", color: "#E2E8F0" }
                    : { border: `1px solid ${SLATE_BORDER}`, background: SLATE_BG, color: SLATE_TEXT }
                }
              >
                Use Max
              </button>
            </div>
            <p
              data-testid="save-withdraw-liquidity"
              className="text-[11px]"
              style={{ color: "#8a8a93" }}
            >
              {readState === "error"
                ? readErr ?? "Vault liquidity check unavailable: tap Retry sync."
                : activeWithdrawPos
                  ? activeWithdrawPos.queuedAssets > BigInt(0)
                    ? `Liquid now: ${trimmedAmount(activeWithdrawPos.maxWithdrawAssets, withdrawDec, "0.00")} ${withdrawToken} · Queued in borrowers (ETA variable): ${trimmedAmount(activeWithdrawPos.queuedAssets, withdrawDec, "0.00")} ${withdrawToken}`
                    : `Immediately liquid: ${trimmedAmount(activeWithdrawPos.maxWithdrawAssets, withdrawDec, "0.00")} ${withdrawToken} available on World Chain`
                  : "Connect wallet to inspect immediately liquid vs queued vault funds."}
            </p>
            <button
              type="button"
              data-testid="save-withdraw-cta"
              disabled={withdrawPending}
              onClick={() => void handleWithdrawAction()}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-bold disabled:opacity-50"
              style={
                WRITES_LIVE
                  ? { background: PINK, color: "#0B0B0F" }
                  : { background: "#26262e", color: "#F5F5F7" }
              }
            >
              {withdrawPending
                ? "Submitting Withdrawal…"
                : WRITES_LIVE
                  ? `Withdraw ${withdrawToken} →`
                  : "Preview Vault Withdraw"}
            </button>
            {withdrawMsg && (
              <p
                role="status"
                data-testid="save-withdraw-status"
                className="text-[11px]"
                style={{ color: ORANGE }}
              >
                {withdrawMsg}
              </p>
            )}
            {withdrawPreviewOpen && !WRITES_LIVE && (
              <div
                data-testid="save-withdraw-preview-receipt"
                className="space-y-0.5 rounded-lg p-2 text-[11px]"
                style={{
                  border: "1px solid #26262e",
                  background: "#0B0B0F",
                  color: "#c9c9d1",
                }}
              >
                <p>
                  Pinned Vault: {pinnedWithdrawVault.name} ({pinnedWithdrawVault.id})
                </p>
                <p>
                  Withdraw: {withdrawAmount.trim()} {withdrawToken} (
                  {withdrawUseMaxShares ? "full liquid share redeem" : "exact asset withdraw"}) · TandaBill fee: $0.00
                </p>
                <p style={{ color: "#6a6a73" }}>
                  Live withdrawals unlock post-audit. This is a preview: nothing has been sent.
                </p>
              </div>
            )}
          </div>
        )}

        {tab === "claim" && (
          <div className="space-y-2">
            <p className="text-xs" style={{ color: "#c9c9d1" }}>
              Claim Merkl incentive: WLD (Morpho/Merkl) + $TANDA (TandaSave stewardship).
            </p>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span data-testid="save-merkl-summary" style={{ color: BABY_BLUE }}>
                {merklSummaryText}
              </span>
              {merklState === "error" && activeAddress && (
                <button
                  type="button"
                  data-testid="save-merkl-retry"
                  onClick={() => void loadMerkl(activeAddress)}
                  className="min-h-[32px] rounded-lg px-2 text-[11px] font-bold"
                  style={{ border: `1px solid ${ORANGE}`, color: ORANGE }}
                >
                  Retry Merkl
                </button>
              )}
            </div>
            <button
              type="button"
              data-testid="save-claim-cta"
              disabled={claimPending}
              onClick={() => void handleClaimAction()}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-bold disabled:opacity-50"
              style={
                WRITES_LIVE
                  ? { background: PINK, color: "#0B0B0F" }
                  : { background: "#26262e", color: "#F5F5F7" }
              }
            >
              {claimPending
                ? "Claiming Rewards…"
                : WRITES_LIVE
                  ? "Claim Merkl Rewards →"
                  : "Preview Claim"}
            </button>
            {claimMsg && (
              <p
                role="status"
                data-testid="save-claim-status"
                className="text-[11px]"
                style={{ color: ORANGE }}
              >
                {claimMsg}
              </p>
            )}
            {claimPreviewOpen && !WRITES_LIVE && (
              <div
                data-testid="save-claim-preview-receipt"
                className="space-y-0.5 rounded-lg p-2 text-[11px]"
                style={{
                  border: "1px solid #26262e",
                  background: "#0B0B0F",
                  color: "#c9c9d1",
                }}
              >
                <p>Distributor: Merkl v4 World Chain (non-custodial)</p>
                <p>Status: {merklSummaryText} · TandaBill fee: $0.00</p>
                <p style={{ color: "#6a6a73" }}>
                  Live claims unlock post-audit. This is a preview: nothing has been sent.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ===== Program Cards (live /api/morpho-save, fail closed) ===== */}
      <div className="mt-4 grid grid-cols-1 gap-2">
        <div
          data-testid="save-program-usdc"
          className="rounded-xl p-3"
          style={{ border: `1px solid ${BABY_BLUE}40`, background: "#141419" }}
        >
          <p className="text-xs font-bold" style={{ color: BABY_BLUE }}>
            Digital Dollars (USDC)
          </p>
          <p className="mt-1 text-[11px]" style={{ color: "#c9c9d1" }}>
            Re7 World Chain ERC-4626 vault ·{" "}
            <span data-testid="save-usdc-rate" style={{ color: BABY_BLUE }}>
              {rateLabel(usdcApy)}
            </span>
            {" · "}
            <span data-testid="save-program-usdc-utc" className="font-mono text-[10px] text-slate-400 tabular-nums">
              {morphoUtcStamp}
            </span>
          </p>
          {/* V1-C: dark-blue outbound ↗ link (owner spec #172554/#60A5FA/#93C5FD)
              — pinned vault on the configured Chain-480 explorer, no third-party
              URL schemes. */}
          <a
            href={saveVaultExplorerUrl(PINNED_SAVE_VAULTS_480.USDC.id)}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="save-program-usdc-link"
            className="mt-1.5 inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold"
            style={{
              background: DARK_BLUE_FILL,
              border: `1px solid ${DARK_BLUE_BORDER}`,
              color: DARK_BLUE_TEXT,
            }}
          >
            View vault on Worldscan ↗
          </a>
        </div>
        <div
          data-testid="save-program-wld"
          className="rounded-xl p-3"
          style={{ border: `1px solid ${ORANGE}40`, background: "#141419" }}
        >
          <p className="text-xs font-bold" style={{ color: ORANGE }}>
            World (WLD)
          </p>
          <p className="mt-1 text-[11px]" style={{ color: "#c9c9d1" }}>
            World Chain ERC-4626 vault · Merkl rewards ·{" "}
            <span data-testid="save-wld-rate" style={{ color: ORANGE }}>
              {rateLabel(wldApy)}
            </span>
            {" · "}
            <span data-testid="save-program-wld-utc" className="font-mono text-[10px] text-slate-400 tabular-nums">
              {morphoUtcStamp}
            </span>
          </p>
          <a
            href={saveVaultExplorerUrl(PINNED_SAVE_VAULTS_480.WLD.id)}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="save-program-wld-link"
            className="mt-1.5 inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold"
            style={{
              background: DARK_BLUE_FILL,
              border: `1px solid ${DARK_BLUE_BORDER}`,
              color: DARK_BLUE_TEXT,
            }}
          >
            View vault on Worldscan ↗
          </a>
        </div>
      </div>

      {/* ===== Progressive Disclosure: Sovereign 1-Tap Cash Out & Sweep ===== */}
      <details data-testid="save-sovereign-sweep" className="tb-disclosure mt-4 p-3">
        <summary
          className="flex cursor-pointer list-none items-center justify-between gap-2 overflow-hidden whitespace-nowrap text-xs font-bold"
          style={{ color: "#F5F5F7" }}
        >
          <span className="min-w-0 truncate">Sovereign Exit · 1-Tap Cash Out (0 gate)</span>
        </summary>
        <div className="mt-3 space-y-2">
          <p className="text-[11px]" style={{ color: "#8a8a93" }}>
            Batches liquid Morpho exits, settled bill claims, ≥72h expired self-rescues, and Permit2 permission lockdown. Unconditional access: never gated by reputation score or identity checks.
          </p>
          {activeAddress && (
            <div data-testid="save-sweep-auto-bills" className="space-y-1.5">
              <p className="text-[11px] font-semibold" style={{ color: "#F5F5F7" }}>
                {autoBillsState === "loading"
                  ? "Loading your escrow bills…"
                  : autoBillsState === "error"
                    ? "Bill trail unavailable: add custom 0x below"
                    : autoBills.length > 0
                      ? `Your escrow bills (${autoBills.length}): claimable or ≥72h refundable`
                      : ""}
              </p>
              {autoBillsState === "ok" && autoBills.length === 0 && (
                <p
                  data-testid="save-sweep-auto-empty"
                  className="text-[11px]"
                  style={{ color: SLATE_TEXT }}
                >
                  0 unclaimed escrow bills
                </p>
              )}
              {autoBills.map((b) => (
                <label
                  key={b.bill_id}
                  className="flex min-w-0 flex-wrap items-center gap-2 overflow-hidden text-[11px]"
                  style={{ color: "#c9c9d1" }}
                >
                  <input
                    type="checkbox"
                    data-testid={`save-sweep-auto-bill-${b.bill_id.slice(0, 10)}`}
                    checked={selectedAutoBills[b.bill_id] ?? true}
                    onChange={(e) =>
                      setSelectedAutoBills((prev) => ({
                        ...prev,
                        [b.bill_id]: e.target.checked,
                      }))
                    }
                  />
                  <span className="font-mono text-[10px]" style={{ color: SLATE_TEXT }}>
                    Bill {b.bill_id.slice(0, 6)}…{b.bill_id.slice(-4)}
                  </span>
                  {b.status === "executed" ? (
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{ backgroundColor: "#10B981", color: "#0B0B0F" }}
                    >
                      Settled
                    </span>
                  ) : (
                    <span>{b.status}</span>
                  )}
                  {b.amount_units != null && (
                    <span style={{ color: ORANGE }}>
                      {billTokenLabel(b) === "USDC"
                        ? `$${fixedAmount(b.amount_units, billDecimals(b))}`
                        : fixedAmount(b.amount_units, billDecimals(b))}{" "}
                      {billTokenLabel(b)}
                    </span>
                  )}
                </label>
              ))}
            </div>
          )}
          <details
            data-testid="save-sweep-custom-bills"
            className="rounded-lg"
            style={{ border: `1px solid ${SLATE_BORDER}` }}
          >
            <summary
              className="cursor-pointer list-none px-2.5 py-1.5 text-[11px] font-semibold"
              style={{ color: BABY_BLUE }}
            >
              + Add custom 0x
            </summary>
            <div className="px-2.5 pb-2.5">
              <input
                data-testid="save-sweep-bills-input"
                value={sweepBillsInput}
                onChange={(e) => setSweepBillsInput(e.target.value)}
                placeholder="Optional bill addresses to include (0x..., 0x...)"
                aria-label="Bill addresses for sovereign sweep"
                className="min-h-[40px] w-full rounded-lg px-2.5 text-xs"
                style={{
                  border: "1px solid #26262e",
                  background: "#0B0B0F",
                  color: "#F5F5F7",
                }}
              />
            </div>
          </details>
          <label className="flex items-center gap-2 text-[11px]" style={{ color: "#c9c9d1" }}>
            <input
              type="checkbox"
              checked={sweepIncludeLegacy}
              onChange={(e) => setSweepIncludeLegacy(e.target.checked)}
            />
            Also reset legacy direct ERC-20 vault/Permit2 token allowances to 0
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="save-sweep-scan"
              disabled={sweepScanning}
              onClick={() => void handleSweepScan()}
              className="min-h-[44px] flex-1 rounded-xl px-3 text-xs font-bold disabled:opacity-50"
              style={{ border: `1px solid ${BABY_BLUE}`, color: BABY_BLUE }}
            >
              {sweepScanning ? "Scanning World Chain…" : "Scan Exit & Approvals"}
            </button>
            {sweepPlan && sweepPlan.directOps.length > 0 && (
              <button
                type="button"
                data-testid="save-sweep-execute"
                disabled={sweepExecuting}
                onClick={() => void handleSweepExecute()}
                className="min-h-[44px] flex-1 rounded-xl px-3 text-xs font-bold disabled:opacity-50"
                style={{ background: PINK, color: "#0B0B0F" }}
              >
                {sweepExecuting
                  ? "Signing Sweep…"
                  : `Execute Sweep (${sweepPlan.directOps.length} step${sweepPlan.directOps.length === 1 ? "" : "s"})`}
              </button>
            )}
          </div>
          {sweepPlan && (
            <div
              data-testid="save-sweep-results"
              className="space-y-1.5 rounded-lg p-2.5 text-[11px]"
              style={{
                border: "1px solid #26262e",
                background: "#0B0B0F",
                color: "#c9c9d1",
              }}
            >
              {sweepPlan.legs.map((leg) => (
                <div key={leg.id} className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold" style={{ color: "#F5F5F7" }}>
                      {leg.title}
                    </p>
                    <p style={{ color: "#8a8a93" }}>
                      {leg.summary}
                      {leg.remainingSec
                        ? ` (${formatMaturationCountdown(leg.remainingSec)})`
                        : ""}
                    </p>
                  </div>
                  <span
                    className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
                    style={{
                      background: "#141419",
                      color:
                        leg.status === "ready"
                          ? "#4ade80"
                          : leg.status === "queued" || leg.status === "maturing"
                            ? ORANGE
                            : "#8a8a93",
                    }}
                  >
                    {leg.status}
                  </span>
                </div>
              ))}
              {sweepPlan.legacyErc20Approvals.length > 0 && (
                <p style={{ color: ORANGE }}>
                  Legacy ERC-20 caps open:{" "}
                  {sweepPlan.legacyErc20Approvals
                    .map((a) => `${a.tokenSymbol}→${a.spenderLabel}`)
                    .join(", ")}
                  . {sweepPlan.legacyDistinctionNote}
                </p>
              )}
              <p className="font-mono text-[10px]" style={{ color: "#6a6a73" }}>
                Offline CLI: node scripts/tanda_sovereign_exit.mjs --wallet {sweepPlan.wallet}
              </p>
            </div>
          )}
          {sweepMsg && (
            <p role="status" className="text-[11px]" style={{ color: ORANGE }}>
              {sweepMsg}
            </p>
          )}
        </div>
      </details>

      {/* World ID human tier + Morpho acknowledgement + disclaimers */}
      <p data-testid="save-human-tier" className="mt-3 text-[11px]" style={{ color: "#8a8a93" }}>
        Open ERC-4626 vaults for all wallets · Merkl incentive rate for verified World ID humans on first 1,000 USDC/WLD · $TANDA PoC stewardship (never a paid boost).
      </p>
      <p data-testid="save-morpho-ack" className="mt-1 text-[11px]" style={{ color: "#8a8a93" }}>
        Powered by autonomous, non-custodial Morpho vaults on World Chain.
      </p>
      <p data-testid="save-disclaimers" className="mt-2 text-[10px]" style={{ color: "#6a6a73" }}>
        Vault reported rate, non custodial · your funds stay under your control; no rate is guaranteed.
      </p>

      {/* V1-C (t_9d121052): save-escrow-footer REMOVED per owner directive —
          it routed via the deleted useRouter lane and deep-linked /create with
          desk context unwired. The Sovereign Exit drawer above owns the
          escrow-rescue path (auto-populated checklist + custom 0x). */}
    </section>
  );
}