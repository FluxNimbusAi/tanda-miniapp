// UI-side write lane (Nimbus ownership): CONSOLIDATED 2026-11-29 (issue #100, owner
// directive). The single hook surface is src/lib/world/hooks (Flux lane) — FACTORY/USDC
// constants, the callBill/createBill/fund-batch viem encoders and the MiniKit 2.0
// sendOps all live there, verified against the factory source verdicts (Factory L61-70
// callBill forwarder; V2 L235 fundEscrow pull). All tx legs target the SINGLE allowlisted
// factory address — per-bill clones are never called from the client, which is what keeps
// World App's fixed-address allowlist valid.
//
// This file remains the Tab 2/3 import path exactly as the original header promised:
// once Flux's hooks graduated (b742d81, PR #98), TxLane became a thin re-export so call
// sites stay identical. When the Router forks green (identity-preserving tail, owner
// item 1), only hooks.ts fundEscrowBatch changes shape.
export * from "@/lib/world/hooks";

