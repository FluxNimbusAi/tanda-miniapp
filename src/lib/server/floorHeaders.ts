// HBS_Pass3.12 (card t_9d121395, Harley OPS_Pass2.05 red legs): every return
// branch of /api/hbs-standing and /api/badge/[wallet] carries the verified
// floor header plus safety headers, so a relying party never has to guess the
// floor from a 400, 404, 429 or 502. Error branches publish floor 0.0 with an
// explicit "unavailable" basis; the founder wallet is pinned to 50.0 with the
// read only GENESIS_IDEATOR_OG role on every branch.

import { createHash, createHmac } from "node:crypto";

export const FOUNDER_EXCLUDED_ADDRESS = "0xb3d6c7745d84bcd845dbbc996994fe698dd171f8";
export const FOUNDER_FLOOR = "50.0";
export const FOUNDER_ROLE = "GENESIS_IDEATOR_OG";
export const FLOOR_HEADER = "X-TandaHBS-Verified-Floor";
export const FLOOR_BASIS_HEADER = "X-TandaHBS-Floor-Basis";
export const FLOOR_DIGEST_HEADER = "X-TandaHBS-Floor-Digest";
export const BAND_HEADER = "X-TandaHBS-Band";
export const ROLE_HEADER = "X-TandaHBS-Role";
export const DEGRADED_HEADER = "X-TandaHBS-Degraded";
export const QUARANTINED_HEADER = "X-TandaHBS-Quarantined";
export const EXPOSED_HEADERS = [
  FLOOR_HEADER,
  FLOOR_BASIS_HEADER,
  FLOOR_DIGEST_HEADER,
  BAND_HEADER,
  ROLE_HEADER,
  DEGRADED_HEADER,
  QUARANTINED_HEADER,
  "RateLimit-Policy",
  "RateLimit-Limit",
  "RateLimit-Remaining",
].join(", ");

const ADDR_RE = /^0x[a-fA-F0-9]{40}$/;

export interface FloorDigest {
  alg: "hmac-sha256" | "sha256";
  digest: string;
  fields: string;
}

/** Digest over address|floor|band|role. HMAC when the evidence pepper is set. */
export function floorDigest(address: string, floor: string, band: string, role: string): FloorDigest {
  const fields = "address|floor|band|role";
  const msg = `${address.toLowerCase()}|${floor}|${band}|${role}`;
  const pepper = process.env.TANDAHBS_EVIDENCE_PEPPER;
  if (pepper) {
    return { alg: "hmac-sha256", digest: createHmac("sha256", pepper).update(msg).digest("hex"), fields };
  }
  return { alg: "sha256", digest: createHash("sha256").update(msg).digest("hex"), fields };
}

export function isFounderExcluded(address: string | null | undefined): boolean {
  return String(address ?? "").toLowerCase() === FOUNDER_EXCLUDED_ADDRESS;
}

export interface FloorHeaderContext {
  address?: string | null;
  quota?: { limit?: number; remaining?: number; windowSec?: number } | null;
}

/**
 * Ensure the floor contract on any Response. Existing floor and band headers
 * set by the success branch win; missing ones are filled fail closed. The
 * founder pin is enforced unconditionally.
 */
export function applyFloorContract(res: Response, ctx: FloorHeaderContext = {}): Response {
  const h = res.headers;
  const addr = ctx.address && ADDR_RE.test(ctx.address) ? ctx.address.toLowerCase() : "";
  const founder = isFounderExcluded(addr);
  if (founder) {
    h.set(FLOOR_HEADER, FOUNDER_FLOOR);
    h.set(ROLE_HEADER, FOUNDER_ROLE);
    h.set(BAND_HEADER, "B1");
    h.set(QUARANTINED_HEADER, "false");
    if (!h.has(FLOOR_BASIS_HEADER)) h.set(FLOOR_BASIS_HEADER, "founder_neutral");
  } else if (!h.has(FLOOR_HEADER)) {
    h.set(FLOOR_HEADER, "0.0");
    h.set(FLOOR_BASIS_HEADER, "unavailable");
  }
  if (!h.has(FLOOR_BASIS_HEADER)) h.set(FLOOR_BASIS_HEADER, "verified");
  if (!h.has(BAND_HEADER)) h.set(BAND_HEADER, res.status >= 400 ? "unavailable" : "B1");
  if (!h.has(ROLE_HEADER)) h.set(ROLE_HEADER, "none");
  if (!h.has(DEGRADED_HEADER)) h.set(DEGRADED_HEADER, res.status >= 500 ? "true" : "false");
  if (!h.has(QUARANTINED_HEADER)) h.set(QUARANTINED_HEADER, "false");
  h.set("Access-Control-Expose-Headers", EXPOSED_HEADERS);
  if (addr) {
    const d = floorDigest(addr, h.get(FLOOR_HEADER) ?? "0.0", h.get(BAND_HEADER) ?? "", h.get(ROLE_HEADER) ?? "");
    h.set(FLOOR_DIGEST_HEADER, `${d.alg}=${d.digest}`);
  }
  h.set("X-Content-Type-Options", "nosniff");
  const ct = h.get("content-type") ?? "";
  if (ct.includes("application/json") || res.status >= 400) {
    h.set("Cache-Control", "no-store");
  } else if (!h.has("Cache-Control")) {
    h.set("Cache-Control", "no-store");
  }
  const isJson = ct.includes("application/json");
  if (isJson) {
    const vary = h.get("Vary");
    if (!vary) h.set("Vary", "Cookie");
    else if (!/\bcookie\b/i.test(vary)) h.set("Vary", `${vary}, Cookie`);
  }
  const q = ctx.quota;
  if (q && Number.isFinite(q.limit)) {
    const windowSec = q.windowSec ?? 86400;
    h.set("RateLimit-Policy", `${q.limit};w=${windowSec}`);
    h.set("RateLimit-Limit", String(q.limit));
    if (Number.isFinite(q.remaining)) h.set("RateLimit-Remaining", String(Math.max(0, q.remaining!)));
  }
  return res;
}
