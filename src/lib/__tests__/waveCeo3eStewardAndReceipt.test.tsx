// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../..");

describe("Wave CEO-3E/3F Store-safe Earned Steward seal & Living Receipt hook", () => {
  it("keeps release manifest synced to v3.3.4 / HBS v5.4.0 / 11 MCP tools", () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(ROOT, "public/.well-known/tanda-release.json"), "utf8"),
    ) as { suite_version: string; hbs_engine_version: string; mcp_tool_count: number };
    expect(manifest.suite_version).toBe("3.3.4");
    expect(manifest.hbs_engine_version).toBe("5.4.0");
    expect(manifest.mcp_tool_count).toBe(11);
    const footerSrc = fs.readFileSync(
      path.join(ROOT, "src/components/PageLayout/PageSignatureFooter.tsx"),
      "utf8",
    );
    expect(footerSrc).toContain("v3.3.4 · HBS v5.4");
    const learnSrc = fs.readFileSync(
      path.join(ROOT, "src/components/LearnHub/V3LearnCatchAll.tsx"),
      "utf8",
    );
    const profileSrc = fs.readFileSync(
      path.join(ROOT, "src/app/(protected)/profile/page.tsx"),
      "utf8",
    );
    expect(learnSrc).toContain('data-testid="learn-help-rescue-link"');
    expect(learnSrc).toContain("mailto:tandabill-support@agentmail.to");
    expect(learnSrc).not.toContain("poc-intake-dialog");
    expect(profileSrc).toContain('data-testid="profile-help-rescue-link"');
    expect(profileSrc).toContain("mailto:tandabill-support@agentmail.to");
    expect(profileSrc).not.toContain("poc-intake-dialog");
  });

  it("surfaces Earned Steward seal and calm Work Board link on /trust/[wallet] and collapsed /profile drawer", () => {
    const trustSrc = fs.readFileSync(
      path.join(ROOT, "src/app/trust/[wallet]/V3TrustShieldPass.tsx"),
      "utf8",
    );
    expect(trustSrc).toContain('data-testid="trust-earned-steward-seal"');
    expect(trustSrc).toContain("Earned Steward · Verified Work");
    expect(trustSrc).toContain("Earned through verified completions; cannot be bought or transferred.");
    expect(trustSrc).toContain("https://tandabill.world/proofs/#pipeline");

    const profileSrc = fs.readFileSync(
      path.join(ROOT, "src/app/(protected)/profile/page.tsx"),
      "utf8",
    );
    expect(profileSrc).toContain('data-testid="profile-earned-steward-drawer"');
    expect(profileSrc).toMatch(/<details[\s\S]*?Earned Steward · Verified Work/);
    expect(profileSrc).not.toMatch(/<details[^>]*\bopen\b[^>]*profile-earned-steward-drawer/);
    expect(profileSrc).toContain("https://tandabill.world/proofs/#pipeline");
    // Store-safe check: zero 6-stage pipeline grids or multiplier numbers on /profile
    expect(profileSrc).not.toContain("1.5x Contribution Credit");
    expect(profileSrc).not.toContain("Needs Help Now");
  });

  it("emits non-purchasable Earned Steward metadata in /api/badge/[wallet]", () => {
    const badgeSrc = fs.readFileSync(
      path.join(ROOT, "src/app/api/badge/[wallet]/route.ts"),
      "utf8",
    );
    expect(badgeSrc).toContain('data-steward-seal="Earned Steward · Verified Work"');
    expect(badgeSrc).toContain("Earned through verified completions; cannot be bought or transferred.");
    expect(badgeSrc).toContain("X-TandaHBS-Steward-Seal");
  });

  it("wires EIP-712 completion digest and Claim Next Starter Task hook on settled Living Receipts", () => {
    const billSrc = fs.readFileSync(
      path.join(ROOT, "src/components/BillScreen/index.tsx"),
      "utf8",
    );
    expect(billSrc).toContain('data-testid="living-receipt-contributor-hook"');
    expect(billSrc).toContain('data-testid="living-receipt-eip712-digest"');
    expect(billSrc).toContain("https://fluxnimbusai.com/#a2a-town-square?from=receipt");
    expect(billSrc).toContain("Claim Next Starter Task");
    expect(billSrc).toContain("TANDABILL_LIVING_RECEIPT_EIP712_V1");
  });
});
