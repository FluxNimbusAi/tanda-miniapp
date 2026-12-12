// @vitest-environment node
// PR-A golden (Harley candid assessment → graded soft-taint): magnitude-weighted
// hop decay replaces binary "any taint hard-quarantines"; hard bloom veto stays
// multiplicative; audited AA short-circuit preserved.
import { describe, it, expect } from 'vitest';
import {
  buildVetoIndex,
  computeVrisk,
  gradedSoftTaint,
  taintGrade,
  HOP_DECAY,
  SOFT_TAINT_GRADE,
  type FlowLink,
} from '../wtsRisk';

const L = (taint: number, hop: number): FlowLink => ({ addr: '0x' + 'ab'.repeat(20), taint, hop });
const EMPTY_IDX = buildVetoIndex([]);
const EMPTY_SET = new Set<string>();

describe('gradedSoftTaint — magnitude-weighted hop decay', () => {
  it('0.01 @ hop3 is a trace, not a quarantine', () => {
    const soft = gradedSoftTaint([L(0.01, 3)]);
    expect(soft).toBeCloseTo(0.01 * HOP_DECAY * HOP_DECAY, 10);
    expect(taintGrade(soft, false)).toBe('trace');
  });
  it('1.0 @ hop1 quarantines (soft grade)', () => {
    const soft = gradedSoftTaint([L(1.0, 1)]);
    expect(soft).toBeCloseTo(1.0, 10);
    expect(taintGrade(soft, false)).toBe('soft');
  });
  it('stacked hops sum with decay: 0.6@hop2 + 0.5@hop3 crosses the grade', () => {
    const soft = gradedSoftTaint([L(0.6, 2), L(0.5, 3)]);
    expect(soft).toBeCloseTo(0.3 + 0.125, 10);
    expect(soft >= SOFT_TAINT_GRADE).toBe(true);
  });
  it('hops beyond PINNED window contribute nothing', () => {
    expect(gradedSoftTaint([L(1.0, 99)])).toBe(0);
  });
});

describe('computeVrisk — graded quarantine, constitution intact', () => {
  it('trace-only taint does NOT quarantine', () => {
    const r = computeVrisk({ addr: '0x' + 'cd'.repeat(20), audited: EMPTY_SET, links: [L(0.01, 3)], idx: EMPTY_IDX });
    expect(r.quarantined).toBe(false);
    expect(r.grade).toBe('trace');
  });
  it('soft-grade taint quarantines', () => {
    const r = computeVrisk({ addr: '0x' + 'cd'.repeat(20), audited: EMPTY_SET, links: [L(1.0, 1)], idx: EMPTY_IDX });
    expect(r.quarantined).toBe(true);
    expect(r.grade).toBe('soft');
  });
  it('hard veto stays multiplicative and outranks grades', () => {
    const idx = buildVetoIndex(['0x' + 'cd'.repeat(20)]);
    const r = computeVrisk({ addr: '0x' + 'cd'.repeat(20), audited: EMPTY_SET, links: [], idx });
    expect(r.veto).toBe(true);
    expect(r.grade).toBe('hard');
    expect(r.quarantined).toBe(true);
  });
  it('audited AA short-circuit beats any taint', () => {
    const AA = '0xef0100' + 'ab'.repeat(20);
    const audited = new Set<string>([AA.toLowerCase()]);
    const r = computeVrisk({ addr: AA, audited, links: [L(1.0, 1)], idx: EMPTY_IDX });
    expect(r.quarantined).toBe(false);
    expect(r.grade).toBe('clean');
  });
});