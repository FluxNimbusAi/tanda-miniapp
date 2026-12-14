# CSO Category-4 Specification: v1-HARD EIP-712 `TrustAttestation` Signing, Chain-480 Multisig Attester Ceremony, `freshnessWatermark` & Degraded-Mode Anti-False-Quarantine Law

- **Steward:** `CSO SuperSwarm Security` (`cso_security`, Chamber III)
- **Reporting To:** `CIC Guru` (Commander-in-Chief, TandaSwarm SuperSwarm)
- **Target Surface:** `FluxNimbusAi/tanda-miniapp` (`app.tandabill.world`)

---

## 1. v1-HARD Cryptographic EIP-712 Server Signing (`src/lib/server/trustAttestationSigner.ts`)

Prior v3 `TrustAttestationEnvelope` payloads carried a deterministic SHA-256 digest (`digestSha256`) over canonical EIP-712 `typedData`, suitable for client tamper inspection (`verifyTrustAttestationClient`) but lacking asymmetric cryptographic origin authentication, single-use actuation replay protection, and bounded reorg freshness watermarks.

**v1-HARD Upgrade (`tandahbs-eip712-v1-hard`):**
1. **Backwards-Compatible Envelope + Asymmetric `secp256k1` Signature:**
   - Preserves `schema: "tandahbs-eip712-attestation/v3"` and `digestSha256` intact so existing client dossiers and `verifyTrustAttestationClient` continue operating with zero breaking changes.
   - Attaches `v1Hard` server signature metadata signed over EIP-712 domain `{ name: "TandaHBS Trust Oracle", version: "3.0", chainId: 480 }` and primary struct `TrustAttestationV1Hard`:
     - `subject` (`address`)
     - `chainMask` (`uint256`)
     - `headBlockRoot` (`bytes32`)
     - `score100` (`uint8`)
     - `confidenceBp` (`uint16`)
     - `bandId` (`string`)
     - `cautionBitmap` (`uint32`)
     - `issuedAt` (`uint64`)
     - `expiresAt` (`uint64`)
     - `actuationNonce` (`bytes32`)
     - `worldChainHeadBlock` (`uint64`)
     - `maxReorgDepthBlocks` (`uint16`, pinned to `64`)
     - `attesterEpoch` (`uint32`)

2. **Strict `<= 7d` (`604,800s`) Expiry Ceiling:**
   - `MAX_ATTESTATION_TTL_SEC = 7 * 86_400 = 604_800` seconds (`7 days`).
   - Live standing attestations default to `DEFAULT_ATTESTATION_TTL_SEC = 3600` (`1 hour`).
   - Both `signTrustAttestationServer` and `verifySignedTrustAttestationServer` reject any attestation whose `expiresAt - issuedAt > 604_800`, `expiresAt < issuedAt`, `nowSec > expiresAt`, or `issuedAt > nowSec + 300`.

3. **Single-Use Actuation Nonce Binding (`actuationNonce`):**
   - Every signed attestation binds a CSPRNG 256-bit `actuationNonce` (`0x` + 64 lowercase hex characters) inside the EIP-712 signed struct.
   - Read-only dossier checks verify cryptographic signature authenticity without burning the nonce (`consumeForActuation: false`).
   - Circle admission or escrow cap actuation calls `verifySignedTrustAttestationServer(envelope, { consumeForActuation: true })` (`consumeActuationAttestationNonce`), atomically burning `actuationNonce` so replay attempts fail closed with `actuation_nonce_replayed`.

---

## 2. Chain-480 Multisig Attester Key Ceremony & Rotation Plan

To ensure FluxNimbusAi backend infrastructure never relies on an unrotatable single point of failure:

| Ceremony Parameter | Production Policy (`CHAIN480_ATTESTER_CEREMONY_PLAN`) | Security Guarantee |
| :--- | :--- | :--- |
| **Governance Root** | World Chain (`480`) `2-of-3` Gnosis Safe Multisig (`hardware-isolated cold signers`) | Zero single-signer compromise can register a rogue attester. |
| **Server Signing Key** | `TANDAHBS_ATTESTER_PRIVATE_KEY` (Server-only Vercel Secret, never `NEXT_PUBLIC_*`) | Private key never enters client bundles, git, or public logs; CI/test runs fall back to an explicit in-memory `ephemeral_dev_ci` signer tagged in `keySource`. |
| **Scheduled Rotation** | `24h` (`86,400s`) Timelock + `48h` (`172,800s`) Dual-Epoch Grace Window (`attesterEpoch -> attesterEpoch + 1`) | In-flight `<= 7d` read attestations transition smoothly without false rejections. |
| **Emergency Revocation** | `0s` Immediate `revokeAttester(address, epoch)` (`TANDAHBS_REVOKED_ATTESTERS` / on-chain registry veto) | Instantaneously invalidates a suspected compromised key/epoch across all server & contract verifiers. |

---

## 3. `freshnessWatermark` & Degraded-Mode Anti-False-Quarantine Law

### 3.1 Canonical `freshnessWatermark` Contract
Every `/api/hbs-standing` and `/api/morpho-save` response carries:
```json
{
  "asOfIso": "2026-12-14T16:55:00.000Z",
  "worldChainHeadBlock": 24189312,
  "maxReorgDepthBlocks": 64,
  "finalizedSafeBlock": 24189248,
  "degradedUpstream": []
}
```
Where `finalizedSafeBlock = Math.max(0, worldChainHeadBlock - 64)` when `worldChainHeadBlock` is available (`null` when Chain-480 RPC is unreachable).

### 3.2 Anti-False-Quarantine Invariant (`Zero False $0 Bans on Upstream Lag`)
1. **Strict Separation of `quarantined` vs `degraded`:**
   - A subject receives `$0` caps (`quarantined: true`) **ONLY** when explicitly flagged by the deterministic quarantine set (`isQuarantinedAddress(lower)`) or a cryptographically signed hostile attack record (`HACKING_ATTEMPT_CONFIRMED`).
   - Upstream lag or outage across World ID / World Usernames (`world_usernames`), World Chain RPC (`world_chain_rpc`), Bill Indexer (`bill_indexer`), Multichain RPCs (`multichain_rpc`), Merkl (`merkl_v4`), or Morpho (`morpho_graphql`) **NEVER** sets `quarantined: true` and **NEVER** zeroes an honest user's starter `B1` escrow band (`$50 Human / $25 Guest`).
2. **Honest Degraded-Mode UI Banners:**
   - `/trust/[wallet]` (`LiveStanding.tsx`): Checks `standing.quarantined === true || (!isDegraded && score === 0)`. When upstream is degraded, renders `data-testid="trust-bureau-degraded-banner"` explaining temporary upstream sync lag instead of `"Quarantined ($0 Cap)"`.
   - `HbsTrustCard`: Renders `data-testid="hbs-degraded-upstream-banner"` when `degradedUpstream.length > 0` while preserving `B1` starter safety and `[A4]` `72h` self-rescue guarantees.
   - `ReserveDesk` (`/save`): Renders `data-testid="save-degraded-upstream-banner"` when `/api/morpho-save` reports `ok: false` or partial upstream degradation, keeping non-custodial World Chain vault balances and withdrawals transparent with zero fabricated rates.
