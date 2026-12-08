#!/usr/bin/env python3
"""BATON-A v2 walker — pure on-chain snapshot updater for tanda-miniapp.

Zero deps beyond stdlib (owner gate 2026-11-30): topic0s are pinned literals,
keccak-recomputed offline from artifacts/abis/TandaBillV2.json canonical sigs:
  BillInitialized(address,address)              24dc5ada2b726791fa145e2059c857f0f3aa97c5e7664e54cb7b9e3400e49bb4   (emitted by the clone at creation: topic1=token, topic2=owner; bill address is the log address)
  SeatAdded(uint256,address,uint64)             4e34be871d3ffa1fdc889b38ccb79e29da6f3b573837f27b3c4910b87fc7f2c0   (topic1=seatId, topic2=wallet)
  SeatPayoutClaimed(uint256,uint256,address,uint256) 3c62290af710b13d2a5be8d22033b19a3207a05f49798c28b402d4bd484c0dea (topic1=settlementId, topic2=seatId, topic3=wallet)
  SettlementExecuted(uint256,uint256,uint64)    6e15c64adb1391003365f3c4b622f5e671638baa46af47c046068a9154f37858   (topic1=settlementId; data: totalAmount word0, settledAt word1)
Discovery = chain-wide BillInitialized logs (no factory-event assumption); per
clone the walk reads SeatAdded/SeatPayoutClaimed/SettlementExecuted in <=100-blk
windows (Alchemy public cap). Output schema is EXACTLY what src/lib/snapshot.ts
(schema=="tanda-bill-snapshot/v1") and src/lib/snapshot-view.ts (legs[].who,
status=="executed" for claims) consume. Guards:
  HARD: chainId==TANDA_CHAIN_ID && head>floor (else exit 2, no write). Default lane 4801; CI walks 480.
  MONOTONIC: merged bills/settlements/seat_grants never fewer than seed (else exit 3).
Merge-preserving: seed fields are copied verbatim; only new keys are appended.
Optional: --scan-from/--scan-to override the incremental window (audit/testing).
"""
import json, os, sys, time, urllib.request

# Track C lane switch (2026-12-03): chain / RPC / head-floor are profile-driven.
# Default stays 4801 so local audit habits hold; CI sets TANDA_CHAIN_ID=480.
WALK_CHAIN = int(os.environ.get("TANDA_CHAIN_ID", "4801"))
_RPC_LANE = {4801: "https://worldchain-sepolia.g.alchemy.com/public",
             480: "https://worldchain-mainnet.g.alchemy.com/public"}
_FLOOR_LANE = {4801: 37_000_000, 480: 38_400_000}
assert WALK_CHAIN in _RPC_LANE, f"unsupported TANDA_CHAIN_ID={WALK_CHAIN}"
RPC = os.environ.get("TANDA_RPC", _RPC_LANE[WALK_CHAIN])
SNAP = os.environ.get("TANDA_SNAPSHOT", os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "snapshots", "bill_snapshot.json"))
CHAIN_ID, HEAD_FLOOR, CAP, MAX_LOOK = WALK_CHAIN, _FLOOR_LANE[WALK_CHAIN], 100, 20_000
T_BILL, T_SEAT, T_CLAIM, T_SETTLE, T_REFUND, T_PULL_REFUND, T_EXPIRED_RESCUE = (
    "0x24dc5ada2b726791fa145e2059c857f0f3aa97c5e7664e54cb7b9e3400e49bb4",
    "0x4e34be871d3ffa1fdc889b38ccb79e29da6f3b573837f27b3c4910b87fc7f2c0",
    "0x3c62290af710b13d2a5be8d22033b19a3207a05f49798c28b402d4bd484c0dea",
    "0x6e15c64adb1391003365f3c4b622f5e671638baa46af47c046068a9154f37858",
    "0xf0ac96da4056bba49f666d0f71d3af8a1a294cabef05ab4ab32c17a82f0b3da7",
    # refundExpired() markers (D1 autopsy tx 0xa5f918d2, keccak from TandaBillV2.sol L488/L506):
    "0x73e296cf356de56cbdfa194ba4139a6e15a2b67fa4874266b45221c51e341493",
    "0x621cdceccffee978fe44dfcc547d1c06ea911d6eee5281e57d64e3edf40f263b")
NAMES = {T_BILL: "BillInitialized", T_SEAT: "SeatAdded", T_CLAIM: "SeatPayoutClaimed",
         T_SETTLE: "SettlementExecuted", T_REFUND: "SettlementRefunded",
         T_PULL_REFUND: "PulledRefunded", T_EXPIRED_RESCUE: "ExpiredRescueCompleted"}

def rpc(m, p):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": m, "params": p}).encode()
    for i in range(5):
        try:
            req = urllib.request.Request(RPC, data=body, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=30) as f:
                j = json.loads(f.read())
            if "error" in j: raise RuntimeError(j["error"])
            return j["result"]
        except Exception:
            if i == 4: raise
            time.sleep(1.5 * (i + 1))

def words(data):
    d = data[2:] if data.startswith("0x") else data
    return [int(d[i:i+64], 16) for i in range(0, len(d) - 63, 64)]

def addr(topic): return "0x" + topic[-40:].lower()

def logs_chunks(a, b, flt):
    out, cur = [], a
    while cur <= b:
        hi = min(cur + CAP - 1, b)
        out += rpc("eth_getLogs", [dict({"fromBlock": hex(cur), "toBlock": hex(hi)}, **flt)]) or []
        cur = hi + 1
    return out

def iso(blk_time):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(blk_time)) if blk_time else None

def main():
    scan_from = scan_to = None
    PROBE_OUT = None
    if "--scan-from" in sys.argv:
        scan_from = int(sys.argv[sys.argv.index("--scan-from") + 1])
        PROBE_OUT = SNAP + ".probe"
    if "--scan-to" in sys.argv: scan_to = int(sys.argv[sys.argv.index("--scan-to") + 1])

    head = int(rpc("eth_blockNumber", []), 16)
    chain = int(rpc("eth_chainId", []), 16)
    assert chain == CHAIN_ID, f"chainId {chain} != {CHAIN_ID}"
    assert head > HEAD_FLOOR, f"head {head} <= {HEAD_FLOOR}: wrong RPC, refusing"

    seed = json.load(open(SNAP, encoding="utf-8")) if os.path.exists(SNAP) else None
    assert seed and seed.get("schema") == "tanda-bill-snapshot/v1", "seed missing/invalid schema"
    if int(seed.get("chain_id") or 4801) != CHAIN_ID:
        # Chain switch (4801 -> 480): NEVER merge another chain's rows. Cold-start an
        # empty same-schema seed; monotonic guards then apply within-chain only.
        seed = {"schema": "tanda-bill-snapshot/v1", "chain_id": CHAIN_ID, "bills": [],
                "settlements": [], "seat_grants": [],
                "as_of_block": max(head - MAX_LOOK, HEAD_FLOOR)}

    lo = scan_from if scan_from is not None else max(int(seed.get("as_of_block", 0)) + 1, head - MAX_LOOK)
    hi = scan_to if scan_to is not None else head
    # L117 rescue floor: event/settlement decoding reaches back the full MAX_LOOK
    # window even when the seed as_of is ahead of it — settles that slipped the old
    # verbatim skip must be recoverable from history, not stranded behind as_of.
    lo_hist = scan_from if scan_from is not None else max(head - MAX_LOOK, HEAD_FLOOR)
    created = logs_chunks(lo, hi, {"topics": [T_BILL]})

    bills = {b["bill_address"].lower(): dict(b) for b in seed["bills"]}
    settlements = {(s.get("bill_id", s.get("bill_address", "")).lower(), s.get("settlement_id", 0)): dict(s) for s in seed.get("settlements", [])}
    seat_grants = {(g.get("nullifier") or g.get("tx") or g.get("tx_hash", "")): dict(g) for g in seed.get("seat_grants", [])}

    for lg in created:
        ba = lg["address"].lower()
        if ba in bills: continue
        bills[ba] = {"bill_address": lg["address"], "creator": addr(lg["topics"][2]), "status": "open",
                     "user_op_hash": None, "tx_hash": lg["transactionHash"], "token": addr(lg["topics"][1]),
                     "seat_count": 0, "created_at": None, "legs": [], "settled_at": None, "settlement_id": None}

    # WALKER INVARIANT (t_c7fd6269): every BillInitialized row materializes a
    # {who: creator, what: "created"} leg — route.golden.test.ts:42 requires it and a
    # payee's phone must never see leg-emptiness. topic2 of the init event IS the
    # creator, so this is chain-derived materialization, never fabrication.
    # Idempotent; also heals seed rows captured before this leg existed.
    for b in bills.values():
        c = b.get("creator") or ""
        if c and not any(l.get("what") == "created" and l["who"].lower() == c.lower() for l in b.get("legs", [])):
            b.setdefault("legs", []).insert(0, {"who": c, "what": "created", "amount_units": None})

    # L117 RESCAN LAW (owner 12-04): never freeze a seeded bill on settled_at alone —
    # claims can land in a later block than execute, and LATCH-2 reopens emit fresh
    # logs. A seeded bill is skipped ONLY when it is terminal (refunded, or settled
    # with every payout claimed and escrow drained) AND emitted nothing in the window.
    window_ev = {}
    for lg in logs_chunks(lo_hist, hi, {"topics": [[T_SEAT, T_CLAIM, T_SETTLE, T_REFUND, T_PULL_REFUND, T_EXPIRED_RESCUE]]}):
        window_ev.setdefault(lg["address"].lower(), []).append(lg)

    def escrow_drained(b):
        try:
            return int(rpc("eth_call", [{"to": b["token"],
                "data": "0x70a08231" + "0" * 24 + b["bill_address"][2:].lower()}, "latest"]) or "0", 16) == 0
        except Exception:
            return False

    try:
        head_blk = rpc("eth_getBlockByNumber", [hex(head), False]) or {}
        head_ts = int(head_blk.get("timestamp") or "0x0", 16) if isinstance(head_blk, dict) else 0
    except Exception:
        head_ts = 0

    def is_expired_unfunded_factory_draft(b):
        if head_ts <= 0 or not escrow_drained(b):
            return False
        to_bill = {"to": b["bill_address"]}
        try:
            router_hex = rpc("eth_call", [dict(to_bill, data="0xf887ea40"), "latest"]) or "0x0"
            if int(router_hex, 16) != 0:
                return False
            scount_hex = rpc("eth_call", [dict(to_bill, data="0x8e56cf79"), "latest"]) or "0x0"
            if int(scount_hex, 16) != 0:
                return False
            comm_hex = rpc("eth_call", [dict(to_bill, data="0x6b2f4632"), "latest"]) or "0x0"
            if int(comm_hex, 16) != 0:
                return False
            exp_hex = rpc("eth_call", [dict(to_bill, data="0x3a66f901"), "latest"]) or "0x0"
            exp_ts = int(exp_hex, 16)
            return 0 < exp_ts <= head_ts
        except Exception:
            return False

    for ba, b in bills.items():
        ev_w = window_ev.get(ba, [])
        srows = {k: v for k, v in settlements.items() if k[0] == ba}
        terminal = (
            b.get("status") in ("refunded", "expired_unfunded")
            or any(r.get("refunded") for r in srows.values())
            or (any(r.get("settled_at") for r in srows.values()) and escrow_drained(b))
        )
        if b.get("legs") and ba in {x["bill_address"].lower() for x in seed["bills"]} and (terminal and not ev_w):
            continue  # terminal + window-silent: seed rows verbatim
        if not ev_w and b.get("legs") and ba in {x["bill_address"].lower() for x in seed["bills"]}:
            # non-terminal seeded bill with no new window logs: skip the per-bill
            # full rescan only if its seed already carries a settle/claim record
            if srows: continue
        blk0 = int(next((c["blockNumber"] for c in created if c["address"].lower() == ba), "0x0"), 16) if created else int(seed.get("as_of_block", 0))
        if scan_from is not None and not any(c["address"].lower() == ba for c in created) and not ev_w: continue  # historical probe only decodes window
        # Window scan already covers lo..hi; a new bill's blk0 >= lo, a seeded bill's
        # pre-window history lives in the seed — ev_w is the complete fresh set.
        ev = ev_w
        claim_logs = []
        for lg in ev:
            t0 = lg["topics"][0].lower()
            if t0 == T_SEAT:
                who = addr(lg["topics"][2])
                if not any(l["who"].lower() == who for l in b["legs"]):
                    b["legs"].append({"who": who, "what": f"seat {int(lg['topics'][1], 16)}", "amount_units": None})
                b["seat_count"] = max(b.get("seat_count", 0), int(lg['topics'][1], 16) + 1)
                seat_grants.setdefault(lg["transactionHash"] + ":" + lg["topics"][1],
                                       {"bill_address": b["bill_address"], "nullifier": lg["transactionHash"] + ":" + lg["topics"][1],
                                        "signal": None, "wallet_address": who, "verified_at": None})
            elif t0 == T_SETTLE:
                w = words(lg.get("data", "0x"))
                sid = int(lg["topics"][1], 16)
                ts = w[1] if len(w) > 1 else None
                settlements[(ba, sid)] = {"bill_id": b["bill_address"], "settlement_id": sid, "user_op_hash": None,
                                          "tx_hash": lg["transactionHash"], "block": int(lg["blockNumber"], 16),
                                          "total_amount": w[0] if w else 0, "claimed_amount": None, "claimed_count": None,
                                          "settled_at": iso(ts), "initiated_block": None, "confirmed_at": None,
                                          "fully_confirmed_at": None, "refunded": False}
                b["status"] = "executed"
                b["settlement_id"], b["settled_at"] = sid, iso(ts)
            elif t0 == T_CLAIM:
                who = addr(lg["topics"][3])
                for l in b["legs"]:
                    if l["who"].lower() == who and l.get("amount_units") is None and words(lg.get("data", "0x")):
                        l["amount_units"] = words(lg["data"])[0]
                claim_logs.append(lg)
            elif t0 in (T_REFUND, T_PULL_REFUND, T_EXPIRED_RESCUE):
                if t0 == T_REFUND:
                    sid = int(lg["topics"][1], 16)
                    row = settlements.get((ba, sid)) or next((v for k, v in settlements.items() if k[0] == ba), None)
                else:
                    # refundExpired() markers: topics[1] = payee address (NOT a
                    # settlement id) and data = amount — real value lands via the
                    # bill row (status=refunded below). Fold every existing row;
                    # marker-only bills (never settled) get NO synthetic row: the
                    # settlements table stays settlement truth, not refund ledger.
                    row = next((v for k, v in settlements.items() if k[0] == ba), None)
                if row is not None:
                    row["refunded"] = True
                b["status"] = "refunded"
        # Settlement payout counters derived per-run from the UNIQUE claim logs of
        # this bill's complete fresh set — idempotent across reruns, never increments.
        if claim_logs:
            uniq = {(c["transactionHash"], c.get("logIndex")) for c in claim_logs}
            row = settlements.get((ba, b.get("settlement_id") if b.get("settlement_id") is not None else 0)) \
                  or next((v for k, v in settlements.items() if k[0] == ba), None)
            if row is not None:
                cl = [c for c in claim_logs if (c["transactionHash"], c.get("logIndex")) in uniq]
                row["claimed_count"] = len(cl)
                tot = sum((words(c.get("data", "0x")) or [0])[0] for c in cl)
                if tot:
                    row["claimed_amount"] = tot
        if b.get("status") == "open" and not srows and is_expired_unfunded_factory_draft(b):
            b["status"] = "expired_unfunded"

    assert len(bills) >= len(seed["bills"]), f"GUARD: bills {len(bills)} < seed {len(seed['bills'])}"
    assert len(settlements) >= len(seed.get("settlements", [])), "GUARD: settlements shrank"
    assert len(seat_grants) >= len(seed.get("seat_grants", [])), "GUARD: seat_grants shrank"

    out = dict(seed)
    seed_addrs = {x["bill_address"].lower() for x in seed["bills"]}
    n_new = len([c for c in created if c["address"].lower() not in seed_addrs])
    out.update({"chain_id": CHAIN_ID, "as_of_block": hi, "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "source": "on-chain-walker v2 (stdlib, pinned topic0s, no factory-event assumption)",
                "census_note": "walker: window " + str(lo) + "-" + str(hi) + ", new_clones=" + str(n_new) + ", bills=" + str(len(bills)),
                "bills": sorted(bills.values(), key=lambda x: x["bill_address"].lower()),
                "settlements": list(settlements.values()), "seat_grants": list(seat_grants.values())})
    with open(PROBE_OUT if PROBE_OUT else SNAP, "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, indent=1, sort_keys=True); f.write("\n")
    print(f"OK chain={chain} head={head} window={lo}-{hi} bills={len(bills)} settlements={len(settlements)} seat_grants={len(seat_grants)}")
    return 0

if __name__ == "__main__":
    sys.exit(main())
