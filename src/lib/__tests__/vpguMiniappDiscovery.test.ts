import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function readPublic(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, "public", relPath), "utf8");
}

describe("VPGU app.tandabill.world agent & co-builder discovery surface", () => {
  it("lists /learn, /save, /profile, /agents.md, /circles, and agent endpoints in public/sitemap.xml", () => {
    const sitemap = readPublic("sitemap.xml");
    for (const loc of [
      "https://app.tandabill.world/learn",
      "https://app.tandabill.world/save",
      "https://app.tandabill.world/profile",
      "https://app.tandabill.world/agents.md",
      "https://app.tandabill.world/circles",
      "https://app.tandabill.world/llms.txt",
      "https://app.tandabill.world/.well-known/agent.json",
      "https://app.tandabill.world/.well-known/agent-skills/index.json",
    ]) {
      expect(sitemap).toContain(`<loc>${loc}</loc>`);
    }
    for (const removed308 of [
      "https://app.tandabill.world/try",
      "https://app.tandabill.world/trust",
      "https://app.tandabill.world/proofs",
      "https://app.tandabill.world/guide",
    ]) {
      expect(sitemap).not.toContain(`<loc>${removed308}</loc>`);
    }
    expect(sitemap).not.toMatch(/sepolia|testnet|4801/i);
  });

  it("advertises /try, /api/og/welcome, SKILL.md, and honest Co-Builder ethos in public/llms.txt and agent.json", () => {
    const llms = readPublic("llms.txt");
    expect(llms).toContain("https://app.tandabill.world/learn");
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

    expect(agent.endpoints.welcome_studio).toBe("https://app.tandabill.world/learn");
    expect(agent.endpoints.demo_quest).toBe("https://app.tandabill.world/learn?invited=1");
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
    // CRLF-safe: normalize line endings before hashing (Windows autocrlf checkouts land CRLF bytes)
    const skillMd = readPublic(path.join("skills", "tandabill-miniapp", "SKILL.md")).replace(/\r\n/g, "\n");
    expect(skillMd).toContain("name: tandabill-miniapp");
    expect(skillMd).toContain("## When to Use");
    expect(skillMd).toContain("https://app.tandabill.world/learn");
    expect(skillMd).not.toContain("https://app.tandabill.world/try");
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
    expect(readPublic(path.join(".well-known", "agent-skills", "index.json"))).toContain("When to use:");
  });

  it("ships valid OpenAPI 3.1.0 spec with typed ErrorResponse schemas and wires layout.tsx JSON-LD + canonical", () => {
    const openapi = JSON.parse(readPublic("openapi.json")) as {
      openapi: string;
      paths: Record<string, unknown>;
      components: { schemas: { ErrorResponse?: unknown } };
    };
    expect(openapi.openapi).toBe("3.1.0");
    expect(openapi.paths["/api/hbs-standing"]).toBeDefined();
    expect(openapi.paths["/api/ce-kaizen"]).toBeDefined();
    expect(openapi.paths["/api/og/welcome"]).toBeDefined();
    expect(openapi.components.schemas.ErrorResponse).toBeDefined();
    expect(JSON.stringify(openapi)).not.toMatch(/sepolia|testnet|4801/i);

    const layoutSrc = fs.readFileSync(path.join(ROOT, "src", "app", "layout.tsx"), "utf8");
    expect(layoutSrc).toContain("alternates: { canonical: 'https://app.tandabill.world/' }");
    expect(layoutSrc).toContain('type="application/ld+json"');
    expect(layoutSrc).toContain("WebApplication");
    expect(layoutSrc).toContain("Organization");
    expect(layoutSrc).toContain('rel="service-desc" href="/openapi.json"');
  });

  it("negotiates Markdown 200 on known routes, Markdown 404 on unknown routes, and preserves Vary: Accept on HTML", async () => {
    const { middleware, prefersMarkdown, config } = await import("@/middleware");
    const { NextRequest } = await import("next/server");

    expect(prefersMarkdown("text/markdown")).toBe(true);
    expect(prefersMarkdown("text/html,application/xhtml+xml;q=0.9")).toBe(false);
    expect(prefersMarkdown("text/markdown;q=0.5, text/html;q=0.9")).toBe(false);

    const mdHome = middleware(new NextRequest("https://app.tandabill.world/", { headers: { accept: "text/markdown" } }));
    expect(mdHome.status).toBe(200);
    expect(mdHome.headers.get("content-type")).toContain("text/markdown");
    expect(mdHome.headers.get("vary")).toContain("Accept");
    expect(await mdHome.text()).toContain("https://app.tandabill.world/learn");

    const mdTry = middleware(
      new NextRequest("https://app.tandabill.world/try", { headers: { accept: "text/markdown" } }),
    );
    expect(mdTry.status).toBe(200);
    expect(await mdTry.text()).toContain("Learn TandaBill");

    const md404 = middleware(
      new NextRequest("https://app.tandabill.world/__nonexistent-probe", { headers: { accept: "text/markdown" } }),
    );
    expect(md404.status).toBe(404);
    expect(md404.headers.get("content-type")).toContain("text/markdown");
    expect(await md404.text()).toContain("https://app.tandabill.world/llms.txt");

    const htmlReq = middleware(
      new NextRequest("https://app.tandabill.world/welcome", { headers: { accept: "text/html" } }),
    );
    expect(htmlReq.headers.get("vary")).toContain("Accept");

    // U1: agents.md excluded from the middleware matcher so the static file serves un-gated
    expect(String(config.matcher[0])).toContain("agents\\.md");
    const matcherRe = new RegExp(`^${String(config.matcher[0])}$`);
    expect(matcherRe.test("/agents.md")).toBe(false);
    expect(matcherRe.test("/api/monitoring")).toBe(false);
    expect(matcherRe.test("/learn")).toBe(true);
  });
});
