import { expect, test } from "vitest";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(process.cwd(), "scripts/onchain_walker.py");
const D1_ADDR = "0xfc584eb1e11f32bd9794ff5cac67486d6e33e7fe";
const CREATOR = "0x2cf606f6ca5a5159816ac3c55eed64c672e54a1b";
const USDC_480 = "0x79a02482a880bce3f13e09da970dc34db4cd24d1";
const T_EXPIRED_RESCUE =
  "0x621cdceccffee978fe44dfcc547d1c06ea911d6eee5281e57d64e3edf40f263b";
const RESCUE_TX =
  "0xa5f918d23deebea5173f13f651bb73b5f41eac0461a5760ed28a00e672c3d0fc";

function runPython(
  script: string,
  env: NodeJS.ProcessEnv,
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", [script], { env });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += String(d);
    });
    child.stderr.on("data", (d) => {
      stderr += String(d);
    });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

test("onchain_walker folds ExpiredRescueCompleted (D1 refundExpired) into status='refunded' without phantom settlements", async () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "tanda-walker-d1-"));
  const snapPath = path.join(tmp, "bill_snapshot.json");

  writeFileSync(
    snapPath,
    JSON.stringify({
      schema: "tanda-bill-snapshot/v1",
      chain_id: 480,
      as_of_block: 38666600,
      generated_at: "2026-12-07T18:00:00Z",
      factory: "0x0eb13774afc2583bb75126a8f7edbd53b9eb3691",
      bills: [
        {
          bill_address: D1_ADDR,
          creator: CREATOR,
          status: "open",
          user_op_hash: null,
          tx_hash: "0x" + "11".repeat(32),
          token: USDC_480,
          seat_count: 2,
          created_at: null,
          legs: [{ who: CREATOR, what: "created", amount_units: null }],
          settled_at: null,
          settlement_id: null,
        },
      ],
      settlements: [],
      seat_grants: [],
    }),
    "utf8",
  );

  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      const rpc = JSON.parse(body) as {
        id: number;
        method: string;
        params: Array<{ topics?: unknown[][] }>;
      };
      let result: unknown = [];
      if (rpc.method === "eth_blockNumber") {
        result = "0x" + (38666700).toString(16); // > HEAD_FLOOR (38_400_000)
      } else if (rpc.method === "eth_chainId") {
        result = "0x1e0"; // 480
      } else if (rpc.method === "eth_getLogs") {
        const t0 = rpc.params[0]?.topics?.[0];
        if (Array.isArray(t0)) {
          expect(t0).toContain(T_EXPIRED_RESCUE);
          result = [
            {
              address: D1_ADDR,
              blockNumber: "0x24e01b8",
              transactionHash: RESCUE_TX,
              logIndex: "0x2",
              topics: [
                T_EXPIRED_RESCUE,
                "0x0000000000000000000000002cf606f6ca5a5159816ac3c55eed64c672e54a1b",
              ],
              data: "0x00000000000000000000000000000000000000000000000000000000000186a0",
            },
          ];
        } else {
          result = [];
        }
      } else if (rpc.method === "eth_call") {
        result = "0x" + "0".repeat(64);
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  expect(addr && typeof addr === "object").toBe(true);
  if (!addr || typeof addr !== "object") throw new Error("server addr missing");

  try {
    const run = await runPython(SCRIPT, {
      ...process.env,
      TANDA_CHAIN_ID: "480",
      TANDA_RPC: `http://127.0.0.1:${addr.port}`,
      TANDA_SNAPSHOT: snapPath,
    });
    expect(run.status, `walker failed: ${run.stderr}\n${run.stdout}`).toBe(0);
    const out = JSON.parse(readFileSync(snapPath, "utf8")) as {
      bills: Array<{ bill_address: string; status: string }>;
      settlements: unknown[];
    };
    const d1 = out.bills.find((b) => b.bill_address.toLowerCase() === D1_ADDR);
    expect(d1).toBeDefined();
    expect(d1?.status).toBe("refunded");
    expect(out.settlements).toHaveLength(0);
  } finally {
    server.close();
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("onchain_walker marks expired $0.00 unfunded router=0x0 clones as 'expired_unfunded'", async () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "tanda-walker-unfunded-"));
  const snapPath = path.join(tmp, "bill_snapshot.json");
  const UNFUNDED_BILL = "0x5dbda2c3270377fa6b2552c8d09a51dcc67112ca";

  writeFileSync(
    snapPath,
    JSON.stringify({
      schema: "tanda-bill-snapshot/v1",
      chain_id: 480,
      as_of_block: 38666600,
      generated_at: "2026-12-08T00:00:00Z",
      factory: "0x0eb13774afc2583bb75126a8f7edbd53b9eb3691",
      bills: [
        {
          bill_address: UNFUNDED_BILL,
          creator: CREATOR,
          status: "open",
          user_op_hash: null,
          tx_hash: "0x" + "22".repeat(32),
          token: USDC_480,
          seat_count: 2,
          created_at: null,
          legs: [{ who: CREATOR, what: "created", amount_units: null }],
          settled_at: null,
          settlement_id: null,
        },
      ],
      settlements: [],
      seat_grants: [],
    }),
    "utf8",
  );

  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      const rpc = JSON.parse(body) as {
        id: number;
        method: string;
        params: Array<{ data?: string }>;
      };
      let result: unknown = [];
      if (rpc.method === "eth_blockNumber") {
        result = "0x" + (38666700).toString(16);
      } else if (rpc.method === "eth_chainId") {
        result = "0x1e0";
      } else if (rpc.method === "eth_getBlockByNumber") {
        result = { timestamp: "0x" + (1796800000).toString(16) };
      } else if (rpc.method === "eth_getLogs") {
        result = [];
      } else if (rpc.method === "eth_call") {
        const d = rpc.params?.[0]?.data || "";
        if (d.startsWith("0x3a66f901")) {
          // expiresAt() = past timestamp
          result = "0x" + (1796700000).toString(16).padStart(64, "0");
        } else {
          result = "0x" + "0".repeat(64);
        }
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  expect(addr && typeof addr === "object").toBe(true);
  if (!addr || typeof addr !== "object") throw new Error("server addr missing");

  try {
    const run = await runPython(SCRIPT, {
      ...process.env,
      TANDA_CHAIN_ID: "480",
      TANDA_RPC: `http://127.0.0.1:${addr.port}`,
      TANDA_SNAPSHOT: snapPath,
    });
    expect(run.status, `walker failed: ${run.stderr}\n${run.stdout}`).toBe(0);
    const out = JSON.parse(readFileSync(snapPath, "utf8")) as {
      bills: Array<{ bill_address: string; status: string }>;
    };
    const row = out.bills.find((b) => b.bill_address.toLowerCase() === UNFUNDED_BILL);
    expect(row?.status).toBe("expired_unfunded");
  } finally {
    server.close();
    rmSync(tmp, { recursive: true, force: true });
  }
});
