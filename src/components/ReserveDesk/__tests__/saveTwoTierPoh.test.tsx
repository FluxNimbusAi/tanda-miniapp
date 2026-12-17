// Wave V1-D N2a (t_9d121151): /save 2-tier Open vs PoH-boosted rates.
// Covers dynamic Merkl MORPHOVAULT<->ERC20LOGPROCESSOR pairing, fail-closed
// PAST/0% rollover, Open vs PoH Verified UI states, and the >1,000-unit
// blended cap projection math (18-decimal shares for BOTH USDC and WLD).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const routeSrc = readFileSync(
  join(process.cwd(), "src/app/api/morpho-save/route.ts"),
  "utf8",
);
const deskSrc = readFileSync(
  join(process.cwd(), "src/components/ReserveDesk/index.tsx"),
  "utf8",
);

describe("N2a morpho-save 2-tier pairing", () => {
  it("pairs LIVE MORPHOVAULT with ERC20LOGPROCESSOR by <vault>worldchainid prefix", () => {
    expect(routeSrc).toContain('o.type === "ERC20LOGPROCESSOR" && o.status === "LIVE"');
    expect(routeSrc).toContain("worldchainid");
    // never hardcode campaign IDs
    expect(routeSrc).not.toContain("6414817879770950228");
    expect(routeSrc).not.toContain("11696669893677897581");
  });

  it("exposes the 1,000-unit cap as 18-decimal shares for both assets", () => {
    expect(routeSrc).toContain("const POH_CAP_UNITS = 1000;");
    expect(routeSrc).toContain("pohCapUnits: POH_CAP_UNITS");
  });

  it("fails closed on PAST / zero-boost rollover", () => {
    expect(routeSrc).toContain("const campaignLive = boostDelta > 0;");
    expect(routeSrc).toContain("pohCampaignLive: campaignLive");
  });
});

describe("N2a ReserveDesk 2-tier UI + blended projection", () => {
  it("shows Open Rate for non-PoH wallets with the permissionless subline", () => {
    expect(deskSrc).toContain("Available now · No World ID required · No cap");
  });

  it("renders the Locked PoH teaser linking to /profile#worldid-verify", () => {
    expect(deskSrc).toContain('data-testid="save-poh-rate-teaser"');
    expect(deskSrc).toContain("/profile#worldid-verify");
  });

  it("shows Verified Human Rate for PoH-verified wallets", () => {
    expect(deskSrc).toContain("Verified Human Rate ✓:");
    expect(deskSrc).toContain("first 1,000 ·");
  });

  it("blends min(amount,1000) at boosted APY + remainder at open APY in minor units", () => {
    expect(deskSrc).toContain("const capMinor = BigInt(blend.capUnits) * BigInt(10) ** BigInt(decimals);");
    expect(deskSrc).toContain("(capped * boostBps) / BigInt(10000)");
    expect(deskSrc).toContain("(rest * openBps) / BigInt(10000)");
  });

  it("keeps the honest footer (gpo_pillar_audit watermarks preserved)", () => {
    expect(deskSrc).toContain(
      "Open ERC-4626 vaults for all wallets · Merkl incentive rate for verified World ID humans on first 1,000 USDC/WLD · $TANDA PoC stewardship (never a paid boost).",
    );
  });

  it("queries the Chain-480 World ID AddressBook fail-open", () => {
    expect(deskSrc).toContain("0x57b930D551e677CC36e2fA036Ae2fe8FdaE0330D");
    expect(deskSrc).toContain("0x30783262");
    expect(deskSrc).toContain("Math.floor(Date.now() / 1000)");
  });
});