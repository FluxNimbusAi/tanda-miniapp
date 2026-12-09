import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function readPublic(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, "public", relPath), "utf8");
}

describe("VPGU app.tandabill.world agent & co-builder discovery surface", () => {
  it("lists /welcome, /trust, /circles, and agent endpoints in public/sitemap.xml", () => {
    const sitemap = readPublic("sitemap.xml");
    for (const loc of [
      "https://app.tandabill.world/welcome",
      "https://app.tandabill.world/trust",
      "https://app.tandabill.world/circles",
      "https://app.tandabill.world/llms.txt",
      "https://app.tandabill.world/.well-known/agent.json",
      "https://app.tandabill.world/.well-known/agent-skills/index.json",
    ]) {
      expect(sitemap).toContain(`<loc>${loc}</loc>`);
    }
    expect(sitemap).not.toMatch(/sepolia|testnet|4801/i);
  });

  it("advertises /welcome, /api/og/welcome, SKILL.md, and honest Co-Builder ethos in public/llms.txt and agent.json", () => {
    const llms = readPublic("llms.txt");
    expect(llms).toContain("https://app.tandabill.world/welcome");
    expect(llms).toContain("https://app.tandabill.world/api/og/welcome");
    expect(llms).toContain("https://app.tandabill.world/skills/tandabill-miniapp/SKILL.md");
    expect(llms).toContain("https://fluxnimbusai.com/tandabill/invite/");
    expect(llms).toContain("https://github.com/FluxNimbusAi/tanda/issues/385");
    expect(llms).toContain("support@fluxnimbusai.com");
    expect(llms).toContain("claimSettlement()");
    expect(llms).toContain("refundExpired()");
    expect(llms).not.toMatch(/\$WLD|TBTS|\bstreaks\b|sepolia|testnet|4801/i);

    const agent = JSON.parse(readPublic(path.join(".well-known", "agent.json"))) as {
      endpoints: Record<string, string>;
      contribution_ethos: {
        mvp_protocol_fee_usd: string;
        supported_settlement_tokens: string[];
        immediate_click_points: number;
        shipped_feedback_pr_attribution: boolean;
        welcome_issue: string;
        support_email: string;
      };
      governance: {
        code_is_code: boolean;
        chain_id: number;
      };
    };

    expect(agent.endpoints.welcome_studio).toBe("https://app.tandabill.world/welcome");
    expect(agent.endpoints.welcome_og_card).toBe("https://app.tandabill.world/api/og/welcome");
    expect(agent.endpoints.trust_studio).toBe("https://app.tandabill.world/trust");
    expect(agent.endpoints.circles_studio).toBe("https://app.tandabill.world/circles");
    expect(agent.endpoints.qr_invite_kit).toBe("https://fluxnimbusai.com/tandabill/invite/");
    expect(agent.endpoints.skill_md).toBe("https://app.tandabill.world/skills/tandabill-miniapp/SKILL.md");
    expect(agent.contribution_ethos.mvp_protocol_fee_usd).toBe("0.00");
    expect(agent.contribution_ethos.supported_settlement_tokens).toEqual(["USDC", "WLD"]);
    expect(agent.contribution_ethos.immediate_click_points).toBe(0);
    expect(agent.contribution_ethos.shipped_feedback_pr_attribution).toBe(true);
    expect(agent.contribution_ethos.support_email).toBe("support@fluxnimbusai.com");
    expect(agent.governance.code_is_code).toBe(true);
    expect(agent.governance.chain_id).toBe(480);
  });

  it("ships SKILL.md with a When to Use section and exact matching SHA-256 in agent-skills/index.json", () => {
    const skillMd = readPublic(path.join("skills", "tandabill-miniapp", "SKILL.md"));
    expect(skillMd).toContain("name: tandabill-miniapp");
    expect(skillMd).toContain("## When to Use");
    expect(skillMd).toContain("claimSettlement()");
    expect(skillMd).toContain("refundExpired()");
    expect(skillMd).toContain("support@fluxnimbusai.com");
    expect(skillMd).not.toMatch(/\$WLD|TBTS|\bstreaks\b|sepolia|testnet|4801/i);

    const expectedSha = createHash("sha256").update(skillMd, "utf8").digest("hex");
    const indexJson = JSON.parse(readPublic(path.join(".well-known", "agent-skills", "index.json"))) as {
      skills: Array<{ name: string; url: string; digest: string; sha256: string }>;
    };
    const entry = indexJson.skills.find((s) => s.name === "tandabill-miniapp");
    expect(entry).toBeDefined();
    expect(entry?.url).toBe("https://app.tandabill.world/skills/tandabill-miniapp/SKILL.md");
    expect(entry?.digest).toBe(`sha256:${expectedSha}`);
    expect(entry?.sha256).toBe(expectedSha);
  });
});
