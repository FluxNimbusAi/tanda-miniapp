// KZ-004 V_risk term engine — Gate A CLOSED (CONDITIONAL 2026-12-13), C1–C5 binding.
// Zero-API on the request path: bloom veto is O(1); the daily-sync server job rebuilds
// the filter + exact set (OFAC SDN + public exploit seeds) at boot. No client secrets.
export const PINNED_HOPS = 3; // C4: max-ancestor cutoff
export const THETA_Q = 0.5; // enter quarantine below this V_risk
export const HYST_MARGIN = 0.15; // C2: exit needs theta_q + margin (band width > 0)
export const T_CLEAN_EXIT = 3; // consecutive clean epochs to exit
export const AUDITED_AA_RE = /^0xef0100[0-9a-fA-F]{40}$/; // C5: prefix + 20 bytes

/** C1: round-trip ratio clamped to [0,1] before squaring (no non-monotone revival). */
export const clampR = (r: number): number => (r < 0 ? 0 : r > 1 ? 1 : r);
/** L2 round-trip multiplier on N_eff: (1-r)^2 with r clamped. */
export const roundTripMult = (r: number): number => (1 - clampR(r)) ** 2;

const fnv = (s: string, seed: number): number => {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) h = ((h ^ s.charCodeAt(i)) * 16777619) >>> 0;
  return h;
};
const SEED_A = 2166136261;
const SEED_B = 7919;

export type VetoIndex = { bits: boolean[]; m: number; k: number; exact: Set<string> };
export function buildVetoIndex(seeds: readonly string[], m = 4096, k = 3): VetoIndex {
  const bits = new Array<boolean>(m).fill(false);
  const exact = new Set<string>();
  for (const s of seeds) {
    const a = s.toLowerCase();
    exact.add(a);
    for (let j = 0; j < k; j++) bits[fnv(a, SEED_A + j * SEED_B) % m] = true;
  }
  return { bits, m, k, exact };
}
/** C3: a bloom hit is a CANDIDATE only — veto requires exact-set confirmation. */
export function vetoHit(idx: VetoIndex, addr: string): boolean {
  const a = addr.toLowerCase();
  for (let j = 0; j < idx.k; j++) if (!idx.bits[fnv(a, SEED_A + j * SEED_B) % idx.m]) return false;
  return idx.exact.has(a);
}

export type FlowLink = { addr: string; taint: number; hop: number };
/** L2 max-ancestor taint: worst taint within PINNED_HOPS, NO decay along flow paths. */
export function maxAncestorTaint(links: readonly FlowLink[]): number {
  let t = 0;
  for (const l of links) if (l.hop <= PINNED_HOPS && l.taint > t) t = l.taint;
  return t;
}

// PR-A (Harley candid assessment, owner auto-promotion): graded soft-taint with
// magnitude-weighted hop decay replaces the binary "any taint hard-quarantines".
// Log-odds-flavoured grading: each link contributes magnitude × decay^(hop-1);
// sub-grade traces stay informative (grade: "trace") without touching the score;
// only soft >= SOFT_TAINT_GRADE quarantines, and hard bloom veto stays multiplicative.
export const HOP_DECAY = 0.5;
export const SOFT_TAINT_GRADE = 0.25;
export type TaintGrade = "clean" | "trace" | "soft" | "hard";
export function gradedSoftTaint(links: readonly FlowLink[]): number {
  let s = 0;
  for (const l of links) {
    if (l.hop <= PINNED_HOPS && l.taint > 0) {
      s += l.taint * Math.pow(HOP_DECAY, Math.max(0, l.hop - 1));
    }
  }
  return s;
}
export function taintGrade(soft: number, veto: boolean): TaintGrade {
  if (veto) return "hard";
  if (soft >= SOFT_TAINT_GRADE) return "soft";
  if (soft > 0) return "trace";
  return "clean";
}

export type HyState = "clean" | "quarantined";
/** C2 hysteresis: enter at < THETA_Q; exit only after T_CLEAN_EXIT epochs >= entry+margin. */
export function hystStep(
  state: HyState,
  vrisk: number,
  cleanStreak: number,
): { state: HyState; cleanStreak: number } {
  if (state === "clean") {
    return vrisk < THETA_Q
      ? { state: "quarantined", cleanStreak: 0 }
      : { state: "clean", cleanStreak: cleanStreak + 1 };
  }
  const streak = vrisk >= THETA_Q + HYST_MARGIN ? cleanStreak + 1 : 0;
  return streak >= T_CLEAN_EXIT
    ? { state: "clean", cleanStreak: 0 }
    : { state: "quarantined", cleanStreak: streak };
}

/** C5: audited-AA delegates (0xef0100 + 20B, whitelist) never quarantine. */
export function isAuditedAA(addr: string, audited: ReadonlySet<string>): boolean {
  return AUDITED_AA_RE.test(addr) && audited.has(addr.toLowerCase());
}

export type VriskInput = {
  addr: string;
  idx: VetoIndex;
  audited: ReadonlySet<string>;
  links: readonly FlowLink[];
};
export function computeVrisk(inp: VriskInput): { quarantined: boolean; taint: number; veto: boolean; softTaint: number; grade: TaintGrade } {
  if (isAuditedAA(inp.addr, inp.audited)) return { quarantined: false, taint: 0, veto: false, softTaint: 0, grade: "clean" };
  const taint = maxAncestorTaint(inp.links);
  const softTaint = gradedSoftTaint(inp.links);
  const veto = vetoHit(inp.idx, inp.addr);
  const grade = taintGrade(softTaint, veto);
  return { quarantined: veto || grade === "soft", taint, veto, softTaint, grade };
}
/** Asymmetric multiplicative veto: quarantine multiplies the score toward $0, never adds. */
export const multiplicativeVeto = (score: number, quarantined: boolean): number =>
  quarantined ? 0 : score;