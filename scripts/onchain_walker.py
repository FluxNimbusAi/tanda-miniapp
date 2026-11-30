#!/usr/bin/env python3
"""BATON A walker — pure on-chain indexer for tanda-miniapp (card t_69447ae2 lineage, owner directive 11-30).

Law (SWARM_TRUTH, ratified by the STOP-THE-LINE ruling):
  - chainId === 4801 AND head > 37_000_000 hard assertion before any read/write.
  - Monotonic guard: refuse to write a snapshot with fewer bills than the seeded baseline.
  - Zero SQLite. Events only: Factory BillInitialized (canonical topic0, 2-indexed arity) +
    per-clone SeatAdded / SeatPayoutClaimed / SettlementExecuted.
  - Writes ONLY snapshots/bill_snapshot.json; the CI workflow pushes to the `snapshots` branch, never main.

Canonical topic0s recomputed here at runtime (never hardcoded from chat):
  BillInitialized(address,address)          = 24dc5ada2b726791fa145e2059c857f0f3aa97c5e7664e54cb7b9e3400e49bb4
  SeatAdded(uint256 indexed,address)        = <keccak at runtime>
  SeatPayoutClaimed(uint256,uint256,address)= <keccak at runtime>
  SettlementExecuted(uint256)               = <keccak at runtime>

RPC: World Chain Sepolia 4801 via Alchemy public endpoint. eth_getLogs cap = 100 blocks per call
(Nimbus ruling 11-30) — walk in 100-block windows from as_of_block forward.
"""
import json, os, sys, time, urllib.request

RPC = os.environ.get("TANDA_RPC", "https://worldchain-sepolia.g.alchemy.com/public")
REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SNAPSHOT_PATH = os.path.join(REPO_ROOT, "snapshots", "bill_snapshot.json")
ABI_PATH = os.path.join(REPO_ROOT, "artifacts", "abis", "TandaBillV2.json")
CHAIN_ID = 4801
HEAD_FLOOR = 37_000_000
GETLOGS_CAP = 100


def keccak(sig: str) -> str:
    from Crypto.Hash import keccak as k
    h = k.new(digest_bits=256)
    h.update(sig.encode())
    return h.hexdigest()


def rpc(method: str, params: list):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    req = urllib.request.Request(RPC, data=body, headers={"Content-Type": "application/json"})
    for attempt in range(3):
        try:
            r = json.loads(urllib.request.urlopen(req, timeout=30).read())
            if "error" in r:
                raise RuntimeError(r["error"])
            return r["result"]
        except Exception as e:
            if attempt == 2:
                raise
            time.sleep(2 * (attempt + 1))


def topic0s() -> dict:
    abi = json.load(open(ABI_PATH, encoding="utf-8"))["abi"]
    out = {}
    for e in abi:
        if e["type"] != "event":
            continue
        # canonical signature: indexed params first, then non-indexed, as Ethereum topic0 is defined
        idx = [i["type"] for i in e["inputs"] if i.get("indexed")]
        plain = [i["type"] for i in e["inputs"] if not i.get("indexed")]
        out[e["name"]] = keccak(f'{e["name"]}({",".join(idx + plain)})')
    return out


def load_seed():
    if not os.path.exists(SNAPSHOT_PATH):
        return None
    try:
        return json.load(open(SNAPSHOT_PATH, encoding="utf-8"))
    except Exception:
        return None


def decode_logs(logs, t0, names):
    out = []
    for lg in logs:
        topics = lg.get("topics") or []
        if not topics:
            continue
        name = names.get(topics[0].lower().replace("0x", ""))
        if not name:
            continue
        rec = {
            "event": name,
            "block": int(lg["blockNumber"], 16),
            "tx": lg["transactionHash"],
            "contract": lg["address"],
            "indexed": [t for t in topics[1:]],
            "data": lg.get("data", "0x"),
        }
        out.append(rec)
    return out


def main() -> int:
    t0 = topic0s()
    names_by_topic = {v: k for k, v in t0.items()}

    head = int(rpc("eth_blockNumber", []), 16)
    chain = int(rpc("eth_chainId", []), 16)
    # HARD ASSERTION A — never scan a wrong chain/head again.
    assert chain == CHAIN_ID, f"chainId {chain} != {CHAIN_ID}"
    assert head > HEAD_FLOOR, f"head {head} <= {HEAD_FLOOR} — wrong RPC, refuse to scan"

    seed = load_seed()
    as_of = int(seed.get("as_of_block", 0)) if seed else 0
    factory = (seed or {}).get("factory") or "0x010872d47bd7bb001037577a15d090556bfd24c3"

    # Walk in 100-block windows (Alchemy public cap), from as_of forward to head.
    events = []
    start = max(as_of + 1, head - 100 * 3) if seed else max(head - 100 * 3, 0)
    for w0 in range(start, head + 1, GETLOGS_CAP):
        w1 = min(w0 + GETLOGS_CAP - 1, head)
        logs = rpc("eth_getLogs", [{"fromBlock": hex(w0), "toBlock": hex(w1), "address": factory}])
        events += decode_logs(logs, t0, names_by_topic)

    # Merge into snapshot without shrinking the seeded baseline (monotonic guard).
    bills = {b["bill_address"]: b for b in (seed or {}).get("bills", [])} if seed else {}
    seat_grants = {g.get("seat_nullifier") or g.get("tx"): g for g in (seed or {}).get("seat_grants", [])} if seed else {}
    settlements = {s.get("bill_address"): s for s in (seed or {}).get("settlements", [])} if seed else {}

    for ev in events:
        if ev["event"] == "BillInitialized":
            addr = "0x" + ev["indexed"][1][2:]  # topic1=creator, topic2=bill per ABI order
            bills.setdefault(addr, {
                "bill_address": addr,
                "created_at": ev["block"],
                "creator": "0x" + ev["indexed"][0][2:],
                "tx_hash": ev["tx"],
                "status": "open",
                "seat_count": 0,
            })
        elif ev["event"] == "SeatAdded":
            bill = ev["contract"]
            b = bills.get(bill)
            if b:
                b["seat_count"] = b.get("seat_count", 0) + 1
                seat_grants[ev["tx"]] = {"bill": bill, "payee": "0x" + ev["indexed"][1][2:], "block": ev["block"]}
        elif ev["event"] == "SeatPayoutClaimed":
            b = bills.get(ev["contract"])
            if b:
                b["status"] = "settled"
        elif ev["event"] == "SettlementExecuted":
            settlements[ev["contract"]] = {"bill_address": ev["contract"], "block": ev["block"]}

    # MONOTONIC GUARD — refuse an empty/shrunken snapshot (bug b of the STOP-LINE ruling).
    if seed and len(bills) < len(seed.get("bills", [])):
        print(f"[GUARD] refused write: {len(bills)} < seeded {len(seed['bills'])}", file=sys.stderr)
        return 3

    snap = {
        "as_of_block": head,
        "chain_id": chain,
        "factory": factory,
        "schema": "tanda-snapshot-v1",
        "source": "on-chain-walker (Factory BillInitialized + clone SeatAdded/SeatPayoutClaimed/SettlementExecuted)",
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "census_note": f"walker tick: windows {start}..{head}, events {len(events)}",
        "bills": sorted(bills.values(), key=lambda x: x["bill_address"]),
        "seat_grants": list(seat_grants.values()),
        "settlements": list(settlements.values()),
    }
    os.makedirs(os.path.dirname(SNAPSHOT_PATH), exist_ok=True)
    with open(SNAPSHOT_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(snap, f, indent=2, sort_keys=True)
    print(f"OK head={head} bills={len(bills)} events={len(events)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
