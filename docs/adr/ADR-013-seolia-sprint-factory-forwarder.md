# ADR-013: Sepolia Product Sprint & Factory Trusted-Forwarder Architecture

Status: Accepted (Flux, 2026-11-29)

## Decision
1. All World App Tab 3 writes go to ONE allowlisted address — the Factory `0x010872d47bd7bb001037577a15d090556bfd24c3` — via `callBill(address bill, bytes)`. Per-bill EIP-1167 clones (Factory L32-50, CREATE opcode) are never client-called; MiniKit allowlists fixed addresses only.
2. `_caller()` (TandaBillV2 L153-154) recovers the true user from calldata appended by the factory, proven by `msg.sender == factory`.
3. fundEscrow (L236): plain ERC-20 `transferFrom(_caller(), bill)` — no Permit2; approve spender = bill clone. Router deployment on 4801 pending decision if dynamic-spender allowlisting fails in World App.

## Consequence
Dynamic per-bill addresses break MiniKit allowlisting → single fixed Router address is the sanctioned fallback (Flux deploy authority, chain 4801).
