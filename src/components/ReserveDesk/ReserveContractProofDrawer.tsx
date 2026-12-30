"use client";

import { PINNED_SAVE_VAULTS_480 } from "@/lib/morphoSaveWrite";
import { DetailSheet } from "@/components/v3/V3Primitives";

const MERKL_DISTRIBUTOR_480 = "0x3Ef3D8bA38EBe18DB133cEc108f4D14CE00Dd9Ae";

function shortAddr(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function ReserveContractProofDrawer({
  open,
  onClose,
  testId = "save-contract-proof-sheet",
  usdcRate = "7.36%",
  wldRate = "1.42%",
}: {
  open: boolean;
  onClose: () => void;
  testId?: string;
  usdcRate?: string;
  wldRate?: string;
}) {
  const usdcVault = PINNED_SAVE_VAULTS_480.USDC;
  const wldVault = PINNED_SAVE_VAULTS_480.WLD;

  return (
    <DetailSheet
      open={open}
      onClose={onClose}
      title="Reserve & Contract Proof"
      testId={testId}
    >
      <div className="space-y-4 text-[13px] leading-[19px]">
        <div className="v3-well space-y-2.5 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#FFFFFF]">ERC-4626 Non-Custodial Ownership</span>
            <span className="shrink-0 font-semibold text-[#10B981]">0% platform fee</span>
          </div>
          <p className="text-[12px] leading-[18px] text-[#94A3B8]">
            Direct interface to external Morpho Re7 smart contracts on World Chain 480. Deposits mint standard ERC-4626 vault shares directly to your wallet; variable rates fluctuate and carry third-party smart-contract protocol risk. Neither TandaBill nor FluxNimbusAi holds custody or imposes withdrawal lockups.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#38BDF8]">
            Verified Chain-480 Contracts
          </p>
          <ul className="divide-y divide-white/[0.06] rounded-xl bg-[#171E2C] px-3">
            <li className="flex items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <p className="font-semibold text-[#FFFFFF]">Morpho Re7 USDC Vault</p>
                <p className="font-mono text-[11px] text-[#94A3B8]">
                  {shortAddr(usdcVault.id)} · Variable {usdcRate}
                </p>
              </div>
              <a
                href={`https://worldscan.org/address/${usdcVault.id}#code`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid={`${testId}-usdc-worldscan`}
                className="shrink-0 font-semibold text-[#38BDF8] hover:underline"
              >
                Worldscan ↗
              </a>
            </li>
            <li className="flex items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <p className="font-semibold text-[#FFFFFF]">Morpho Re7 WLD Vault</p>
                <p className="font-mono text-[11px] text-[#94A3B8]">
                  {shortAddr(wldVault.id)} · Variable {wldRate}
                </p>
              </div>
              <a
                href={`https://worldscan.org/address/${wldVault.id}#code`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid={`${testId}-wld-worldscan`}
                className="shrink-0 font-semibold text-[#38BDF8] hover:underline"
              >
                Worldscan ↗
              </a>
            </li>
            <li className="flex items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <p className="font-semibold text-[#FFFFFF]">Merkl Reward Distributor</p>
                <p className="font-mono text-[11px] text-[#94A3B8]">
                  {shortAddr(MERKL_DISTRIBUTOR_480)} · Chain 480
                </p>
              </div>
              <a
                href={`https://worldscan.org/address/${MERKL_DISTRIBUTOR_480}#code`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid={`${testId}-merkl-worldscan`}
                className="shrink-0 font-semibold text-[#38BDF8] hover:underline"
              >
                Worldscan ↗
              </a>
            </li>
          </ul>
        </div>

        <p className="text-[12px] leading-[17px] text-[#94A3B8]">
          Rates are variable, reflect live Morpho Blue borrower demand and incentives, and are not guaranteed. You can verify or redeem directly on Morpho at any time.
        </p>

        <div className="grid grid-cols-2 gap-2">
          <a
            href={`https://app.morpho.org/world-chain/vault/${usdcVault.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="v3-btn-zima-tint inline-flex min-h-[44px] items-center justify-center rounded-xl text-[12px] font-semibold"
          >
            USDC on Morpho ↗
          </a>
          <a
            href={`https://app.morpho.org/world-chain/vault/${wldVault.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="v3-btn-zima-tint inline-flex min-h-[44px] items-center justify-center rounded-xl text-[12px] font-semibold"
          >
            WLD on Morpho ↗
          </a>
        </div>
      </div>
    </DetailSheet>
  );
}
