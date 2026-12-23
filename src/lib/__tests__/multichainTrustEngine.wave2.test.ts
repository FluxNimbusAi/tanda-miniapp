import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  SOVEREIGN_TRINITY_EXCLUDED_ADDRESSES,
  ingestEpochSmtNInfo,
  type EpochSmtManifest,
} from "../multichainTrustEngine";

function sha256Buf(buf: Buffer): Buffer {
  return createHash("sha256").update(buf).digest();
}

function u128Be(val: bigint): Buffer {
  const b = Buffer.alloc(16);
  const shift64 = BigInt(64);
  const mask64 = (BigInt(1) << shift64) - BigInt(1);
  b.writeBigUInt64BE(val >> shift64, 0);
  b.writeBigUInt64BE(val & mask64, 8);
  return b;
}

function buildSingleLeafManifest(nullifierHex: string, nInfo: number): EpochSmtManifest {
  const depth = 256;
  const nodeTag = "TSE-P1-N0";
  const leafTag = "TSE-P1-LF";
  const nTagBuf = Buffer.from(nodeTag, "utf8");
  const lTagBuf = Buffer.from(leafTag, "utf8");
  const epochId = BigInt(7);
  const p1 = BigInt("1000000000000000000");
  const p2 = BigInt("500000000000000000");
  const p3 = BigInt("250000000000000000");
  const rawN = Buffer.from(nullifierHex.slice(2), "hex");

  const empty: Buffer[] = [Buffer.alloc(32, 0)];
  for (let i = 0; i < depth; i += 1) {
    empty.push(sha256Buf(Buffer.concat([nTagBuf, empty[i], empty[i]])));
  }

  const epochBuf = Buffer.alloc(8);
  epochBuf.writeBigUInt64BE(epochId, 0);
  const leaf = sha256Buf(
    Buffer.concat([lTagBuf, epochBuf, rawN, u128Be(p1), u128Be(p2), u128Be(p3)]),
  );

  let run = leaf;
  const k = BigInt(nullifierHex);
  const oneBig = BigInt(1);
  for (let lv = 0; lv < depth; lv += 1) {
    const sib = empty[lv];
    const bit = (k >> BigInt(lv)) & oneBig;
    run = sha256Buf(
      Buffer.concat([nTagBuf, bit === oneBig ? sib : run, bit === oneBig ? run : sib]),
    );
  }

  return {
    smt: {
      depth,
      node_tag: nodeTag,
      leaf_tag: leafTag,
      epoch_root: `0x${run.toString("hex")}`,
    },
    stewards: [
      {
        nullifier_commitment: nullifierHex,
        epoch_id: epochId.toString(),
        pool1_wei: p1.toString(),
        pool2_wei: p2.toString(),
        pool3_wei: p3.toString(),
        leaf: `0x${leaf.toString("hex")}`,
        n_info: nInfo,
        siblings: [],
      },
    ],
  };
}

describe("Wave-2 SMT n_info parity (multichainTrustEngine)", () => {
  const sampleNullifier =
    "0x" + "ab".repeat(32);

  it("verifies a valid depth-256 SMT inclusion proof and returns n_info", () => {
    const manifest = buildSingleLeafManifest(sampleNullifier, 42);
    const res = ingestEpochSmtNInfo(manifest, sampleNullifier);
    expect(res).toEqual({ ok: true, n_info: 42, excluded: false });
  });

  it("fails closed when a sibling hash is tampered", () => {
    const manifest = buildSingleLeafManifest(sampleNullifier, 42);
    manifest.stewards![0].siblings = [
      { level: 0, hash: "0x" + "ff".repeat(32) },
    ];
    const res = ingestEpochSmtNInfo(manifest, sampleNullifier);
    expect(res.ok).toBe(false);
    expect(res.n_info).toBe(0);
    expect(res.excluded).toBe(false);
  });

  it("excludes all 7 Sovereign Trinity & archived canary addresses with n_info=0", () => {
    expect(SOVEREIGN_TRINITY_EXCLUDED_ADDRESSES).toHaveLength(7);
    const manifest = buildSingleLeafManifest(sampleNullifier, 99);
    for (const addr of SOVEREIGN_TRINITY_EXCLUDED_ADDRESSES) {
      const res = ingestEpochSmtNInfo(manifest, addr.toUpperCase().replace("0X", "0x"));
      expect(res).toEqual({ ok: true, n_info: 0, excluded: true });
    }
  });

  it("rejects malformed subjects and out-of-bounds u128 pools", () => {
    const manifest = buildSingleLeafManifest(sampleNullifier, 10);
    expect(ingestEpochSmtNInfo(manifest, "not-a-hex").ok).toBe(false);

    const overflow = buildSingleLeafManifest(sampleNullifier, 10);
    overflow.stewards![0].pool1_wei = (BigInt(1) << BigInt(128)).toString();
    const res = ingestEpochSmtNInfo(overflow, sampleNullifier);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("bounds");
  });
});
