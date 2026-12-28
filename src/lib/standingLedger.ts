/**
 * standingLedger.ts — GPO HBS V5.2 orthogonal standing ledger (POT_AND_POC_V5_2).
 *
 * Wave CEO-3D, card t_9d122221. Implements the three GPO HBS directives
 * strictly inside the POT_AND_POC_V5_2 section below:
 *
 *   D1  economicScore balance orthogonality: d(Score)/d(Balance) == 0.
 *   D2  nullifier-keyed guest concavity: V_guest <= 250 USDC with a strict
 *       "new" floor standing above the $0.000001 dust threshold.
 *   D3  2-hop 4-epoch Hodge k >= 3 cycle cancel before 1-hop slicing.
 *
 * The live scoring path (multichainTrustEngine.ts) is intentionally untouched;
 * this module is the bounded V5.2 reference implementation with vitest coverage.
 */

// ===== POT_AND_POC_V5_2 BEGIN =====

/** D1: balance-orthogonal economic score. Constant by construction. */
export const V52_ECONOMIC_SCORE = 50.0;

/**
 * D1: economic score is orthogonal to wallet balance: d(Score)/d(Balance) == 0.
 * The balance argument is accepted for interface parity and never read.
 */
export function d1EconomicScore(_balanceUsdc: number): number {
  void _balanceUsdc;
  return V52_ECONOMIC_SCORE;
}

/** D1: central-difference derivative of the score w.r.t. balance (test aid). */
export function d1ScoreOverBalance(balanceUsdc: number, h = 1e-6): number {
  return (d1EconomicScore(balanceUsdc + h) - d1EconomicScore(balanceUsdc - h)) / (2 * h);
}

/** D2: guest standing cap in USDC (standalone guest ceiling per ssot bands). */
export const V52_GUEST_CAP_USDC = 250.0;

/** D2: dust threshold in USDC that the strict "new" floor stands above. */
export const V52_DUST_USDC = 0.000001;

/** D2: strict new-guest floor in USDC; strictly greater than the dust threshold. */
export const V52_NEW_GUEST_FLOOR_USDC = 0.01;

/** D2: half-saturation scale in USDC for the concave guest curve. */
export const V52_GUEST_HALF_SCALE_USDC = 100.0;

/**
 * D2: deterministic 32-bit FNV-1a identity key over the nullifier.
 * Pure JS (no node imports, safe at the client boundary). This is a standing
 * identity key, not a security primitive; nullifier secrecy is enforced upstream.
 */
function fnv1aHex(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** D2: nullifier-keyed guest registry: one standing key per nullifier, idempotent claims. */
const guestKeyRegistry = new Map<string, string>();

/** D2: derive (and register) the standing key for a guest nullifier. */
export function d2GuestStandingKey(nullifier: string): string {
  if (typeof nullifier !== "string" || nullifier.trim().length === 0) {
    throw new Error("V52 D2: nullifier must be a non-empty string");
  }
  const trimmed = nullifier.trim();
  const key = fnv1aHex(trimmed);
  guestKeyRegistry.set(trimmed, key);
  return key;
}

/** D2: is a nullifier already registered in the guest standing registry? */
export function d2GuestIsRegistered(nullifier: string): boolean {
  return guestKeyRegistry.has(typeof nullifier === "string" ? nullifier.trim() : nullifier);
}

/**
 * D2: nullifier-keyed concave guest value in USDC.
 *
 *   V(x) = FLOOR + (CAP - FLOOR) * sqrt(x / (x + K))
 *
 * Strictly concave on [0, infinity) (concave increasing composition), bounded
 * by CAP = 250 USDC, and floored at V52_NEW_GUEST_FLOOR_USDC = 0.01, which is
 * strictly above the $0.000001 dust threshold: even a dust-scale claim never
 * drags a new guest below the strict floor. Claims keyed by the same nullifier
 * are idempotent (no value stacking).
 */
export function d2GuestValueUsdc(nullifier: string, claimedUsdc: number): number {
  d2GuestStandingKey(nullifier);
  const x = Number.isFinite(claimedUsdc) && claimedUsdc > 0 ? claimedUsdc : 0;
  const K = V52_GUEST_HALF_SCALE_USDC;
  const v =
    V52_NEW_GUEST_FLOOR_USDC +
    (V52_GUEST_CAP_USDC - V52_NEW_GUEST_FLOOR_USDC) * Math.sqrt(x / (x + K));
  return Math.min(v, V52_GUEST_CAP_USDC);
}

/** D3: a standing transfer edge tagged with its epoch hop (0..3). */
export interface V52StandingEdge {
  from: string;
  to: string;
  epoch: number;
}

/** D3: the standing window spans four epochs. */
export const V52_EPOCH_COUNT = 4;

/** D3: Hodge cycle cancel fires only for simple cycles of length k >= 3. */
export const V52_HODGE_MIN_CYCLE_K = 3;

function inEpochWindow(edge: V52StandingEdge): boolean {
  return (
    Number.isInteger(edge.epoch) &&
    edge.epoch >= 0 &&
    edge.epoch < V52_EPOCH_COUNT &&
    edge.from !== edge.to
  );
}

/**
 * D3: 2-hop 4-epoch Hodge cycle cancel.
 *
 * Within the four-epoch window, every simple directed cycle of length
 * k >= 3 (reachable through 2-hop adjacency across epoch tags) is cancelled:
 * all edges participating in such a cycle are removed. k = 2 reciprocal pairs
 * are below the Hodge threshold and survive this stage; they are handled by
 * the 1-hop slicing stage that runs after.
 */
export function d3CancelHodgeCycles(edges: readonly V52StandingEdge[]): V52StandingEdge[] {
  const indexed: { edge: V52StandingEdge }[] = [];
  edges.forEach((edge) => {
    if (inEpochWindow(edge)) indexed.push({ edge });
  });
  const adj = new Map<string, number[]>();
  for (const [pos, { edge }] of indexed.entries()) {
    const list = adj.get(edge.from);
    if (list) list.push(pos);
    else adj.set(edge.from, [pos]);
  }
  const canceled = new Set<number>();
  for (const start of Array.from(adj.keys())) {
    const pathEdges: number[] = [];
    const onPath = new Set<string>([start]);
    const dfs = (node: string): void => {
      for (const ei of adj.get(node) ?? []) {
        const { edge } = indexed[ei];
        if (pathEdges.includes(ei)) continue;
        if (edge.to === start) {
          if (pathEdges.length + 1 >= V52_HODGE_MIN_CYCLE_K) {
            for (const pe of pathEdges) canceled.add(pe);
            canceled.add(ei);
          }
          continue;
        }
        if (onPath.has(edge.to)) continue;
        onPath.add(edge.to);
        pathEdges.push(ei);
        dfs(edge.to);
        onPath.delete(edge.to);
        pathEdges.pop();
      }
    };
    dfs(start);
    onPath.clear();
    pathEdges.length = 0;
  }
  return indexed.filter((_, pos) => !canceled.has(pos)).map(({ edge }) => edge);
}

/**
 * D3: 1-hop slicing (runs after Hodge cancel).
 *
 * Retains only true single-hop transfers: a surviving edge is kept when its
 * reverse direction does not survive in the window. Reciprocal pairs that
 * escaped Hodge cancel (k = 2 loops) are 2-hop artifacts and are sliced away,
 * together with out-of-window and self-loop entries.
 */
export function d3OneHopSlice(edges: readonly V52StandingEdge[]): V52StandingEdge[] {
  const window = edges.filter(inEpochWindow);
  const pairs = new Set(window.map((e) => `${e.from}|${e.to}`));
  return window.filter((e) => !pairs.has(`${e.to}|${e.from}`));
}

/** D3: full pipeline: Hodge k >= 3 cycle cancel first, then 1-hop slicing. */
export function d3StandingSlice(edges: readonly V52StandingEdge[]): V52StandingEdge[] {
  return d3OneHopSlice(d3CancelHodgeCycles(edges));
}

// ===== POT_AND_POC_V5_2 END =====