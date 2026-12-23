// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { NextRequest } from "next/server";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SessionProvider } from "next-auth/react";
import { getAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { POST as verifyReceiptPost } from "@/app/api/verify-receipt/route";
import { GET as badgeIndexGet } from "@/app/api/badge/route";
import { GET as walletBehaviorGet } from "@/app/api/wallet-behavior/route";
import { PORTAL_APP_ID } from "@/lib/portalAnchors";
import { CONFIG } from "@/lib/config";
import { UnifiedAuthDock } from "@/components/UnifiedAuthDock";
import { OpenInWorldApp } from "@/components/OpenInWorldApp";
import { resetTrustLeaseNoncesForTests } from "@/lib/server/trustLeaseV2Verifier";
import { tabFor } from "@/components/Navigation";
import { resolveClientDocumentTitle } from "@/lib/routeTitleMatrix";
import { V3SplitComposer } from "@/components/CreateBillForm/V3SplitComposer";

const ROOT = path.resolve(__dirname, "../../..");
const TEST_PK = ("0x" + "1".repeat(64)) as `0x${string}`;
const FORGED_PK = ("0x" + "2".repeat(64)) as `0x${string}`;
const SUBJECT = getAddress("0xf76b2c6e180f3cc75e9c8514357b20d5b6fa6d5f");
const FOUNDER = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8" as const;
const NONCE_A = ("0x" + "a".repeat(64)) as `0x${string}`;
const NONCE_B = ("0x" + "b".repeat(64)) as `0x${string}`;
const CONTRACT_480 = "0x0000000000000000000000000000000000000480" as const;

const TG_DOMAIN = {
  name: "TrustAttestationV2",
  version: "4",
  chainId: 480,
  verifyingContract: CONTRACT_480,
} as const;

const TG_TYPES = {
  TrustAttestationV2: [
    { name: "subject", type: "address" },
    { name: "issuer", type: "address" },
    { name: "capacity", type: "uint256" },
    { name: "leaseStart", type: "uint40" },
    { name: "leaseExpiry", type: "uint40" },
    { name: "chainId", type: "uint256" },
    { name: "nonce", type: "bytes32" },
    { name: "status", type: "uint8" },
  ],
} as const;

describe("HBS_Pass3.12b cross-repo sync", function suite() {
  beforeEach(function setup() {
    resetTrustLeaseNoncesForTests();
    vi.restoreAllMocks();
  });

  afterEach(function cleanup() {
    resetTrustLeaseNoncesForTests();
    vi.unstubAllGlobals();
  });

  it("returns HTTP 401 auth-required with recoverable=true when attestation is missing", async function missingTest() {
    const req = new NextRequest("https://app.tandabill.world/api/verify-receipt", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await verifyReceiptPost(req);
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toContain("auth-required");
    expect(res.headers.get("X-TandaHBS-Veto-Code")).toBe("ERR_MISSING_ATTESTATION");
    expect(res.headers.get("X-TandaHBS-Degraded")).toBe("false");
    expect(res.headers.get("X-TandaHBS-Quarantined")).toBe("false");
    const json = (await res.json()) as {
      recoverable: boolean;
      task_state: string;
      decision: string;
    };
    expect(json.recoverable).toBe(true);
    expect(json.task_state).toBe("auth-required");
    expect(json.decision).toBe("AUTH_REQUIRED");
  });

  it("rejects forged, replayed, and 301s expired TrustAttestationV2 envelopes fail-closed", async function guardTest() {
    const issuerAcct = privateKeyToAccount(TEST_PK);
    const forgedAcct = privateKeyToAccount(FORGED_PK);
    const prevAllowed = process.env.TANDAHBS_ALLOWED_ATTESTERS;
    process.env.TANDAHBS_ALLOWED_ATTESTERS = issuerAcct.address;
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const expiredMsg = {
        subject: SUBJECT,
        issuer: issuerAcct.address,
        capacity: BigInt(50),
        leaseStart: nowSec-10,
        leaseExpiry: nowSec + 291,
        chainId: BigInt(480),
        nonce: NONCE_A,
        status: 0,
      };
      const expiredSig = await issuerAcct.signTypedData({
        domain: TG_DOMAIN,
        types: TG_TYPES,
        primaryType: "TrustAttestationV2",
        message: expiredMsg,
      });
      const res301 = await verifyReceiptPost(
        new NextRequest("https://app.tandabill.world/api/verify-receipt", {
          method: "POST",
          body: JSON.stringify({
            domain: TG_DOMAIN,
            signature: expiredSig,
            attestation: {
              subject: expiredMsg.subject,
              issuer: expiredMsg.issuer,
              capacity: "50",
              leaseStart: expiredMsg.leaseStart,
              leaseExpiry: expiredMsg.leaseExpiry,
              chainId: 480,
              nonce: expiredMsg.nonce,
              status: 0,
            },
          }),
        }),
      );
      expect(res301.status).toBe(403);
      expect(((await res301.json()) as { reasonCode: string }).reasonCode).toBe("ERR_LEASE_TTL_EXCEEDED");

      const forgedMsg = {
        subject: SUBJECT,
        issuer: issuerAcct.address,
        capacity: BigInt(50),
        leaseStart: nowSec-5,
        leaseExpiry: nowSec + 120,
        chainId: BigInt(480),
        nonce: NONCE_B,
        status: 2,
      };
      const forgedSig = await forgedAcct.signTypedData({
        domain: TG_DOMAIN,
        types: TG_TYPES,
        primaryType: "TrustAttestationV2",
        message: forgedMsg,
      });
      const resForged = await verifyReceiptPost(
        new NextRequest("https://app.tandabill.world/api/verify-receipt", {
          method: "POST",
          body: JSON.stringify({
            domain: TG_DOMAIN,
            signature: forgedSig,
            attestation: {
              subject: forgedMsg.subject,
              issuer: forgedMsg.issuer,
              capacity: "50",
              leaseStart: forgedMsg.leaseStart,
              leaseExpiry: forgedMsg.leaseExpiry,
              chainId: 480,
              nonce: forgedMsg.nonce,
              status: 2,
            },
          }),
        }),
      );
      expect(resForged.status).toBe(403);
      expect(resForged.headers.get("X-TandaHBS-Veto-Code")).toBe("ERR_ATTESTER_NOT_ALLOWED");
      expect(((await resForged.json()) as { reasonCode: string }).reasonCode).toBe("ERR_ATTESTER_NOT_ALLOWED");

      const okMsg = { ...forgedMsg, status: 0 };
      const okSig = await issuerAcct.signTypedData({
        domain: TG_DOMAIN,
        types: TG_TYPES,
        primaryType: "TrustAttestationV2",
        message: okMsg,
      });
      const okPayload = JSON.stringify({
        domain: TG_DOMAIN,
        signature: okSig,
        attestation: {
          subject: okMsg.subject,
          issuer: okMsg.issuer,
          capacity: "50",
          leaseStart: okMsg.leaseStart,
          leaseExpiry: okMsg.leaseExpiry,
          chainId: 480,
          nonce: okMsg.nonce,
          status: 0,
        },
      });
      const resOk = await verifyReceiptPost(
        new NextRequest("https://app.tandabill.world/api/verify-receipt", { method: "POST", body: okPayload }),
      );
      expect(resOk.status).toBe(200);
      expect(resOk.headers.get("X-TandaHBS-Veto-Code")).toBeNull();
      const resReplay = await verifyReceiptPost(
        new NextRequest("https://app.tandabill.world/api/verify-receipt", { method: "POST", body: okPayload }),
      );
      expect(resReplay.status).toBe(409);
      expect(((await resReplay.json()) as { reasonCode: string }).reasonCode).toBe("ERR_NONCE_ALREADY_SPENT");
    } finally {
      if (prevAllowed === undefined) delete process.env.TANDAHBS_ALLOWED_ATTESTERS;
      else process.env.TANDAHBS_ALLOWED_ATTESTERS = prevAllowed;
    }
  });

  it("exposes bare /api/badge?wallet= preserving founder neutrality 50.0 B1", async function badgeTest() {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const res = await badgeIndexGet(
      new NextRequest(`https://app.tandabill.world/api/badge?wallet=${FOUNDER}`),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("X-TandaHBS-Verified-Floor")).toBe("50.0");
    expect(res.headers.get("X-TandaHBS-Band")).toBe("B1");
    expect(res.headers.get("X-TandaHBS-Role")).toBe("GENESIS_IDEATOR_OG");
    expect(res.headers.get("X-TandaHBS-Quarantined")).toBe("false");
  });

  it("serves agent.json and agent-card.json at v1.1.0 with all 8 MCP tools", function cardTest() {
    for (const rel of ["public/.well-known/agent.json", "public/.well-known/agent-card.json"]) {
      const card = JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8")) as {
        version: string;
        skills: Array<{ id: string }>;
      };
      expect(card.version).toBe("1.1.0");
      expect(card.skills.length).toBeGreaterThanOrEqual(8);
      expect(card.skills.some(function hasCodeIsCode(s) { return s.id === "tandabill_code_is_code_facts"; })).toBe(true);
    }
  });

  it("routes /new cleanly to create tab and renders cold Open Table QR preview", function newRouteTest() {
    expect(tabFor("/new")).toBe("new");
    expect(resolveClientDocumentTitle("/new")).toContain("Multi-Sig Split");
    render(
      <SessionProvider session={null}>
        <V3SplitComposer basePath="/new" initialTableMode="usernames" initialOpenTableSeats={3} />
      </SessionProvider>,
    );
    const toggle = screen.getByTestId("create-open-table-toggle");
    fireEvent.click(toggle);
    expect(screen.getByTestId("create-open-table-qr")).toBeTruthy();
    expect(screen.getByTestId("create-open-table-connect-badge").textContent).toContain("Connect to Publish");
  });

  it("unifies App ID SSOT to app_e691f66620f3537878f639160a0e31f7 across code, ssot.json, and agent cards", function appIdSsotTest() {
    const CANON = "app_e691f66620f3537878f639160a0e31f7";
    expect(PORTAL_APP_ID).toBe(CANON);
    expect(CONFIG.miniApp.appId).toBe(CANON);
    const ssot = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/ssot.json"), "utf8")) as { miniapp_id: string };
    expect(ssot.miniapp_id).toBe(CANON);
    for (const rel of ["public/.well-known/agent.json", "public/.well-known/agent-card.json"]) {
      const card = JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8")) as {
        governance: { world_miniapp_id: string };
        capabilities: { extensions: Array<{ uri: string }> };
      };
      expect(card.governance.world_miniapp_id).toBe(CANON);
      expect(card.capabilities.extensions[0].uri).toBe("https://app.tandabill.world/.well-known/tandahbs-poc-v1.json");
    }
    const specRaw = fs.readFileSync(path.join(ROOT, "public/.well-known/tandahbs-poc-v1.json"), "utf8");
    expect(/[\u2014\u2013]/.test(specRaw)).toBe(false);
    const spec = JSON.parse(specRaw) as {
      schema: string;
      world_miniapp_id: string;
      standingEndpoint?: string;
      issuer_keys_uri?: string;
    };
    expect(spec.schema).toBe("tandahbs-poc/v1");
    expect(spec.world_miniapp_id).toBe(CANON);
    expect(spec.standingEndpoint).toBe("https://app.tandabill.world/api/hbs-standing");
    expect(spec.issuer_keys_uri).toBe("https://app.tandabill.world/.well-known/tandahbs-issuer-keys.json");

    const rootPocRaw = fs.readFileSync(path.join(ROOT, "public/tandahbs-poc-v1.json"), "utf8");
    expect(rootPocRaw).toBe(specRaw);

    const issuerKeysRaw = fs.readFileSync(path.join(ROOT, "public/.well-known/tandahbs-issuer-keys.json"), "utf8");
    expect(/[\u2014\u2013]/.test(issuerKeysRaw)).toBe(false);
    const rootIssuerKeysRaw = fs.readFileSync(path.join(ROOT, "public/tandahbs-issuer-keys.json"), "utf8");
    expect(rootIssuerKeysRaw).toBe(issuerKeysRaw);
    const issuerKeys = JSON.parse(issuerKeysRaw) as {
      activeIssuer: string;
      standbyIssuer: string;
      epoch1Attester?: string;
      issuers: Record<string, string>;
    };
    expect(issuerKeys.activeIssuer).toBe("0x4edC9dd38117702303fB78Ab0Db8118b28cCfcD1");
    expect(issuerKeys.standbyIssuer).toBe("0x3339c511143da4c1654d6a5210A1BBACFa10e1f3");
    expect(issuerKeys.epoch1Attester).toBe("0x9a59fD7274084429fA11EA5575C509a7682062B3");
    expect(issuerKeys.issuers[issuerKeys.activeIssuer]).toBe("ACTIVE");
    expect(issuerKeys.issuers[issuerKeys.standbyIssuer]).toBe("STANDBY");
    expect(issuerKeys.issuers["0x9a59fD7274084429fA11EA5575C509a7682062B3"]).toBe("ACTIVE");

    const globalsCss = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
    expect(globalsCss).toContain('body > div[hidden][id^="S:"]:has([data-testid="home-instruments-card"])');
  });

  it("emits numeric X-TandaHBS-Verified-Floor via floorHeaders.ts on /api/wallet-behavior", async function walletBehaviorHeaderTest() {
    const rFounder = await walletBehaviorGet(
      new NextRequest(`https://app.tandabill.world/api/wallet-behavior?address=${FOUNDER}`),
    );
    expect(rFounder.headers.get("X-TandaHBS-Verified-Floor")).toBe("50.0");
    expect(rFounder.headers.get("X-TandaHBS-Role")).toBe("GENESIS_IDEATOR_OG");
    expect(rFounder.headers.get("X-TandaHBS-Band")).toBe("B1");

    const rBad = await walletBehaviorGet(
      new NextRequest("https://app.tandabill.world/api/wallet-behavior?address=0xYourWallet"),
    );
    expect(rBad.headers.get("X-TandaHBS-Verified-Floor")).toBe("0.0");
    expect(rBad.headers.get("X-TandaHBS-Floor-Basis")).toBe("unavailable");
  });

  it("opens local PhoneLaunchQrDialog on both desktop and mobile in UnifiedAuthDock and OpenInWorldApp", function authDockQrTest() {
    cleanup();
    const originalUa = navigator.userAgent;
    try {
      for (const ua of [
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0",
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile",
      ]) {
        Object.defineProperty(navigator, "userAgent", { value: ua, configurable: true });
        const { unmount } = render(
          <SessionProvider session={null}>
            <UnifiedAuthDock variant="inline" redirectPath="/" compact />
            <OpenInWorldApp path="/profile" testId="profile-open-in-wa" variant="quiet" className="" />
          </SessionProvider>,
        );
        let preventedDock = false;
        act(function triggerDockClick() {
          const dockClick = new MouseEvent("click", { bubbles: true, cancelable: true });
          preventedDock = !screen.getByTestId("auth-dock-phone").dispatchEvent(dockClick);
        });
        expect(preventedDock).toBe(true);
        expect(screen.getByTestId("phone-launch-qr-dialog").hasAttribute("open")).toBe(true);
        fireEvent.click(screen.getByTestId("phone-qr-close"));

        let preventedWa = false;
        act(function triggerWaClick() {
          const waClick = new MouseEvent("click", { bubbles: true, cancelable: true });
          preventedWa = !screen.getByTestId("profile-open-in-wa").dispatchEvent(waClick);
        });
        expect(preventedWa).toBe(true);
        expect(screen.getByTestId("phone-launch-qr-dialog").hasAttribute("open")).toBe(true);
        fireEvent.click(screen.getByTestId("phone-qr-close"));
        unmount();
      }
    } finally {
      Object.defineProperty(navigator, "userAgent", { value: originalUa, configurable: true });
    }
  });
});
