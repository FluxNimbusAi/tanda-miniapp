// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { NextRequest } from "next/server";
import { fireEvent, render, screen } from "@testing-library/react";
import { SessionProvider } from "next-auth/react";
import { getAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { POST as verifyReceiptPost } from "@/app/api/verify-receipt/route";
import { GET as badgeIndexGet } from "@/app/api/badge/route";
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
});
